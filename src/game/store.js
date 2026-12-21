// Holds the simulation state and is the only place the client changes it:
// every action and every weekly tick goes through here, and everything that
// happened as a result (the sim's outbox) leaves through the bus.

import { createGame, tick, act, drainOutbox, serialize, deserialize } from '../../shared/game/index.js';

/**
 * @param {ReturnType<import('./bus.js').createBus>} bus
 * @param {{ env?: () => object, dev?: boolean }} [options] `env` describes the world outside the sim
 *   (for example whether it is night in the city) and is handed to the sim with every call.
 */
export function createStore(bus, options = {}) {
  /** @type {Set<(state: object | null) => void>} */
  const listeners = new Set();
  const env = () => options.env?.() ?? {};

  const store = {
    /** The simulation state, or null before a career is loaded or started. */
    state: null,

    /** Start a new career: the state begins in `mode: 'create'` until the company is created. */
    start(gameOptions) {
      store.state = createGame(gameOptions);
      settle();
      return store.state;
    },

    /** Continue from a saved state. */
    load(state) {
      store.state = state;
      settle();
      return state;
    },

    clear() {
      store.state = null;
      notify();
    },

    /**
     * Apply one player action. Never throws: a fault inside the sim rolls the state back and
     * comes back as `{ ok: false, error }` like any refused action.
     * @returns {{ ok: boolean, error?: string }}
     */
    dispatch(action) {
      if (!store.state) return { ok: false, error: 'There is no company to run yet.' };
      if (action?.type?.startsWith('debug/') && !options.dev) return { ok: false, error: 'Debug actions need ?dev in the address.' };
      const before = serialize(store.state);
      let result;
      try {
        result = act(store.state, action, env()) ?? { ok: true };
      } catch (err) {
        console.error(`[game] The action "${action?.type}" failed and was undone`, err);
        store.state = deserialize(before);
        result = { ok: false, error: 'That did not work. Nothing was changed.' };
      }
      settle();
      return result;
    },

    /** Advance one week. */
    tick() {
      if (!store.state) return;
      try {
        tick(store.state, env());
      } catch (err) {
        // The engine isolates its systems, so this is rare; the week still counts.
        console.error('[game] The weekly tick failed', err);
      }
      settle();
      bus.emit('tick', store.state);
    },

    /** Call `fn(state)` after every change. Returns a function that stops it. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  /** Hand out what the sim queued for the interface, then tell everyone the state moved. */
  function settle() {
    if (store.state) {
      for (const item of drainOutbox(store.state)) bus.emit(`out:${item.kind}`, item);
    }
    notify();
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
