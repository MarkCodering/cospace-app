import './style.css';

import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';

import { createStage } from './scene/stage.js';
import { buildOffice } from './scene/office.js';
import { Monitor } from './scene/monitor.js';
import { Avatar, lerpAngle } from './scene/avatar.js';
import { SEATS, resolveCollisions } from './scene/layout.js';
import { Controls } from './controls.js';
import { Net } from './net.js';
import { Rtc } from './rtc.js';
import * as ui from './ui.js';

const WALK_SPEED = 2.7;
const SEND_INTERVAL = 1 / 15;
const SEAT_REACH = 1.15;

const ERRORS = {
  'bad-code': 'That invitation code does not match any room. Check it with whoever invited you.',
  'room-full': 'That room is full right now. Try again in a bit.',
  'rate-limited': 'Too many wrong codes. Wait a minute, then try again.',
  'create-disabled': 'New rooms are switched off on this server. Ask the host for an invitation code.',
};

// ---------------------------------------------------------------- boot ---

const canvas = document.getElementById('stage');
let stage;
let office;
let monitor;
try {
  // ?quality=high pins every effect on, ?quality=low starts lean; default adapts to the frame rate.
  const quality = new URLSearchParams(location.search).get('quality');
  stage = createStage(canvas, quality === 'high' || quality === 'low' ? quality : 'auto');
  office = buildOffice(stage.scene);
  monitor = new Monitor(stage.scene, office);
  stage.southDecor = office.southDecor;
} catch (err) {
  console.error(err);
  ui.fatal('CoSpace needs WebGL 2 to draw the office, and this browser would not start it.');
  throw err;
}
const { scene, engine, camera } = stage;
const controls = new Controls(scene, document.getElementById('joystick'));
const net = new Net();

/** @type {{ id: string, code: string, roomName: string, me: Avatar, peers: Map<string, {avatar: Avatar, name: string, color: string, mic: boolean}>, rtc: Rtc, presenter: {id: string, streamId: string} | null } | null} */
let room = null;
let identity = null; // { name, color } from the lobby form
let pendingScreen = null; // a captured screen waiting for the server to grant the monitor
let leaving = false;
let reconnecting = false;

// Ring that shows where a floor tap is taking you.
const marker = CreateTorus('marker', { diameter: 0.5, thickness: 0.03, tessellation: 32 }, scene);
const markerMat = new StandardMaterial('marker', scene);
markerMat.disableLighting = true;
markerMat.diffuseColor = Color3.Black();
markerMat.specularColor = Color3.Black();
markerMat.emissiveColor = new Color3(1, 0.75, 0.4);
marker.material = markerMat;
marker.isPickable = false;
marker.setEnabled(false);

engine.runRenderLoop(() => scene.render());

// --------------------------------------------------------------- lobby ---

async function knock(message) {
  ui.showLobbyError(null);
  ui.setLobbyBusy(true);
  try {
    await net.connect();
    net.send(message);
  } catch (err) {
    ui.setLobbyBusy(false);
    ui.showLobbyError(err.message);
  }
}

ui.initLobby({
  onJoin: ({ name, color, code }) => {
    identity = { name, color };
    knock({ t: 'join', code, name, color });
  },
  onCreate: ({ name, color }) => {
    identity = { name, color };
    knock({ t: 'create', name, color });
  },
});

// ---------------------------------------------------------------- room ---

function people() {
  if (!room) return [];
  const list = [{ id: room.id, name: room.me.name, color: room.me.color, mic: room.me.mic, me: true, presenting: room.presenter?.id === room.id }];
  for (const [id, p] of room.peers) list.push({ id, name: p.name, color: p.color, mic: p.mic, me: false, presenting: room.presenter?.id === id });
  return list;
}

function refreshPeople() {
  const list = people();
  ui.renderPeople(list);
  monitor.setInfo({ roomName: room.roomName, code: room.code, people: list });
}

function nameOf(id) {
  if (!room) return 'Someone';
  if (id === room.id) return 'You';
  return room.peers.get(id)?.name ?? 'Someone';
}

function addPeer(info, announce) {
  if (room.peers.has(info.id)) return;
  const avatar = new Avatar(scene, office.shadow, { id: info.id, name: info.name, color: info.color, x: info.p[0], z: info.p[1], yaw: info.r });
  avatar.setTarget(info.p[0], info.p[1], info.r, info.a, info.s);
  avatar.setMic(info.mic);
  room.peers.set(info.id, { avatar, name: info.name, color: info.color, mic: info.mic });
  room.rtc.addPeer(info.id);
  if (announce) ui.chatSystem(`${info.name} walked in`);
}

function removePeer(id) {
  const peer = room.peers.get(id);
  if (!peer) return;
  ui.chatSystem(`${peer.name} left`);
  peer.avatar.dispose();
  room.peers.delete(id);
  room.rtc.removePeer(id);
}

