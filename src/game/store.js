// Holds the simulation state and is the only place the client changes it:
// every action and every weekly tick goes through here, and everything that
// happened as a result (the sim's outbox) leaves through the bus.

import { createGame, tick, act, drainOutbox, serialize } from '../../shared/game/index.js';

/**
 * @param {ReturnType<import('./bus.js').createBus>} bus
 * @param {{ env?: () => object, dev?: boolean }} [options] `env` describes the world outside the sim
 *   (whether it is night in the city, who else is in the house) and is handed over with every action.
 */
export function createStore(bus, options = {}) {
  /** @type {Set<(state: object | null) => void>} */
  const listeners = new Set();
  const env = () => options.env?.() ?? {};

  const store = {
    /**
     * The simulation state, or null before a career is loaded or started. It is one object for
     * the whole career: the sim changes it in place, so holding on to it is safe.
     */
    state: null,

    /** Start a new career: the state begins in `mode: 'create'` until the company is created. */
    start(gameOptions) {
      store.state = createGame(gameOptions);
      settle(null);
      return store.state;
    },

    /** Continue from a saved state. */
    load(state) {
      store.state = state;
      settle(null);
      return state;
    },

    clear() {
      store.state = null;
      notify();
    },

    /**
     * Apply one player action. Never throws: the sim undoes a refused or faulty action itself
     * and answers `{ ok: false, error }`.
     * @returns {{ ok: boolean, error?: string }}
     */
    dispatch(action) {
      const state = store.state;
      if (!state) return { ok: false, error: 'There is no company to run yet.' };
      if (action?.type?.startsWith?.('debug/') && !options.dev) return { ok: false, error: 'Debug actions need ?dev in the address.' };
      const week = state.week;
      let before = null;
      let result;
      try {
        before = serialize(state);
        result = act(state, action, env()) ?? { ok: true };
      } catch (err) {
        // The engine catches its own faults; this is the last line of defence.
        console.error(`[game] The action "${action?.type}" failed and was undone`, err);
        if (before) restore(state, before);
        result = { ok: false, error: 'That did not work. Nothing was changed.' };
      }
      settle(week);
      return result;
    },

    /** Advance one week. */
    tick() {
      const state = store.state;
      if (!state) return;
      const week = state.week;
      try {
        tick(state);
      } catch (err) {
        // The engine isolates its systems, so this is rare; the game carries on.
        console.error('[game] The weekly tick failed', err);
      }
      settle(week);
    },

    /** Call `fn(state)` after every change. Returns a function that stops it. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  /** Put a snapshot back into the same object, so nobody is left holding a stale state. */
  function restore(state, text) {
    try {
      const saved = JSON.parse(text);
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, saved);
    } catch (err) {
      console.error('[game] The state could not be restored', err);
    }
  }

  /**
   * Hand out what the sim queued for the interface, then tell everyone the state moved.
   * `week` is the week before the change: when weeks went by (a tick, or a trip across the
   * city inside an action) 'tick' follows 'state'.
   */
  function settle(week) {
    const state = store.state;
    let items = [];
    if (state) {
      try {
        items = drainOutbox(state) ?? [];
      } catch (err) {
        console.error('[game] The outbox could not be read', err);
      }
    }
    notify();
    for (const item of items) bus.emit(`out:${item.kind}`, item);
    if (state && week != null && state.week !== week) bus.emit('tick', state);
  }

  function notify() {
    for (const fn of [...listeners]) {
      try {
        fn(store.state);
      } catch (err) {
        console.error('[game] A state listener failed', err);
      }
    }
    bus.emit('state', store.state);
  }

  return store;
}
