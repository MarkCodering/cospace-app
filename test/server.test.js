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
function connect() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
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
  assert.equal(joined.roomName, "Mark's space");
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
  assert.equal(move.p[0], 6.6, 'positions are clamped to the room');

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
