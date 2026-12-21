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
      showLobbyError('Give your founder a name first.');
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
      showLobbyError('Enter the city code another founder shared with you.');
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
  $('join').textContent = busy ? (label ?? 'Opening the garage door…') : 'Join a city';
}

export function enterRoomUi() {
  document.body.classList.add('in-room');
  $('hud').hidden = false;
  $('stage').focus({ preventScroll: true });
  setTimeout(() => $('help').classList.add('fade'), 14000);
}

// ------------------------------------------------------------------ HUD ---

/** The host's time of day under the room's name. */
export function setClock({ time, place, by, up, next }) {
  const el = $('room-clock');
  const text = `${up ? '☀\uFE0E' : '☾\uFE0E'} ${time} in ${place}`;
  if (el.textContent === text) return;
  el.textContent = text;
  el.title = `${by ? `The light follows ${by}'s clock in ${place}` : `The light follows the clock in ${place}`}. ${next}.`;
}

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

/**
 * Theater mode: whatever is on the big screen, filling the window. For a shared
 * screen that is a plain, sharp video; for the TV it is the player itself.
 */
export const theater = {
  stream: null,
  tvOn: false,
  setStream(stream, caption) {
    this.stream = stream;
    $('btn-theater').hidden = !stream && !this.tvOn;
    $('theater-caption').textContent = caption ?? '';
    if (!stream) this.close();
    else if (!$('theater').hidden) $('theater-video').srcObject = stream;
  },
  setTv(on) {
    this.tvOn = on;
    $('btn-theater').hidden = !this.stream && !on;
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

// ------------------------------------------------------------------- TV ---

const KIND = { youtube: 'YouTube', vimeo: 'Vimeo', twitch: 'Twitch', 'twitch-vod': 'Twitch', file: 'Video file' };
const BULBS = 15;

const stamp = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60) % 60;
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};

/** A small picture for a video: YouTube's own thumbnail, or a lettered tile. */
function thumb(node, item) {
  node.style.backgroundImage = item.kind === 'youtube' ? `url("https://i.ytimg.com/vi/${encodeURIComponent(item.id)}/mqdefault.jpg")` : '';
  node.textContent = item.kind === 'youtube' ? '' : KIND[item.kind][0];
  node.dataset.kind = item.kind;
}

