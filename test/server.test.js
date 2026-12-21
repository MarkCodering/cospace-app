import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createCoSpaceServer, normalizeCode } from '../server/index.js';

let app;
let port;

before(async () => {
  app = createCoSpaceServer({ inviteCodes: ['WARM42'], maxPeers: 3, maxJoinFailures: 3, roomTtlMs: 50 });
  port = await app.listen(0, '127.0.0.1');
});

after(() => app.close());

/** A tiny client: queues incoming messages and lets a test await the next one of a type. */
function connect(at = port) {
  const ws = new WebSocket(`ws://127.0.0.1:${at}/ws`);
  const queue = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const i = waiters.findIndex((w) => w.type === msg.t);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  const api = {
    ws,
    send: (msg) => ws.send(JSON.stringify(msg)),
    next(type, timeout = 1000) {
      const i = queue.findIndex((m) => m.t === type);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for "${type}"`)), timeout);
        waiters.push({ type, resolve: (m) => (clearTimeout(timer), resolve(m)) });
      });
    },
    async silent(type, ms = 120) {
      await new Promise((r) => setTimeout(r, ms));
      return !queue.some((m) => m.t === type);
    },
    close: () => ws.close(),
  };
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(api));
    ws.once('error', reject);
  });
}

test('normalizeCode tolerates how people actually type codes', () => {
  assert.equal(normalizeCode(' warm-42 '), 'WARM42');
  assert.equal(normalizeCode(null), '');
});

test('a wrong invitation code is rejected and reveals nothing', async () => {
  const c = await connect();
  c.send({ t: 'join', code: 'NOPE99', name: 'Eve' });
  const err = await c.next('error');
  assert.equal(err.reason, 'bad-code');
  // Still outside the room: chat goes nowhere and no room messages arrive.
  c.send({ t: 'chat', text: 'hello?' });
  assert.ok(await c.silent('chat'));
  c.close();
});

test('creating a room yields a code that friends can join with', async () => {
  const host = await connect();
  host.send({ t: 'create', name: 'Mark', color: '#aa5533' });
  const joined = await host.next('joined');
  assert.match(joined.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(joined.roomName, "Mark's city");
  assert.deepEqual(joined.peers, []);

  const friend = await connect();
  friend.send({ t: 'join', code: joined.code.toLowerCase(), name: '  Ada\u0000  ' });
  const fj = await friend.next('joined');
  assert.equal(fj.you.name, 'Ada');
  assert.equal(fj.peers.length, 1);
  assert.equal(fj.peers[0].name, 'Mark');
  assert.notDeepEqual(fj.you.p, fj.peers[0].p, 'arrivals do not spawn on top of each other');

  const seen = await host.next('peer-join');
  assert.equal(seen.peer.id, fj.id);

  // Presence, chat and signalling all flow between the two.
  friend.send({ t: 'move', p: [99, 1], r: 1.5, a: 1, s: -1 });
  const move = await host.next('move');
  assert.equal(move.id, fj.id);
  assert.deepEqual([move.p[0], move.l], [17, 0], 'positions are clamped to the grounds');
  friend.send({ t: 'move', p: [99, -99], l: 1, r: 0, a: 0, s: -1 });
  const up = await host.next('move');
  assert.deepEqual([up.p, up.l], [[14.7, -5.95], 1], 'and to the upper floor when upstairs');

  friend.send({ t: 'chat', text: 'hi <b>there</b>' });
  const chat = await host.next('chat');
  assert.equal(chat.text, 'hi <b>there</b>');
  assert.equal(chat.name, 'Ada');

  host.send({ t: 'signal', to: fj.id, data: { candidate: 'x' } });
  const sig = await friend.next('signal');
  assert.equal(sig.from, joined.id);
  assert.deepEqual(sig.data, { candidate: 'x' });

  friend.close();
  const left = await host.next('peer-leave');
  assert.equal(left.id, fj.id);
  host.close();
});

test('only one person presents on the big monitor at a time', async () => {
  const a = await connect();
  a.send({ t: 'join', code: 'WARM42', name: 'A' });
  const ja = await a.next('joined');
  assert.equal(ja.roomName, 'San Venturo Bay', 'a permanent city is named after the bay');
  const b = await connect();
  b.send({ t: 'join', code: 'WARM42', name: 'B' });
  await b.next('joined');

  a.send({ t: 'screen', on: true, streamId: 'stream-a' });
  assert.deepEqual((await b.next('screen')).presenter, { id: ja.id, streamId: 'stream-a' });
  await a.next('screen');

  b.send({ t: 'screen', on: true, streamId: 'stream-b' });
  assert.equal((await b.next('screen-denied')).by, 'A');

  // A late joiner is told who is presenting, and the monitor frees up when they leave.
  const c = await connect();
  c.send({ t: 'join', code: 'WARM42', name: 'C' });
  assert.equal((await c.next('joined')).presenter.streamId, 'stream-a');

  a.close();
  assert.equal((await b.next('screen')).presenter, null);
  b.close();
  c.close();
});

test('rooms have a capacity', async () => {
  const clients = [];
  for (let i = 0; i < 3; i++) {
    const c = await connect();
    c.send({ t: 'join', code: 'WARM42', name: `P${i}` });
    await c.next('joined');
    clients.push(c);
  }
  const extra = await connect();
  extra.send({ t: 'join', code: 'WARM42', name: 'Late' });
  assert.equal((await extra.next('error')).reason, 'room-full');
  for (const c of [...clients, extra]) c.close();
});

test('empty rooms expire, permanent ones do not', async () => {
  const host = await connect();
  host.send({ t: 'create', name: 'Temp' });
  const { code } = await host.next('joined');
  host.close();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(app.rooms.has(code), false);
  assert.equal(app.rooms.has('WARM42'), true);
});

// Keep this after every test that joins a room: it exhausts the wrong-code budget for 127.0.0.1.
test('guessing codes gets rate limited', async () => {
  const c = await connect();
  let attempts = 0;
  let reason;
  do {
    c.send({ t: 'join', code: `BAD${attempts}XX` });
    reason = (await c.next('error')).reason;
    attempts += 1;
  } while (reason === 'bad-code' && attempts < 10);
  assert.equal(reason, 'rate-limited');
  assert.ok(attempts <= 4, `locked out after ${attempts} attempts`);
  // Once locked out, even the right code is refused for the rest of the window.
  c.send({ t: 'join', code: 'WARM42' });
  assert.equal((await c.next('error')).reason, 'rate-limited');
  c.close();
});

test('a socket that never presents a code is dropped', async () => {
  const strict = createCoSpaceServer({ knockTimeoutMs: 60 });
  const p = await strict.listen(0, '127.0.0.1');
  const ws = new WebSocket(`ws://127.0.0.1:${p}/ws`);
  const code = await new Promise((resolve, reject) => {
    ws.once('close', resolve);
    ws.once('error', reject);
  });
  assert.equal(code, 4000);
  await strict.close();
});

test('cross-site pages cannot open the room socket', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: 'https://evil.example' });
  const outcome = await new Promise((resolve) => {
    ws.once('open', () => resolve('open'));
    ws.once('error', () => resolve('refused'));
  });
  assert.equal(outcome, 'refused');
  ws.terminate();
});

