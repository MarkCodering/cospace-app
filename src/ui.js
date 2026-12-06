// Everything DOM: the lobby form, the HUD, chat, toasts. No 3D in here.
// User-supplied strings only ever reach the page through textContent.

export const COLORS = ['#e8a25c', '#d9643a', '#c2506b', '#8f6bc9', '#4f8fd6', '#3fa7a0', '#6aa84f', '#e7c84b'];
export const EMOTES = ['👋', '❤️', '😂', '🎉', '👍', '☕'];

const $ = (id) => document.getElementById(id);

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else node[k] = v;
  }
  node.append(...children);
  return node;
};

const store = {
  get(key, fallback) {
    try {
      return localStorage.getItem(`cospace:${key}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`cospace:${key}`, value);
    } catch {
      /* private mode: fine, just don't remember */
    }
  },
};

export const cleanCode = (value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------------------------------------------------------------- lobby ---

export function initLobby({ onJoin, onCreate }) {
  const name = $('name');
  const code = $('code');
  const swatches = $('swatches');

  const savedColor = store.get('color', COLORS[Math.floor(Math.random() * COLORS.length)]);
  COLORS.forEach((c, i) => {
    const input = el('input', { type: 'radio', name: 'color', value: c, checked: c === savedColor });
    input.setAttribute('aria-label', `Colour ${i + 1}`);
    swatches.append(el('label', { style: `--c:${c}` }, input));
  });
  if (!swatches.querySelector('input:checked')) swatches.querySelector('input').checked = true;

  name.value = store.get('name', '');
  const fromLink = cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  if (fromLink) code.value = fromLink;
  code.addEventListener('input', () => {
    code.value = cleanCode(code.value);
  });
  (name.value ? (code.value ? $('join') : code) : name).focus({ preventScroll: true });

  const identity = () => {
    const who = name.value.trim();
    if (!who) {
      showLobbyError('Tell us your name first.');
      name.focus();
      return null;
    }
    const color = swatches.querySelector('input:checked').value;
    store.set('name', who);
    store.set('color', color);
    return { name: who, color };
  };

  $('join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const me = identity();
    if (!me) return;
    const value = cleanCode(code.value);
    if (value.length < 4) {
      showLobbyError('Enter the invitation code a friend shared with you.');
      code.focus();
      return;
    }
    onJoin({ ...me, code: value });
  });

  $('create').addEventListener('click', () => {
    const me = identity();
    if (me) onCreate(me);
  });
}

export function showLobbyError(message) {
  const box = $('error');
  box.textContent = message ?? '';
  box.hidden = !message;
}

export function setLobbyBusy(busy, label) {
  $('join').disabled = busy;
  $('create').disabled = busy;
  $('join').textContent = busy ? (label ?? 'Opening the door…') : 'Enter the room';
}

export function enterRoomUi() {
  document.body.classList.add('in-room');
  $('hud').hidden = false;
  $('stage').focus({ preventScroll: true });
  setTimeout(() => $('help').classList.add('fade'), 14000);
}

// ------------------------------------------------------------------ HUD ---

export function setRoom({ roomName, code }) {
  $('room-name').textContent = roomName;
  $('room-code').textContent = code;
}

const MIC_OFF =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M4 4l16 16"/></svg>';

/** @param {{id: string, name: string, color: string, mic: boolean, me: boolean, presenting: boolean}[]} people */
export function renderPeople(people) {
  $('room-count').textContent = people.length === 1 ? 'Just you so far' : `${people.length} here`;
  const list = $('people');
  list.replaceChildren(
    ...people.map((p) => {
      const li = el('li', {}, el('i', { class: 'dot', style: `--c:${p.color}` }), el('span', { class: 'who', textContent: p.me ? `${p.name} (you)` : p.name }));
      li.dataset.id = p.id;
      if (p.presenting) li.append(el('span', { class: 'tag', textContent: 'Live' }));
      if (!p.mic) {
        const muted = el('span', { class: 'muted', title: 'Muted' });
        muted.innerHTML = MIC_OFF; // static markup, no user data
        li.append(muted);
      }
      return li;
    }),
  );
}

export function markSpeaking(id, speaking) {
  const li = $('people').querySelector(`li[data-id="${CSS.escape(id)}"]`);
  if (li) li.classList.toggle('speaking', speaking);
}

export function chatMessage({ name, color, text }) {
  const li = el('li', {}, el('b', { textContent: name, style: `--c:${color}` }), document.createTextNode(text));
  appendChat(li);
}

export function chatSystem(text) {
  appendChat(el('li', { class: 'system', textContent: text }));
}

function appendChat(li) {
  const log = $('chat-log');
  log.append(li);
  while (log.children.length > 80) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

export function toast(text, ms = 3200) {
  const node = el('div', { class: 'toast', textContent: text });
  $('toasts').append(node);
  setTimeout(() => node.classList.add('out'), ms);
  setTimeout(() => node.remove(), ms + 450);
}

export function setPrompt(text) {
  const prompt = $('prompt');
  if (!text) {
    prompt.hidden = true;
    return;
  }
  if (prompt.textContent !== text) prompt.textContent = text;
  prompt.hidden = false;
}

export function setMicButton(on) {
  $('btn-mic').setAttribute('aria-pressed', String(on));
  $('btn-mic').querySelector('span').textContent = on ? 'Mic on' : 'Mic';
}

export function setScreenButton(sharing) {
  $('btn-screen').setAttribute('aria-pressed', String(sharing));
  $('btn-screen').querySelector('span').textContent = sharing ? 'Stop sharing' : 'Share screen';
}

/** Theater mode: the shared screen as a plain, sharp video filling the window. */
export const theater = {
  stream: null,
  setStream(stream, caption) {
    this.stream = stream;
    $('btn-theater').hidden = !stream;
    $('theater-caption').textContent = caption ?? '';
    if (!stream) this.close();
    else if (!$('theater').hidden) $('theater-video').srcObject = stream;
  },
  get isOpen() {
    return !$('theater').hidden;
  },
  open() {
    if (!this.stream) return;
    const video = $('theater-video');
    video.srcObject = this.stream;
    video.play().catch(() => {});
    $('theater').hidden = false;
  },
  close() {
    $('theater').hidden = true;
    $('theater-video').srcObject = null;
  },
  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  },
};

/** Wire the dock, chat box and shortcuts to the callbacks main.js provides. */
export function initHud(actions) {
  const input = $('chat-input');

  $('chat-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (text) actions.chat(text);
    input.value = '';
    input.blur();
    $('stage').focus({ preventScroll: true });
  });

  const emotes = document.querySelector('.emotes');
  EMOTES.forEach((emoji, i) => {
    const button = el('button', { type: 'button', textContent: emoji, title: `React (${i + 1})` });
    button.addEventListener('click', () => actions.emote(emoji));
    emotes.append(button);
  });

  $('btn-mic').addEventListener('click', () => actions.toggleMic());
  $('btn-screen').addEventListener('click', () => actions.toggleScreen());
  $('btn-theater').addEventListener('click', () => theater.toggle());
  $('theater-close').addEventListener('click', () => theater.close());
  $('btn-leave').addEventListener('click', () => actions.leave());
  $('invite').addEventListener('click', () => actions.invite());
  $('prompt').addEventListener('click', () => actions.sit());

  window.addEventListener('keydown', (event) => {
    if (!document.body.classList.contains('in-room')) return;
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === 'Escape') {
      if (theater.isOpen) theater.close();
      else if (typing) {
        input.blur();
        $('stage').focus({ preventScroll: true });
      }
      return;
    }
    if (typing || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'enter') {
      event.preventDefault();
      input.focus();
    } else if (key === 'e') actions.sit();
    else if (key === 'm') actions.toggleMic();
    else if (key === 't') theater.toggle();
    else if (/^[1-6]$/.test(key)) actions.emote(EMOTES[Number(key) - 1]);
  });
}

export function fatal(message) {
  document.body.append(el('p', { class: 'fatal', textContent: message }));
}