/** The remote: what is on, the link box, what is up next. */
export const tv = {
  actions: null,
  dragging: false,
  shownKey: null,

  init(actions) {
    this.actions = actions;
    const url = $('tv-url');
    $('tv-panel').querySelector('.marquee').append(...Array.from({ length: BULBS }, (_, i) => el('i', { style: `--n:${i}` })));

    const send = (how) => {
      const value = url.value.trim();
      if (!value) {
        this.error('Paste a link first.');
        url.focus();
        return;
      }
      this.error(null);
      actions[how](value);
      url.value = '';
    };
    $('tv-form').addEventListener('submit', (event) => {
      event.preventDefault();
      send('load');
    });
    $('tv-add').addEventListener('click', () => send('queue'));
    url.addEventListener('input', () => this.error(null));

    $('btn-tv').addEventListener('click', () => this.toggle());
    $('tv-close').addEventListener('click', () => this.close());
    $('tv-play').addEventListener('click', () => actions.toggle());
    $('tv-back').addEventListener('click', () => actions.skip(-10));
    $('tv-fwd').addEventListener('click', () => actions.skip(10));
    $('tv-next').addEventListener('click', () => actions.next());
    $('tv-off').addEventListener('click', () => actions.stop());
    $('tv-sound').addEventListener('click', () => actions.sound());
    $('tv-bar-close').addEventListener('click', () => actions.theater(false));

    const seek = $('tv-seek');
    seek.addEventListener('input', () => {
      this.dragging = true;
      $('tv-elapsed').textContent = stamp(Number(seek.value));
    });
    seek.addEventListener('change', () => {
      this.dragging = false;
      actions.seek(Number(seek.value));
    });

    const volume = $('tv-volume');
    volume.value = store.get('tv-volume', '80');
    actions.volume(Number(volume.value) / 100);
    volume.addEventListener('input', () => {
      actions.volume(Number(volume.value) / 100);
      store.set('tv-volume', volume.value);
    });
  },

  get isOpen() {
    return !$('tv-panel').hidden;
  },
  open() {
    $('tv-panel').hidden = false;
    $('btn-tv').setAttribute('aria-expanded', 'true');
    $('tv-url').focus({ preventScroll: true });
  },
  close() {
    $('tv-panel').hidden = true;
    $('btn-tv').setAttribute('aria-expanded', 'false');
    $('stage').focus({ preventScroll: true });
  },
  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  },

  /** Say why a pasted link was not taken (or pass null to clear it). */
  error(message) {
    const box = $('tv-error');
    box.textContent = message ?? '';
    box.hidden = !message;
    if (message && !this.isOpen) toast(message, 5000);
  },

  /** Redraw the remote. `presenter` is the name of whoever is sharing a screen over the TV, if anyone. */
  render(view, { presenter }) {
    const { item, queue, playing } = view;
    const panel = $('tv-panel');
    panel.dataset.state = !item ? 'off' : playing && !presenter ? 'playing' : 'paused';
    $('btn-tv').querySelector('.live').hidden = !item;
    $('tv-heading').textContent = !item ? 'Nothing on yet' : presenter ? `Waiting for ${presenter}'s screen` : item.live ? (playing ? 'Live now' : 'Live, paused') : playing ? 'On now' : 'Paused';

    $('tv-now').hidden = !item;
    $('tv-off').hidden = !item;
    $('tv-add').hidden = !item;
    $('tv-put').textContent = item ? 'Put it on now' : 'Put it on';
    $('tv-form').querySelector('label').textContent = item ? 'Paste another link' : 'Paste a link to watch together';
    if (item) {
      if (this.shownKey !== item.key) {
        this.shownKey = item.key;
        thumb($('tv-thumb'), item);
      }
      $('tv-title').textContent = view.title;
      $('tv-meta').textContent = `${KIND[item.kind]}, put on by ${item.by}`;
      const problem = $('tv-problem');
      problem.textContent = view.problem ?? '';
      problem.hidden = !view.problem;
      $('tv-sound').hidden = !view.needsSound;
      const play = $('tv-play');
      play.classList.toggle('playing', playing);
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      play.disabled = Boolean(presenter);
      panel.querySelector('.tv-scrub').hidden = Boolean(item.live);
      $('tv-back').hidden = $('tv-fwd').hidden = Boolean(item.live);
      $('tv-next').hidden = queue.length === 0;
      this.progress(view);
    } else {
      this.shownKey = null;
    }

    $('tv-next-up').hidden = queue.length === 0;
    $('tv-queue').replaceChildren(
      ...queue.map((q) => {
        const title = q.title || `${KIND[q.kind]} video`;
        const picture = el('div', { class: 'tv-thumb small' });
        thumb(picture, q);
        const remove = el('button', { type: 'button', class: 'icon', title: 'Take it off the list' });
        remove.setAttribute('aria-label', `Take ${title} off the list`);
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'; // static markup
        remove.addEventListener('click', () => this.actions.remove(q.key));
        return el('li', {}, picture, el('div', { class: 'tv-what' }, el('p', { class: 'tv-title', textContent: title }), el('p', { class: 'tv-meta', textContent: `Added by ${q.by}` })), remove);
      }),
    );
  },

  /** Move the playhead along. Cheap enough to call a few times a second. */
  progress(view) {
    if (!view.item || view.item.live || $('tv-panel').hidden) return;
    const seek = $('tv-seek');
    const length = view.duration || 0;
    seek.disabled = !length;
    $('tv-length').textContent = length ? stamp(length) : '-:--';
    if (this.dragging) return;
    seek.max = String(Math.max(1, Math.floor(length)));
    seek.value = String(Math.min(view.position, length || view.position));
    $('tv-elapsed').textContent = stamp(view.position);
  },

  /** The bar across the top while the TV fills the window. */
  setTheater(on, title) {
    document.body.classList.toggle('tv-theater', on);
    $('tv-bar').hidden = !on;
    $('tv-bar-title').textContent = title ?? '';
    $('btn-theater').setAttribute('aria-pressed', String(on));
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
  // The theater button and T go to whichever has the big screen: a shared screen, or the TV.
  const bigScreen = () => (theater.stream ? theater.toggle() : tv.actions.theater());
  $('btn-theater').addEventListener('click', bigScreen);
  $('theater-close').addEventListener('click', () => theater.close());
  $('btn-leave').addEventListener('click', () => actions.leave());
  $('invite').addEventListener('click', () => actions.invite());
  $('prompt').addEventListener('click', () => actions.sit());

  window.addEventListener('keydown', (event) => {
    if (!document.body.classList.contains('in-room') || document.body.matches('.mapping,.driving')) return;
    const typing = event.target instanceof HTMLInputElement && event.target.type !== 'range';
    if (event.key === 'Escape') {
      if (theater.isOpen) theater.close();
      else if (document.body.classList.contains('tv-theater')) tv.actions.theater(false);
      else if (tv.isOpen) tv.close();
      else if (typing) {
        input.blur();
        $('stage').focus({ preventScroll: true });
      }
      return;
    }
    if (typing || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      input.focus();
    } else if (key === 'e') actions.sit();
    else if (key === 'm') actions.toggleMic();
    else if (key === 't') bigScreen();
    else if (key === 'v') tv.toggle();
    else if (key === ' ' && tv.actions.isOn() && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      tv.actions.toggle();
    }
    else if (/^[1-6]$/.test(key)) actions.emote(EMOTES[Number(key) - 1]);
  });
}

export function fatal(message) {
  document.body.append(el('p', { class: 'fatal', textContent: message }));
}
