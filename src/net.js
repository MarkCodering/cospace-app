// Thin WebSocket client: JSON messages in, typed events out.

/**
 * Where the room server lives. By default it is this site (/ws, or /api/ws on
 * Vercel). Set VITE_SERVER_URL at build time when the room server runs somewhere
 * else, e.g. https://rooms.example.com.
 */
function socketUrl() {
  const configured = import.meta.env.VITE_SERVER_URL;
  const url = new URL(configured || __COSPACE_SOCKET_PATH__, location.href);
  if (configured && url.pathname === '/') url.pathname = '/ws';
  url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
  return url.href;
}

export class Net {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
    return this;
  }

  #emit(type, payload) {
    for (const fn of this.handlers.get(type) ?? []) fn(payload);
  }

  get open() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect() {
    this.close();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(socketUrl());
      this.ws = ws;
      let opened = false;
      ws.addEventListener('open', () => {
        opened = true;
        resolve();
      });
      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg && typeof msg.t === 'string') this.#emit(msg.t, msg);
      });
      ws.addEventListener('close', () => {
        if (this.ws !== ws) return; // superseded by a newer connection
        if (opened) this.#emit('close', {});
        else reject(new Error('Could not reach the Rise of Unicorns server.'));
      });
      ws.addEventListener('error', () => {});
    });
  }

  send(msg) {
    if (this.open) this.ws.send(JSON.stringify(msg));
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close();
  }
}