function teardown() {
  if (!room) return;
  if (pendingScreen) for (const track of pendingScreen.getTracks()) track.stop();
  pendingScreen = null;
  room.rtc.dispose();
  for (const peer of room.peers.values()) peer.avatar.dispose();
  room.peers.clear();
  monitor.setStream(null);
  ui.theater.setStream(null);
  ui.setMicButton(false);
  ui.setScreenButton(false);
}

net.on('error', ({ reason }) => {
  if (room) {
    // We were inside and tried to get back in after a dropped connection.
    reconnecting = false;
    ui.toast('Could not get back into the room. Taking you to the door…', 2500);
    setTimeout(() => location.assign(location.pathname), 2500);
    return;
  }
  net.close();
  ui.setLobbyBusy(false);
  ui.showLobbyError(ERRORS[reason] ?? 'Something went wrong. Try again.');
});

net.on('joined', (msg) => {
  const rejoin = room !== null;
  const previous = room?.me;
  const hadMic = rejoin && !room.rtc.micMuted;
  teardown();

  const rtc = new Rtc({
    selfId: msg.id,
    iceServers: msg.iceServers,
    signal: (to, data) => net.send({ t: 'signal', to, data }),
    onScreen: (stream, peerId) => {
      monitor.setStream(stream, stream ? nameOf(peerId) : '');
      ui.theater.setStream(stream, stream ? `${nameOf(peerId)} is presenting` : '');
    },
    onLocalScreenEnded: () => stopSharing(),
  });

  let me = previous;
  if (!me) {
    me = new Avatar(scene, office.shadow, { id: msg.id, name: msg.you.name, color: msg.you.color, isLocal: true, x: msg.you.p[0], z: msg.you.p[1], yaw: msg.you.r });
  } else {
    me.id = msg.id;
    me.setMic(false);
  }

  room = { id: msg.id, code: msg.code, roomName: msg.roomName, me, peers: new Map(), rtc, presenter: null };
  for (const peer of msg.peers) addPeer(peer, false);
  applyPresenter(msg.presenter);
  refreshPeople();
  ui.setRoom(room);
  const params = new URLSearchParams(location.search);
  params.set('code', room.code);
  history.replaceState(null, '', `?${params}`);

  if (rejoin) {
    reconnecting = false;
    lastSent = null; // push our position to everyone again
    ui.toast('Back in the room');
    if (hadMic) setMic(true); // a dropped connection should not mute you
    return;
  }

  for (const entry of msg.history) ui.chatMessage(entry);
  ui.chatSystem(
    msg.peers.length
      ? `You joined ${msg.roomName}. ${msg.peers.length === 1 ? `${msg.peers[0].name} is here.` : `${msg.peers.length} others are here.`}`
      : `Welcome to ${msg.roomName}. Share the code ${msg.code} to bring friends in.`,
  );
  stage.followTarget.set(me.x, 1.3, me.z);
  ui.enterRoomUi();
  stage.enterRoom(() => {
    controls.enabled = true;
  });
  watchPerformance();
});

net.on('close', () => {
  if (!room || leaving || reconnecting) return;
  reconnecting = true;
  ui.toast('Connection lost. Reconnecting…', 4000);
  let attempt = 0;
  const retry = async () => {
    if (!reconnecting) return;
    attempt += 1;
    try {
      await net.connect();
      net.send({ t: 'join', code: room.code, name: identity.name, color: identity.color });
    } catch {
      if (attempt >= 8) {
        ui.toast('Could not reconnect. Reload the page to try again.', 10000);
        reconnecting = false;
        return;
      }
      setTimeout(retry, Math.min(8000, 800 * attempt));
    }
  };
  setTimeout(retry, 600);
});

net.on('peer-join', ({ peer }) => {
  if (!room) return;
  addPeer(peer, true);
  refreshPeople();
});

net.on('peer-leave', ({ id }) => {
  if (!room) return;
  removePeer(id);
  refreshPeople();
});

net.on('move', (m) => {
  room?.peers.get(m.id)?.avatar.setTarget(m.p[0], m.p[1], m.r, m.a, m.s);
});

net.on('chat', (m) => {
  if (!room) return;
  ui.chatMessage(m);
  const avatar = m.id === room.id ? room.me : room.peers.get(m.id)?.avatar;
  avatar?.say(m.text);
});

net.on('emote', ({ id, e }) => {
  room?.peers.get(id)?.avatar.emote(e);
});

net.on('mic', ({ id, on }) => {
  const peer = room?.peers.get(id);
  if (!peer) return;
  peer.mic = on;
  peer.avatar.setMic(on);
  refreshPeople();
});

net.on('signal', ({ from, data }) => room?.rtc.handleSignal(from, data));

