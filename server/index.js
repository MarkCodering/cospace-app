// CoSpace server: serves the built client and runs the realtime room hub.
//
// Rooms are in-memory and addressed by invitation code. Nothing about a room
// is revealed to a socket until it has presented a valid code.

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomInt, randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// No 0/O, 1/I/L: codes get read aloud and typed on phones.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

// Walkable area of the office, in metres. Mirrors src/scene/layout.js.
const BOUNDS = { x: 6.6, z: 4.6 };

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
    console.warn('[cospace] ICE_SERVERS is not valid JSON, using public STUN only');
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
    maxPeers: options.maxPeers ?? 12,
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
      history: [],
      expiry: null,
    };
    rooms.set(code, room);
    return room;
  }

  for (const code of config.inviteCodes) makeRoom(code, 'The Studio', true);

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
          res.end('CoSpace client is not built yet. Run `npm run build` first.');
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
      state: { p: [0, -3.6], r: 0, a: 0, s: -1 },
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
        console.error('[cospace] handler error', err);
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
        client.state = {
          p: [clamp(msg.p[0], -BOUNDS.x, BOUNDS.x), clamp(msg.p[1], -BOUNDS.z, BOUNDS.z)],
          r: msg.r,
          a: msg.a === 1 || msg.a === 2 ? msg.a : 0,
          s: Number.isInteger(msg.s) && msg.s >= 0 && msg.s < 64 ? msg.s : -1,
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
        } else {
          if (!room.presenter || room.presenter.id !== client.id) return;
          room.presenter = null;
        }
        broadcast(room, { t: 'screen', presenter: room.presenter });
        return;
      }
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

  function onCreate(client, msg) {
    if (!config.allowCreate) return send(client, { t: 'error', reason: 'create-disabled' });
    let code;
    do code = generateCode();
    while (rooms.has(code));
    const name = cleanText(msg.name, 20) || 'Guest';
    const room = makeRoom(code, cleanText(msg.roomName, 32) || `${name}'s space`, false);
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
    const slot = room.peers.size;
    client.state = {
      p: [clamp(-1.6 + (slot % 5) * 0.8, -BOUNDS.x, BOUNDS.x), -3.9 + Math.floor(slot / 5) * 0.7],
      r: 0,
      a: 0,
      s: -1,
    };
    client.room = room;
    const peers = [...room.peers.values()].map(publicPeer);
    room.peers.set(client.id, client);
    send(client, {
      t: 'joined',
      id: client.id,
      code: room.code,
      roomName: room.name,
      you: publicPeer(client),
      peers,
      presenter: room.presenter,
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
    console.log(`[cospace] listening on http://localhost:${actual}`);
    if (env.INVITE_CODES) console.log(`[cospace] permanent rooms: ${[...app.rooms.keys()].join(', ')}`);
  });
}
