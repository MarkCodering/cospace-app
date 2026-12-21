// Rise of Unicorns server: serves the built client and runs the realtime room hub.
//
// Rooms are in-memory and addressed by invitation code. Nothing about a room
// is revealed to a socket until it has presented a valid code.

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomInt, randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

import { parseMedia } from '../shared/media.js';
import { MAX_SEATS, clampToLevel, spawnPoint } from '../shared/room.js';
import { validZone } from '../shared/sky.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// No 0/O, 1/I/L: codes get read aloud and typed on phones.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

// The TV: how many links can wait in "up next", and the longest position we accept.
const MAX_QUEUE = 20;
const MAX_POSITION = 24 * 3600;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

export function normalizeCode(input) {
  if (typeof input !== 'string') return '';
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function generateCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

function cleanText(input, max) {
  if (typeof input !== 'string') return '';
  // Drop control characters, collapse whitespace, cap the length.
  return input
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanColor(input) {
  return typeof input === 'string' && /^#[0-9a-fA-F]{6}$/.test(input) ? input.toLowerCase() : '#e8a25c';
}

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function parseIceServers(raw) {
  const fallback = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : fallback;
  } catch {
    console.warn('[rou] ICE_SERVERS is not valid JSON, using public STUN only');
    return fallback;
  }
}

// The room socket answers on /ws, and on /api/ws where the hub runs as a Vercel Function.
const SOCKET_PATHS = new Set(['/ws', '/api/ws']);

/** Server options from environment variables (see .env.example). */
export function optionsFromEnv(env = process.env) {
  return {
    maxPeers: env.MAX_PEERS ? Number(env.MAX_PEERS) : undefined,
    allowCreate: env.ALLOW_ROOM_CREATION !== 'false',
    inviteCodes: env.INVITE_CODES ? env.INVITE_CODES.split(',') : [],
    trustProxy: env.TRUST_PROXY === 'true' || env.TRUST_PROXY === '1',
    allowedOrigins: env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : null,
    iceServers: parseIceServers(env.ICE_SERVERS),
  };
}

export function createCoSpaceServer(options = {}) {
  const config = {
    // `false` turns the built-in static file server off (socket-only deployments).
    staticDir: options.staticDir === false ? null : (options.staticDir ?? path.resolve(__dirname, '../dist')),
    maxPeers: options.maxPeers ?? 16,
    roomTtlMs: options.roomTtlMs ?? 15 * 60 * 1000,
    allowCreate: options.allowCreate ?? true,
    inviteCodes: (options.inviteCodes ?? []).map(normalizeCode).filter((c) => c.length >= 4),
    trustProxy: options.trustProxy ?? false,
    allowedOrigins: options.allowedOrigins ?? null,
    iceServers: options.iceServers ?? parseIceServers(null),
    maxJoinFailures: options.maxJoinFailures ?? 8,
    // A socket that has not presented a valid code by then is dropped.
    knockTimeoutMs: options.knockTimeoutMs ?? 20_000,
  };

  /** @type {Map<string, any>} */
  const rooms = new Map();
  /** ip -> { count, resetAt } for wrong-code attempts */
  const joinFailures = new Map();

  function makeRoom(code, name, persistent) {
    const room = {
      code,
      name,
      persistent,
      peers: new Map(),
      presenter: null,
      // What is on the TV. While `playing`, the position is `pos` plus the time since `at`.
      tv: { item: null, playing: false, pos: 0, at: 0, queue: [], seq: 0 },
      history: [],
      expiry: null,
      // Whose clock the daylight follows: { tz, by }. The host's time zone, and
      // nothing finer: every guest turns it into a place on their own.
      sky: null,
    };
    rooms.set(code, room);
    return room;
  }

  for (const code of config.inviteCodes) makeRoom(code, 'San Venturo Bay', true);

  // ---------------------------------------------------------------- HTTP ---

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    if (!config.staticDir) {
      res.writeHead(426, { 'content-type': 'text/plain; charset=utf-8', upgrade: 'websocket' });
      res.end('This endpoint only speaks WebSocket.');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    serveStatic(url.pathname, req, res);
  });

  function serveStatic(pathname, req, res) {
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = path.join(config.staticDir, path.normalize(rel));
    if (file !== config.staticDir && !file.startsWith(config.staticDir + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.stat(file, (err, stat) => {
      // Anything that is not a real file falls back to the app shell.
      if (err || !stat.isFile()) file = path.join(config.staticDir, 'index.html');
      fs.readFile(file, (readErr, body) => {
        if (readErr) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Rise of Unicorns client is not built yet. Run `npm run build` first.');
          return;
        }
        const ext = path.extname(file);
        res.writeHead(200, {
          'content-type': MIME[ext] ?? 'application/octet-stream',
          'cache-control': file.includes(`${path.sep}assets${path.sep}`)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'same-origin',
        });
        res.end(req.method === 'HEAD' ? undefined : body);
      });
    });
  }

  // ----------------------------------------------------------- WebSocket ---

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!SOCKET_PATHS.has(url.pathname) || !originAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return true; // non-browser clients; browsers always send it
    if (config.allowedOrigins) return config.allowedOrigins.includes(origin);
    try {
      const host = new URL(origin).host;
      if (host === req.headers.host) return true;
      // Behind a platform proxy the public host name arrives in x-forwarded-host.
      return config.trustProxy && host === req.headers['x-forwarded-host'];
    } catch {
      return false;
    }
  }

  function clientIp(req) {
    if (config.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  wss.on('connection', (ws, req) => {
    const client = {
      id: randomUUID().slice(0, 8),
      ws,
      ip: clientIp(req),
      room: null,
      name: 'Guest',
      color: '#e8a25c',
      state: { p: spawnPoint(0), l: 0, r: 0, a: 0, s: -1 },
      mic: false,
      alive: true,
      tokens: 80,
      refilledAt: Date.now(),
    };

    ws.client = client;
    const knock = setTimeout(() => {
      if (!client.room) ws.close(4000, 'no invitation code');
    }, config.knockTimeoutMs);
    knock.unref?.();

    ws.on('pong', () => (client.alive = true));
    ws.on('error', () => {});
    ws.on('close', () => {
      clearTimeout(knock);
      leave(client);
    });
    ws.on('message', (raw, isBinary) => {
      if (isBinary || !spend(client)) return;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      try {
        handle(client, msg);
      } catch (err) {
        console.error('[rou] handler error', err);
      }
    });
  });

  // Token bucket: 40 msgs/s sustained, 80 burst. Movement is ~15/s.
  function spend(client) {
    const now = Date.now();
    client.tokens = Math.min(80, client.tokens + ((now - client.refilledAt) / 1000) * 40);
    client.refilledAt = now;
    if (client.tokens < 1) return false;
    client.tokens -= 1;
    return true;
  }

  function send(client, msg) {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg));
  }

  function broadcast(room, msg, except) {
    const data = JSON.stringify(msg);
    for (const peer of room.peers.values()) {
      if (peer !== except && peer.ws.readyState === 1) peer.ws.send(data);
    }
  }

  const publicPeer = (c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    mic: c.mic,
    ...c.state,
  });

  function tooManyFailures(ip) {
    const entry = joinFailures.get(ip);
    if (!entry) return false;
    if (Date.now() > entry.resetAt) {
      joinFailures.delete(ip);
      return false;
    }
    return entry.count >= config.maxJoinFailures;
  }

  function recordFailure(ip) {
    const now = Date.now();
    const entry = joinFailures.get(ip);
    if (!entry || now > entry.resetAt) joinFailures.set(ip, { count: 1, resetAt: now + 60_000 });
    else entry.count += 1;
  }

  function handle(client, msg) {
    if (!client.room) {
      if (msg.t === 'create') return onCreate(client, msg);
      if (msg.t === 'join') return onJoin(client, msg);
      return; // nothing else is allowed before presenting a code
    }
    const room = client.room;
    switch (msg.t) {
      case 'move': {
        if (!Array.isArray(msg.p) || !finite(msg.p[0]) || !finite(msg.p[1]) || !finite(msg.r)) return;
        const l = msg.l === 1 ? 1 : 0; // which floor of the house
        client.state = {
          p: clampToLevel(msg.p[0], msg.p[1], l),
          l,
          r: msg.r,
          a: msg.a === 1 || msg.a === 2 ? msg.a : 0,
          s: Number.isInteger(msg.s) && msg.s >= 0 && msg.s < MAX_SEATS ? msg.s : -1,
        };
        broadcast(room, { t: 'move', id: client.id, ...client.state }, client);
        return;
      }
      case 'chat': {
        const text = cleanText(msg.text, 500);
        if (!text) return;
        const entry = { t: 'chat', id: client.id, name: client.name, color: client.color, text, ts: Date.now() };
        room.history.push(entry);
        if (room.history.length > 40) room.history.shift();
        broadcast(room, entry);
        return;
      }
      case 'emote': {
        if (typeof msg.e !== 'string' || !msg.e || msg.e.length > 16) return;
        broadcast(room, { t: 'emote', id: client.id, e: msg.e });
        return;
      }
      case 'mic': {
        client.mic = msg.on === true;
        broadcast(room, { t: 'mic', id: client.id, on: client.mic });
        return;
      }
      case 'screen': {
        if (msg.on === true) {
          if (room.presenter && room.presenter.id !== client.id) {
            const who = room.peers.get(room.presenter.id);
            send(client, { t: 'screen-denied', by: who ? who.name : 'Someone' });
            return;
          }
          if (typeof msg.streamId !== 'string' || msg.streamId.length > 128) return;
          room.presenter = { id: client.id, streamId: msg.streamId };
          // The big screen is one screen: a presentation puts the film on hold.
          if (room.tv.item && room.tv.playing) {
            holdTv(room);
            broadcastTv(room, 'pause', null);
          }
        } else {
          if (!room.presenter || room.presenter.id !== client.id) return;
          room.presenter = null;
        }
        broadcast(room, { t: 'screen', presenter: room.presenter });
        return;
      }
      case 'tv':
        return onTv(client, room, msg);
      case 'signal': {
        const target = typeof msg.to === 'string' ? room.peers.get(msg.to) : null;
        if (!target || !msg.data || typeof msg.data !== 'object') return;
        send(target, { t: 'signal', from: client.id, data: msg.data });
        return;
      }
      default:
        return;
    }
  }

  // ------------------------------------------------------------------ TV ---

  const tvPosition = (tv, now = Date.now()) => (tv.playing ? tv.pos + (now - tv.at) / 1000 : tv.pos);

  const tvSnapshot = (tv) => ({ item: tv.item, playing: tv.playing, pos: tv.pos, at: tv.at, queue: tv.queue });

  function broadcastTv(room, op, client) {
    broadcast(room, { t: 'tv', tv: tvSnapshot(room.tv), now: Date.now(), op, by: client ? client.id : null });
  }

  /** Freeze the picture where it is. */
  function holdTv(room, pos) {
    const tv = room.tv;
    const now = Date.now();
    tv.pos = finite(pos) ? clamp(pos, 0, MAX_POSITION) : tvPosition(tv, now);
    tv.playing = false;
    tv.at = now;
  }

  function startTv(room, item) {
    const tv = room.tv;
    tv.item = item;
    tv.pos = item ? item.start : 0;
    tv.at = Date.now();
    // Nothing plays over a presentation; it is ready for when the presenter is done.
    tv.playing = Boolean(item) && !room.presenter;
  }

  function makeTvItem(room, client, msg) {
    const media = parseMedia(msg.url);
    if (!media) return null;
    room.tv.seq += 1;
    return { key: `m${room.tv.seq}`, ...media, title: cleanText(msg.title, 120), by: client.name };
  }

  function onTv(client, room, msg) {
    const tv = room.tv;
    const presenting = room.presenter ? (room.peers.get(room.presenter.id)?.name ?? 'Someone') : null;
    const deny = (reason, extra = {}) => send(client, { t: 'tv-denied', reason, ...extra });

    switch (msg.op) {
      case 'load':
      case 'queue': {
        const later = msg.op === 'queue' && tv.item;
        if (!later && msg.op === 'load' && presenting) return deny('presenting', { by: presenting });
        if (later && tv.queue.length >= MAX_QUEUE) return deny('queue-full');
        const item = makeTvItem(room, client, msg);
        if (!item) return deny('bad-link');
        if (later) tv.queue.push(item);
        else startTv(room, item);
        return broadcastTv(room, later ? 'queue' : 'load', client);
      }
      case 'play': {
        if (!tv.item || tv.playing) return;
        if (presenting) return deny('presenting', { by: presenting });
        if (finite(msg.pos)) tv.pos = clamp(msg.pos, 0, MAX_POSITION);
        tv.playing = true;
        tv.at = Date.now();
        return broadcastTv(room, 'play', client);
      }
      case 'pause': {
        if (!tv.item || !tv.playing) return;
        holdTv(room, msg.pos);
        return broadcastTv(room, 'pause', client);
      }
      case 'seek': {
        if (!tv.item || tv.item.live || !finite(msg.pos)) return;
        tv.pos = clamp(msg.pos, 0, MAX_POSITION);
        tv.at = Date.now();
        return broadcastTv(room, 'seek', client);
      }
      case 'ended':
        // Every viewer reports the end of the film; only the first one counts.
        if (!tv.item || msg.key !== tv.item.key) return;
        startTv(room, tv.queue.shift() ?? null);
        return broadcastTv(room, 'ended', null);
      case 'next': {
        if (!tv.item) return;
        startTv(room, tv.queue.shift() ?? null);
        return broadcastTv(room, 'next', client);
      }
      case 'remove': {
        const before = tv.queue.length;
        tv.queue = tv.queue.filter((item) => item.key !== msg.key);
        if (tv.queue.length !== before) broadcastTv(room, 'remove', client);
        return;
      }
      case 'title': {
        // A player found out what the thing is actually called.
        const title = cleanText(msg.title, 120);
        const item = tv.item?.key === msg.key ? tv.item : tv.queue.find((q) => q.key === msg.key);
        if (!item || item.title || !title) return;
        item.title = title;
        return broadcastTv(room, 'title', null);
      }
      case 'stop': {
        if (!tv.item && !tv.queue.length) return;
        tv.queue = [];
        startTv(room, null);
        return broadcastTv(room, 'stop', client);
      }
      default:
        return;
    }
  }

  function onCreate(client, msg) {
    if (!config.allowCreate) return send(client, { t: 'error', reason: 'create-disabled' });
    let code;
    do code = generateCode();
    while (rooms.has(code));
    const name = cleanText(msg.name, 20) || 'Guest';
    const room = makeRoom(code, cleanText(msg.roomName, 32) || `${name}'s city`, false);
    enter(client, room, msg);
  }

  function onJoin(client, msg) {
    if (tooManyFailures(client.ip)) return send(client, { t: 'error', reason: 'rate-limited' });
    const room = rooms.get(normalizeCode(msg.code));
    if (!room) {
      recordFailure(client.ip);
      return send(client, { t: 'error', reason: 'bad-code' });
    }
    if (room.peers.size >= config.maxPeers) return send(client, { t: 'error', reason: 'room-full' });
    enter(client, room, msg);
  }

  function enter(client, room, msg) {
    clearTimeout(room.expiry);
    room.expiry = null;
    client.name = cleanText(msg.name, 20) || 'Guest';
    client.color = cleanColor(msg.color);
    // Spread arrivals out in front of the door so nobody spawns inside a friend.
    client.state = { p: spawnPoint(room.peers.size), l: 0, r: 0, a: 0, s: -1 };
    client.room = room;
    const peers = [...room.peers.values()].map(publicPeer);
    room.peers.set(client.id, client);
    // The room keeps the clock of whoever opened it (or, for a permanent room,
    // of whoever walks into it first).
    const tz = validZone(msg.tz);
    if (!room.sky && tz) {
      room.sky = { tz, by: client.name };
      broadcast(room, { t: 'sky', sky: room.sky }, client);
    }
    send(client, {
      t: 'joined',
      id: client.id,
      code: room.code,
      roomName: room.name,
      you: publicPeer(client),
      peers,
      presenter: room.presenter,
      sky: room.sky,
      tv: tvSnapshot(room.tv),
      now: Date.now(),
      history: room.history,
      iceServers: config.iceServers,
      maxPeers: config.maxPeers,
    });
    broadcast(room, { t: 'peer-join', peer: publicPeer(client) }, client);
  }

  function leave(client) {
    const room = client.room;
    if (!room) return;
    client.room = null;
    room.peers.delete(client.id);
    if (room.presenter && room.presenter.id === client.id) {
      room.presenter = null;
      broadcast(room, { t: 'screen', presenter: null });
    }
    broadcast(room, { t: 'peer-leave', id: client.id });
    // Nobody is watching: hold the film so the next person in finds it where it was left.
    if (room.peers.size === 0 && room.tv.playing) holdTv(room);
    // A permanent room has no owner: the next person in brings their own clock.
    if (room.peers.size === 0 && room.persistent) room.sky = null;
    if (room.peers.size === 0 && !room.persistent) {
      // Keep the code alive for a while so a refresh or a late friend still gets in.
      room.expiry = setTimeout(() => {
        if (room.peers.size === 0) rooms.delete(room.code);
      }, config.roomTtlMs);
      room.expiry.unref?.();
    }
  }

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const client = ws.client;
      if (!client) continue;
      if (!client.alive) {
        ws.terminate(); // missed a whole heartbeat: the tab is gone
        continue;
      }
      client.alive = false;
      if (ws.readyState === 1) ws.ping();
    }
    const now = Date.now();
    for (const [ip, entry] of joinFailures) if (now > entry.resetAt) joinFailures.delete(ip);
  }, 30_000);
  heartbeat.unref();

  return {
    server,
    rooms,
    listen(port = 0, host) {
      return new Promise((resolve) => server.listen(port, host, () => resolve(server.address().port)));
    },
    close() {
      clearInterval(heartbeat);
      for (const room of rooms.values()) clearTimeout(room.expiry);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// ------------------------------------------------------------------ main ---

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.loadEnvFile?.(); // picks up ./.env when there is one
  } catch {
    /* no .env file: configuration comes from the environment */
  }
  const env = process.env;
  const app = createCoSpaceServer(optionsFromEnv(env));
  const port = Number(env.PORT) || 3000;
  app.listen(port, env.HOST).then((actual) => {
    console.log(`[rou] listening on http://localhost:${actual}`);
    if (env.INVITE_CODES) console.log(`[rou] permanent cities: ${[...app.rooms.keys()].join(', ')}`);
  });
}