net.on('screen', ({ presenter }) => {
  if (!room) return;
  const before = room.presenter;
  applyPresenter(presenter);
  refreshPeople();
  if (presenter && presenter.id !== room.id) ui.toast(`${nameOf(presenter.id)} is sharing on the big screen`);
  else if (!presenter && before && before.id !== room.id) ui.toast(`${nameOf(before.id)} stopped sharing`);
});

net.on('screen-denied', ({ by }) => {
  if (pendingScreen) for (const track of pendingScreen.getTracks()) track.stop();
  pendingScreen = null;
  ui.toast(`${by} is already presenting. Ask them to stop first.`);
});

/** Reconcile with whoever the server says owns the monitor. */
function applyPresenter(presenter) {
  room.presenter = presenter;
  if (presenter && presenter.id === room.id) {
    // Our request was granted: start sending and show our own screen locally.
    const stream = pendingScreen;
    pendingScreen = null;
    if (stream) {
      room.rtc.startScreen(stream);
      monitor.setStream(stream, 'You');
      ui.theater.setStream(stream, 'You are presenting');
      ui.setScreenButton(true);
    }
    return;
  }
  if (room.rtc.screenStream) {
    // The monitor was taken away from us (should only happen on reconnects).
    room.rtc.stopScreen();
    monitor.setStream(null);
    ui.theater.setStream(null);
  }
  ui.setScreenButton(false);
  room.rtc.setPresenter(presenter);
}

async function setMic(want) {
  const current = room;
  try {
    await current.rtc.setMic(want);
  } catch (err) {
    console.warn(err);
    ui.toast(
      err?.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in your browser to talk.'
        : 'No microphone found.',
    );
    return;
  }
  if (room !== current) return; // left or reconnected while the browser was asking
  room.me.setMic(want);
  ui.setMicButton(want);
  net.send({ t: 'mic', on: want });
  refreshPeople();
}

function stopSharing() {
  if (!room?.rtc.screenStream) return;
  room.rtc.stopScreen();
  monitor.setStream(null);
  ui.theater.setStream(null);
  ui.setScreenButton(false);
  net.send({ t: 'screen', on: false });
}

// --------------------------------------------------------------- actions ---

function nearestSeat() {
  const me = room.me;
  let best = -1;
  let bestD = SEAT_REACH;
  SEATS.forEach((seat, i) => {
    const d = Math.hypot(seat.x - me.x, seat.z - me.z);
    if (d >= bestD) return;
    for (const p of room.peers.values()) if (p.avatar.anim === 2 && p.avatar.seat === i) return; // taken
    best = i;
    bestD = d;
  });
  return best;
}

function stand() {
  const me = room.me;
  const seat = SEATS[me.seat];
  if (seat) [me.x, me.z] = resolveCollisions(seat.exit[0], seat.exit[1]);
  me.anim = 0;
  me.seat = -1;
}

ui.initHud({
  chat: (text) => net.send({ t: 'chat', text }),

  emote: (emoji) => {
    if (!room) return;
    room.me.emote(emoji);
    net.send({ t: 'emote', e: emoji });
  },

  sit: () => {
    if (!room || !controls.enabled) return;
    const me = room.me;
    if (me.anim === 2) return stand();
    const i = nearestSeat();
    if (i < 0) return;
    controls.destination = null;
    me.anim = 2;
    me.seat = i;
    me.x = SEATS[i].x;
    me.z = SEATS[i].z;
    me.yaw = SEATS[i].yaw;
  },

  toggleMic: () => {
    if (room) setMic(room.rtc.micMuted);
  },

  toggleScreen: async () => {
    if (!room) return;
    if (room.rtc.screenStream) return stopSharing();
    if (pendingScreen) return;
    if (room.presenter) return ui.toast(`${nameOf(room.presenter.id)} is already presenting. Ask them to stop first.`);
    if (!navigator.mediaDevices?.getDisplayMedia) return ui.toast('This browser cannot share a screen.');
    let stream;
    try {
      stream = await room.rtc.captureScreen();
    } catch (err) {
      if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') ui.toast('Screen sharing could not start.');
      return;
    }
    pendingScreen = stream;
    net.send({ t: 'screen', on: true, streamId: stream.id });
  },

  invite: async () => {
    if (!room) return;
    const link = `${location.origin}${location.pathname}?code=${room.code}`;
    try {
      await navigator.clipboard.writeText(link);
      ui.toast('Invite link copied. Send it to a friend.');
    } catch {
      ui.toast(`Invitation code: ${room.code}`, 6000);
    }
  },

  leave: () => {
    leaving = true;
    net.close();
    location.assign(location.pathname);
  },
});

// ------------------------------------------------------------ frame loop ---

