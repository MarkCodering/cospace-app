// The one keyboard listener of the game layer. Screens do not listen for keys
// themselves: they open a *layer* here and name the keys they want. The router
// decides who gets a key press and keeps it away from the house underneath
// (walking, chat, TV, map and driving shortcuts) while a screen is in front.
//
// Key names are `event.key` in lower case, with 'space' for the space bar:
// 'escape', 'enter', 'space', 'arrowleft', 'b', '1'…

const NOT_TYPED_IN = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

/** True for anything the player types or picks in with the keyboard. */
export function isField(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  return el instanceof HTMLInputElement && !NOT_TYPED_IN.has(el.type);
}

const nameOf = (event) => {
  const key = event.key;
  if (typeof key !== 'string' || !key) return '';
  return key === ' ' ? 'space' : key.toLowerCase();
};

/**
 * @param {{
 *   root?: () => Element | null,        the element the game's own screens live in (#rou)
 *   bindsOn?: () => boolean,            whether the always-on shortcuts apply right now
 *   onBlocking?: (name: string, open: boolean) => void,  a blocking layer opened or closed
 *   onChange?: (info: { name: string, blocking: boolean, open: boolean }) => void,
 * }} [options]
 */
export function createKeys(options = {}) {
  /** @type {{ name: string, handlers: Record<string, (event: KeyboardEvent) => unknown>, blocking: boolean }[]} */
  const layers = []; // bottom first; the last one is in front
  /** @type {Map<string, Set<(event: KeyboardEvent) => unknown>>} */
  const binds = new Map();

  const inGame = (el) => el instanceof Element && Boolean(options.root?.()?.contains(el));

  /** Run a handler; a handler that returns false says "not mine" and the key carries on. */
  function run(fn, event) {
    if (typeof fn !== 'function') return false;
    try {
      return fn(event) !== false;
    } catch (err) {
      console.error('[game] A key handler failed', err);
      return true;
    }
  }

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = nameOf(event);
    if (!key) return;
    const target = event.target;
    const blocked = keys.blocked;

    if (isField(target)) {
      // The house's own fields (chat, the lobby form) keep working unless a screen covers them.
      if (!inGame(target) && !blocked) return;
      event.stopImmediatePropagation(); // typing never walks the avatar or toggles the TV
      const submits = key === 'enter' && !(target instanceof HTMLTextAreaElement);
      if (inGame(target) && !event.repeat && (key === 'escape' || submits)) {
        const top = layers[layers.length - 1];
        if (top && run(top.handlers[key], event)) event.preventDefault();
      }
      return;
    }

    // Enter and Space on a focused button already press it; do not also treat them as shortcuts.
    const presses = (key === 'enter' || key === 'space') && target instanceof Element && Boolean(target.closest('button, a[href], summary, [role="button"], input'));
    let used = false;
    if (!presses && !event.repeat) {
      for (let i = layers.length - 1; i >= 0 && !used; i--) {
        used = run(layers[i].handlers[key], event);
        if (layers[i].blocking) break; // nothing under a blocking layer hears keys
      }
      if (!used && !blocked && (options.bindsOn?.() ?? true)) {
        for (const fn of [...(binds.get(key) ?? [])]) used = run(fn, event) || used;
      }
    }
    if (used) event.preventDefault();
    if (used || blocked) event.stopImmediatePropagation();
  }

  // Capture phase on window, registered before the map and the car add theirs.
  window.addEventListener('keydown', onKeyDown, true);

  const keys = {
    /** True while a blocking layer (a venue, a duel, a modal, a full screen) is open. */
    get blocked() {
      return layers.some((layer) => layer.blocking);
    },
    /** The name of the layer in front, or null. */
    get top() {
      return layers[layers.length - 1]?.name ?? null;
    },
    /** Names of the open layers, bottom first. */
    get open() {
      return layers.map((layer) => layer.name);
    },
    isOpen: (name) => layers.some((layer) => layer.name === name),

    /**
     * Open a layer in front of the others. `handlers` maps key names to functions.
     * A `blocking` layer also keeps every key away from the house and holds the game clock.
     * Returns a function that closes the layer (safe to call twice).
     */
    layer(name, handlers = {}, { blocking = false } = {}) {
      const layer = { name: String(name), handlers, blocking: Boolean(blocking) };
      const wasBlocked = keys.blocked;
      layers.push(layer);
      if (layer.blocking) options.onBlocking?.(layer.name, true, !wasBlocked);
      options.onChange?.({ name: layer.name, blocking: layer.blocking, open: true });
      let closed = false;
      return () => {
        if (closed) return;
        closed = true;
        const at = layers.indexOf(layer);
        if (at >= 0) layers.splice(at, 1);
        if (layer.blocking) options.onBlocking?.(layer.name, false, !keys.blocked);
        options.onChange?.({ name: layer.name, blocking: layer.blocking, open: false });
      };
    },

    /**
     * An always-on shortcut (B for the phone, Z to pause…). It runs when no blocking layer is
     * open, no field has the focus and a career is in play. Returns a function that removes it.
     */
    bind(key, fn) {
      key = String(key).toLowerCase();
      if (!binds.has(key)) binds.set(key, new Set());
      binds.get(key).add(fn);
      return () => binds.get(key)?.delete(fn);
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown, true);
    },
  };
  return keys;
}
