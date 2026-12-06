// Thin WebSocket client: JSON messages in, typed events out.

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
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${scheme}://${location.host}/ws`);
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
        else reject(new Error('Could not reach the CoSpace server.'));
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