test('socket-only mode answers on /api/ws behind a proxy and serves no files', async () => {
  const hub = createCoSpaceServer({ staticDir: false, trustProxy: true, inviteCodes: ['WARM42'] });
  const p = await hub.listen(0, '127.0.0.1');

  const res = await fetch(`http://127.0.0.1:${p}/index.html`);
  assert.equal(res.status, 426);

  const attempt = (headers) =>
    new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${p}/api/ws`, { headers });
      ws.once('open', () => resolve(ws));
      ws.once('error', () => resolve(null));
    });

  // The page's origin matches the public host the proxy forwards, not the internal one.
  const ws = await attempt({ origin: 'https://cospace.example', 'x-forwarded-host': 'cospace.example' });
  assert.ok(ws, 'same-site page is let in');
  const joined = new Promise((resolve) => ws.once('message', (raw) => resolve(JSON.parse(raw.toString()))));
  ws.send(JSON.stringify({ t: 'join', code: 'WARM42', name: 'Ada' }));
  assert.equal((await joined).t, 'joined');
  ws.close();

  assert.equal(await attempt({ origin: 'https://evil.example', 'x-forwarded-host': 'cospace.example' }), null);
  await hub.close();
});

// ------------------------------------------------------------------ TV ---

// Its own server, so the wrong-code lockout exercised above cannot get in the way.
let tvApp;
let tvPort;
before(async () => {
  tvApp = createCoSpaceServer({});
  tvPort = await tvApp.listen(0, '127.0.0.1');
});
after(() => tvApp.close());

/** Open a fresh room with two people in it. */
async function pair() {
  const a = await connect(tvPort);
  a.send({ t: 'create', name: 'Ada' });
  const ja = await a.next('joined');
  const b = await connect(tvPort);
  b.send({ t: 'join', code: ja.code, name: 'Ben' });
  const jb = await b.next('joined');
  await a.next('peer-join');
  return { a, b, ja, jb, done: () => (a.close(), b.close()) };
}

test('putting a link on the TV starts it for everyone, including late joiners', async () => {
  const { a, b, ja, jb, done } = await pair();
  assert.equal(jb.tv.item, null);

  a.send({ t: 'tv', op: 'load', url: 'https://youtu.be/aqz-KE-bpKQ?t=1m5s', title: ' Big Buck Bunny ' });
  for (const viewer of [a, b]) {
    const m = await viewer.next('tv');
    assert.equal(m.op, 'load');
    assert.equal(m.by, ja.id);
    assert.equal(m.tv.playing, true);
    assert.equal(m.tv.pos, 65);
    assert.ok(Math.abs(m.now - Date.now()) < 2000);
    assert.deepEqual(
      { kind: m.tv.item.kind, id: m.tv.item.id, url: m.tv.item.url, title: m.tv.item.title, by: m.tv.item.by },
      { kind: 'youtube', id: 'aqz-KE-bpKQ', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', title: 'Big Buck Bunny', by: 'Ada' },
    );
  }

  const c = await connect(tvPort);
  c.send({ t: 'join', code: ja.code, name: 'Cy' });
  const jc = await c.next('joined');
  assert.equal(jc.tv.item.id, 'aqz-KE-bpKQ');
  assert.equal(jc.tv.playing, true);
  c.close();
  done();
});

test('anyone can pause, seek and resume; the position follows the remote', async () => {
  const { a, b, done } = await pair();
  a.send({ t: 'tv', op: 'load', url: 'https://example.com/films/night.mp4' });
  assert.equal((await b.next('tv')).tv.item.kind, 'file');
  await a.next('tv');

  b.send({ t: 'tv', op: 'pause', pos: 42.5 });
  let m = await a.next('tv');
  assert.deepEqual([m.op, m.tv.playing, m.tv.pos], ['pause', false, 42.5]);
  await b.next('tv');

  a.send({ t: 'tv', op: 'seek', pos: 600 });
  m = await b.next('tv');
  assert.deepEqual([m.op, m.tv.playing, m.tv.pos], ['seek', false, 600]);
  await a.next('tv');

  a.send({ t: 'tv', op: 'seek', pos: 'soon' }); // nonsense is dropped
  assert.ok(await b.silent('tv'));

  b.send({ t: 'tv', op: 'play' });
  m = await a.next('tv');
  assert.deepEqual([m.op, m.tv.playing, m.tv.pos], ['play', true, 600]);
  done();
});

test('up next: links queue behind the current one and take over when it ends', async () => {
  const { a, b, done } = await pair();
  a.send({ t: 'tv', op: 'queue', url: 'https://vimeo.com/76979871' }); // nothing on yet: plays straight away
  let m = await b.next('tv');
  assert.equal(m.tv.item.kind, 'vimeo');
  assert.equal(m.tv.playing, true);
  const first = m.tv.item.key;

  b.send({ t: 'tv', op: 'queue', url: 'https://www.twitch.tv/somechannel' });
  m = await b.next('tv', 1000);
  m = m.op === 'queue' && m.tv.queue.length ? m : await b.next('tv');
  assert.equal(m.tv.item.key, first);
  assert.equal(m.tv.queue.length, 1);
  assert.equal(m.tv.queue[0].live, true);

  // Both viewers report the end; the queue advances exactly once.
  a.send({ t: 'tv', op: 'ended', key: first });
  b.send({ t: 'tv', op: 'ended', key: first });
  do m = await a.next('tv');
  while (m.op !== 'ended');
  assert.equal(m.tv.item.kind, 'twitch');
  assert.equal(m.tv.queue.length, 0);
  assert.ok(await a.silent('tv'));

  a.send({ t: 'tv', op: 'title', key: m.tv.item.key, title: 'Late night stream' });
  do m = await b.next('tv');
  while (m.op !== 'title');
  assert.equal(m.tv.item.title, 'Late night stream');

  a.send({ t: 'tv', op: 'stop' });
  do m = await b.next('tv');
  while (m.op !== 'stop');
  assert.equal(m.tv.item, null);
  done();
});

test('the TV only takes links it knows how to play', async () => {
  const { a, b, done } = await pair();
  for (const url of ['https://evil.example/watch?v=aqz-KE-bpKQ', 'javascript:alert(1)', 'https://example.com/page.html', '', 42]) {
    a.send({ t: 'tv', op: 'load', url });
    assert.equal((await a.next('tv-denied')).reason, 'bad-link');
  }
  assert.ok(await b.silent('tv'));
  done();
});

test('a presentation puts the film on hold, and the TV waits for the presenter', async () => {
  const { a, b, done } = await pair();
  a.send({ t: 'tv', op: 'load', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' });
  await b.next('tv');

  b.send({ t: 'screen', on: true, streamId: 's1' });
  const held = await a.next('tv', 1000).then((m) => (m.op === 'pause' ? m : a.next('tv')));
  assert.equal(held.tv.playing, false);
  assert.equal(held.by, null);

  a.send({ t: 'tv', op: 'play' });
  assert.deepEqual(await a.next('tv-denied'), { t: 'tv-denied', reason: 'presenting', by: 'Ben' });

  b.send({ t: 'screen', on: false });
  await a.next('screen');
  await a.next('screen');
  a.send({ t: 'tv', op: 'play' });
  let m;
  do m = await b.next('tv');
  while (m.op !== 'play');
  assert.equal(m.tv.playing, true);
  done();
});

test("the room's daylight follows the clock of whoever opened it", async () => {
  // A server of its own: the one above has rate-limited this address by now.
  const hub = createCoSpaceServer();
  const at = await hub.listen(0, '127.0.0.1');
  const host = await connect(at);
  host.send({ t: 'create', name: 'Mark', tz: 'Asia/Taipei' });
  const joined = await host.next('joined');
  assert.deepEqual(joined.sky, { tz: 'Asia/Taipei', by: 'Mark' });

  // A guest brings their own zone, but the room keeps the host's.
  const guest = await connect(at);
  guest.send({ t: 'join', code: joined.code, name: 'Ada', tz: 'Europe/London' });
  assert.deepEqual((await guest.next('joined')).sky, { tz: 'Asia/Taipei', by: 'Mark' });

  // Anything that is not a real time zone is ignored.
  const odd = await connect(at);
  odd.send({ t: 'create', name: 'Eve', tz: '../../etc/passwd' });
  assert.equal((await odd.next('joined')).sky, null);
  await hub.close();
});

test('a permanent room takes the clock of the first one in, until it empties', async () => {
  const hub = createCoSpaceServer({ inviteCodes: ['SUNNY7'] });
  const at = await hub.listen(0, '127.0.0.1');
  const a = await connect(at);
  a.send({ t: 'join', code: 'SUNNY7', name: 'A', tz: 'America/New_York' });
  assert.equal((await a.next('joined')).sky.tz, 'America/New_York');
  a.close();
  await new Promise((r) => setTimeout(r, 80));
  const b = await connect(at);
  b.send({ t: 'join', code: 'SUNNY7', name: 'B', tz: 'Australia/Sydney' });
  assert.deepEqual((await b.next('joined')).sky, { tz: 'Australia/Sydney', by: 'B' });
  b.close();
  await hub.close();
});