let sendClock = 0;
let lastSent = null;
let slowClock = 0;
let stuck = 0;

scene.onBeforeRenderObservable.add(() => {
  const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
  monitor.update(dt);
  if (!room) return;
  const me = room.me;

  if (controls.enabled) {
    const input = controls.move;
    if (me.anim === 2) {
      if (input.active || controls.destination) stand();
    }
    if (me.anim !== 2) {
      // Camera-relative: "forward" walks away from the camera.
      const fx = -Math.cos(camera.alpha);
      const fz = -Math.sin(camera.alpha);
      let dx = fx * input.y + fz * input.x;
      let dz = fz * input.y - fx * input.x;
      let speed = Math.min(1, Math.hypot(dx, dz));

      if (input.active) {
        controls.destination = null;
      } else if (controls.destination) {
        const tx = controls.destination.x - me.x;
        const tz = controls.destination.z - me.z;
        const dist = Math.hypot(tx, tz);
        if (dist < 0.1) controls.destination = null;
        else {
          dx = tx / dist;
          dz = tz / dist;
          speed = Math.min(1, dist / 0.4 + 0.25); // ease in to the spot
        }
      } else {
        speed = 0;
      }

      if (speed > 0.01) {
        const len = Math.hypot(dx, dz) || 1;
        const step = WALK_SPEED * speed * dt;
        const [nx, nz] = resolveCollisions(me.x + (dx / len) * step, me.z + (dz / len) * step);
        const moved = Math.hypot(nx - me.x, nz - me.z);
        me.x = nx;
        me.z = nz;
        me.yaw = lerpAngle(me.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
        me.anim = moved > step * 0.25 ? 1 : 0;
        // Tap-to-walk into furniture: give up rather than moonwalk forever.
        stuck = controls.destination && moved < step * 0.3 ? stuck + dt : 0;
        if (stuck > 0.5) controls.destination = null;
      } else {
        me.anim = 0;
      }
    }
  }

  marker.setEnabled(Boolean(controls.destination));
  if (controls.destination) {
    marker.position.set(controls.destination.x, 0.03, controls.destination.z);
    marker.scaling.setAll(1 + Math.sin(stage.time * 6) * 0.08);
  }

  me.update(dt);
  for (const peer of room.peers.values()) peer.avatar.update(dt);
  stage.followTarget.set(me.x, 1.3 + me.root.position.y, me.z);

  // Tell the room where we are, at most 15 times a second and only on change.
  sendClock += dt;
  if (sendClock >= SEND_INTERVAL) {
    sendClock = 0;
    const now = { x: me.x, z: me.z, r: me.yaw, a: me.anim, s: me.seat };
    const changed =
      !lastSent ||
      Math.abs(now.x - lastSent.x) > 0.004 ||
      Math.abs(now.z - lastSent.z) > 0.004 ||
      Math.abs(now.r - lastSent.r) > 0.02 ||
      now.a !== lastSent.a ||
      now.s !== lastSent.s;
    if (changed && net.open) {
      net.send({ t: 'move', p: [round(now.x), round(now.z)], r: round(now.r), a: now.a, s: now.s });
      lastSent = now;
    }
  }

  // A few things only need to run ~8 times a second.
  slowClock += dt;
  if (slowClock >= 0.12) {
    slowClock = 0;

    if (me.anim === 2) ui.setPrompt('Stand up  ·  E');
    else {
      const i = controls.enabled ? nearestSeat() : -1;
      ui.setPrompt(i >= 0 ? `Sit at ${SEATS[i].label}  ·  E` : null);
    }

    const mine = room.rtc.isSpeaking(room.id);
    me.setSpeaking(mine);
    ui.markSpeaking(room.id, mine);
    for (const [id, peer] of room.peers) {
      // Voices fade a little with distance, but never drop out: it is a small room.
      const d = Math.hypot(peer.avatar.x - me.x, peer.avatar.z - me.z);
      room.rtc.setPeerVolume(id, Math.min(1, Math.max(0.35, 1 - (d - 2.5) / 11)));
      const speaking = peer.mic && room.rtc.isSpeaking(id);
      peer.avatar.setSpeaking(speaking);
      ui.markSpeaking(id, speaking);
    }
  }
});

const round = (n) => Math.round(n * 1000) / 1000;

/** If the machine cannot hold a decent frame rate, trade effects for smoothness. */
function watchPerformance() {
  if (stage.quality !== 'auto') return;
  let low = 0;
  const timer = setInterval(() => {
    if (document.hidden) return;
    low = engine.getFps() < 27 ? low + 1 : 0;
    if (low >= 2) {
      low = 0;
      if (!stage.lowerQuality()) clearInterval(timer);
    }
  }, 2500);
}

// Handy when poking at the app from the console.
window.cospace = { stage, monitor, get room() { return room; } };
