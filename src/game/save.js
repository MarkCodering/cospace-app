// Careers live in this browser's localStorage: one autosave per founder name,
// written at calm moments and whenever the page is about to go away. A short
// list of finished careers (the endings reached) is kept next to them.

import { serialize, deserialize, selectors } from '../../shared/game/index.js';

const PREFIX = 'rou:career:v1:';
const RECORDS = 'rou:records:v1';
const MOST_RECORDS = 40;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked (private mode, embedded frame): the game still runs, without saves
  }
}

/**
 * @param {ReturnType<import('./store.js').createStore>} store
 * @param {ReturnType<import('./bus.js').createBus>} bus
 * @param {() => string | null | undefined} founderName the name on the lobby form: it picks the slot
 */
export function createSave(store, bus, founderName) {
  let written = null; // the text this tab last wrote, to tell its own writes from another tab's
  let taken = false; // another tab is playing this founder: stop saving over it

  const key = () => {
    const name = String(founderName() ?? '').trim().toLowerCase();
    return name ? PREFIX + name : null;
  };

  window.addEventListener('storage', (event) => {
    if (taken || !event.key || event.key !== key()) return;
    if (event.newValue == null || event.newValue === written) return;
    if (!store.state) return;
    taken = true;
    bus.emit('save:taken', { key: event.key });
  });

  const save = {
    /** False when this browser will not keep saves. */
    get available() {
      return Boolean(storage());
    },
    /** True once another tab was seen playing the same founder; this tab then stops autosaving. */
    get taken() {
      return taken;
    },

    /** Write the current career. Returns true when it was stored. */
    write() {
      const state = store.state;
      const slot = key();
      if (!state || state.mode === 'create' || !slot || taken) return false;
      try {
        const text = serialize(state);
        const box = storage();
        if (!box) return false;
        written = text;
        box.setItem(slot, text);
        return true;
      } catch (err) {
        console.warn('[game] Could not save', err);
        return false;
      }
    },

    /** The saved career as a live state, or null. A save that cannot be read is set aside, not lost. */
    read() {
      const slot = key();
      if (!slot) return null;
      let text = null;
      try {
        text = storage()?.getItem(slot) ?? null;
      } catch {
        return null;
      }
      if (!text) return null;
      try {
        return deserialize(text);
      } catch (err) {
        console.warn('[game] The saved career could not be read; it was set aside', err);
        try {
          storage()?.setItem(`${slot}:unreadable`, text);
          storage()?.removeItem(slot);
        } catch {
          /* nothing more to do */
        }
        return null;
      }
    },

    /** Forget the saved career of this founder. */
    clear() {
      try {
        const slot = key();
        if (slot) storage()?.removeItem(slot);
        written = null;
        taken = false;
      } catch {
        /* nothing to clear */
      }
    },

    /** A short description of the saved career for the welcome screen, or null. */
    summary() {
      return summarise(save.read());
    },

    /** The career as text, for moving it to another browser. */
    exportText() {
      return store.state ? serialize(store.state) : '';
    },

    /** Load a career from exported text. Throws with a readable message when the text is not a save. */
    importText(text) {
      const state = deserialize(String(text).trim());
      taken = false;
      store.load(state);
      save.write();
      return state;
    },

    /** Finished careers in this browser, newest first: `[{ founder, company, ending, week, netWorth, at }]`. */
    records() {
      try {
        const list = JSON.parse(storage()?.getItem(RECORDS) ?? '[]');
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },

    /** Remember how a career ended. */
    record(state) {
      const summary = summarise(state);
      if (!summary) return;
      const entry = { ...summary, ending: state.ending?.id ?? null, at: Date.now() };
      try {
        storage()?.setItem(RECORDS, JSON.stringify([entry, ...save.records()].slice(0, MOST_RECORDS)));
      } catch {
        /* a full or blocked store: the ending screen still shows */
      }
    },
  };
  return save;
}

/** @returns {{ founder: string, company: string | null, week: number, stage: number, netWorth: number, ended: boolean } | null} */
export function summarise(state) {
  if (!state || state.mode === 'create') return null;
  let netWorth = 0;
  try {
    netWorth = selectors.netWorth(state);
  } catch {
    /* an older save the selectors cannot read: the summary still shows */
  }
  return {
    founder: state.founder?.name ?? 'Founder',
    company: state.company?.name ?? null,
    week: state.week ?? 0,
    stage: state.company?.stage ?? 1,
    netWorth,
    ended: state.mode === 'ended',
  };
}
