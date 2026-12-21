// The career lives in this browser's localStorage: one autosave, written at
// calm moments and whenever the page is about to go away.

import { serialize, deserialize, selectors } from '../../shared/game/index.js';

const KEY = 'rou:career:v1';

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked (private mode, embedded frame): the game still runs, without saves
  }
}

/** @param {ReturnType<import('./store.js').createStore>} store */
export function createSave(store) {
  const save = {
    /** False when this browser will not keep saves. */
    get available() {
      return Boolean(storage());
    },

    /** Write the current career. Returns true when it was stored. */
    write() {
      const state = store.state;
      if (!state || state.mode === 'create') return false;
      try {
        storage()?.setItem(KEY, serialize(state));
        return Boolean(storage());
      } catch (err) {
        console.warn('[game] Could not save', err);
        return false;
      }
    },

    /** The saved career as a live state, or null. A save that cannot be read is set aside, not lost. */
    read() {
      const text = storage()?.getItem(KEY);
      if (!text) return null;
      try {
        return deserialize(text);
      } catch (err) {
        console.warn('[game] The saved career could not be read; it was set aside', err);
        try {
          storage()?.setItem(`${KEY}:unreadable`, text);
          storage()?.removeItem(KEY);
        } catch {
          /* nothing more to do */
        }
        return null;
      }
    },

    clear() {
      try {
        storage()?.removeItem(KEY);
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
      store.load(state);
      save.write();
      return state;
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
