// The game layer: the company simulation (shared/game), its interface and the
// city around the house. main.js calls initGame once and then only the hooks
// documented on the returned object; every feature is a module that plugs into
// that object through `install(game)`.

import * as sim from '../../shared/game/index.js';
import { createBus } from './bus.js';
import { createStore } from './store.js';
import { createClock } from './clock.js';
import { createSave, summarise } from './save.js';

import * as shell from './ui/shell.js';
import * as audio from './audio.js';
import * as cityWorld from './world/city.js';
import * as houseWorld from './world/house.js';
import * as travel from './travel.js';
import * as sync from './sync.js';

// Installed in this order: the interface first, so the others can use game.ui.
const MODULES = [
  ['interface', shell],
  ['sound', audio],
  ['city', cityWorld],
  ['house', houseWorld],
  ['travel', travel],
  ['multiplayer', sync],
];

/** A stable number from a city code, so everyone in one city shares its economy. */
function seedFromCode(code) {
  let h = 2166136261;
  for (const ch of String(code ?? '')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function randomSeed() {
  const box = new Uint32Array(1);
  crypto.getRandomValues(box);
  return box[0];
}

/**
 * @param {{ stage: object, controls: object, house: object, monitor: object, sky: object,
 *   net: object, ui: object, tv: object, getRoom: () => object | null }} ctx
 */
export function initGame(ctx) {
  const params = new URLSearchParams(location.search);
  const dev = params.has('dev');
  const bus = createBus();
  const frames = [];
  let mode = null; // the stage mode last announced on the bus
  let phase = null; // the sim mode last seen: 'create' | 'play' | 'ended'

  const game = {
    ctx,
    sim,
    dev,
    bus,
    /** `{ bay, map, drive }` once the 3D city has loaded; null until then (or for good, if it fails). */
    city: null,
    /** The city (room) the player is in: `{ id, code, roomName, name, color, peers, now }`. */
    info: null,
    /** Other founders in this city: peer id → public company snapshot (multiplayer module). */
    peers: new Map(),
    /** In-house hotspots (house module): `prompt(me)` → text or null, `interact(me)` → boolean. */
    hotspots: { prompt: null, interact: null },

    /**
     * The interface. The shell module replaces these with the real thing; the fallbacks keep the
     * other modules working (and testable) without it.
     */
    ui: {
      busy: false,
      toast: (text) => ctx.ui.toast(text),
      modal: async (spec) => spec?.choices?.[0]?.id ?? null,
      confirm: async () => true,
      openPhone() {},
      closePhone() {},
      registerApp() {},
      openVenue() {},
      closeVenue() {},
      openDuel() {},
      celebrate() {},
    },

    /** True while it is night in the city (the sky is cosmetic; the sim only asks for this). */
    get night() {
      return (ctx.sky.look?.town ?? 0) > 0.5;
    },
    /** What the sim is told about the world outside it with every action and tick. */
    env() {
      return { night: game.night };
    },
    /** Where the founder is: 'home' or a venue id. */
    get where() {
      return game.store.state?.location?.at ?? 'home';
    },

    /** Run `fn(dt)` every rendered frame. Returns a function that stops it. */
    onFrame(fn) {
      frames.push(fn);
      return () => frames.splice(frames.indexOf(fn), 1);
    },

    // ------------------------------------------------------- career ---

    /** Continue the saved career. Returns false when there is none to continue. */
    resume() {
      const state = game.save.read();
      if (!state) return false;
      game.store.load(state);
      return true;
    },

    /**
     * Start a new career. The state begins in `mode: 'create'`; the creation wizard finishes it
     * with the `create/company` action, and the 'career' event follows.
     */
    found(options = {}) {
      const seed = Number(params.get('seed')) || randomSeed();
      return game.store.start({
        seed,
        citySeed: seedFromCode(game.info?.code),
        founder: { name: game.info?.name, color: game.info?.color },
        ...options,
      });
    },

    // ------------------------------------------- hooks for main.js ---

    /** The 3D city finished loading: `{ bay, map, drive }`. */
    attachCity(city) {
      game.city = city;
      bus.emit('city', city);
    },

    /** The server let the player into a city (a room), or back into it after a dropped connection. */
    enterCity(info) {
      game.info = info;
      if (info.rejoin) return bus.emit('rejoin', info);
      // The shell answers 'enter' with game.resume() or game.found(); `saved` tells it which to offer.
      bus.emit('enter', { ...info, saved: game.save.summary() });
    },

    /** Every rendered frame. */
    frame(dt) {
      if (ctx.stage.mode !== mode) {
        mode = ctx.stage.mode;
        bus.emit('mode', mode);
      }
      game.clock.update(dt);
      for (const fn of frames) {
        try {
          fn(dt);
        } catch (err) {
          console.error('[game] A frame task failed and was removed', err);
          frames.splice(frames.indexOf(fn), 1);
          break;
        }
      }
    },

    /** Text for the "press E" prompt while walking in the house, or null. */
    prompt(me) {
      if (game.ui.busy || game.store.state?.mode !== 'play') return null;
      return game.hotspots.prompt?.(me) ?? null;
    },

    /** E was pressed in the house: true when a game hotspot used it. */
    interact(me) {
      if (game.ui.busy || game.store.state?.mode !== 'play') return false;
      return Boolean(game.hotspots.interact?.(me));
    },
  };

  game.store = createStore(bus, { env: game.env, dev });
  game.clock = createClock(game.store, bus, sim.WEEK_SECONDS);
  game.save = createSave(game.store);

  // Announce the moments a career starts (or restarts) and ends, whatever caused them.
  game.store.subscribe((state) => {
    const next = state?.mode ?? null;
    if (next === phase) return;
    const before = phase;
    phase = next;
    if (next === 'play') {
      game.save.write();
      bus.emit('career', state);
    } else if (next === 'ended' && before === 'play') {
      game.save.write();
      bus.emit('ended', state);
    }
  });

  // Autosave when the sim says it is a calm moment, and whenever the page may be going away.
  bus.on('out:save', () => game.save.write());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.save.write();
  });
  window.addEventListener('pagehide', () => game.save.write());

  if (dev) installDevTools(game);

  for (const [name, module] of MODULES) {
    try {
      module.install?.(game);
    } catch (err) {
      console.error(`[game] The ${name} module failed to start`, err);
    }
  }
  return game;
}

/** `?dev` in the address adds shortcuts for testing: `rou.dev.act(...)`, `rou.dev.skip(weeks)`. */
function installDevTools(game) {
  game.devtools = {
    /** Run a `debug/*` (or any) action. */
    act: (type, payload = {}) => game.store.dispatch({ type, ...payload }),
    /** Advance `weeks` weeks at once. Stops early if something needs an answer, unless `force`. */
    skip(weeks = 1, { force = false } = {}) {
      let done = 0;
      for (; done < weeks; done++) {
        const state = game.store.state;
        if (!state || state.mode !== 'play') break;
        if (!force && (state.duel || state.events?.pending?.length)) break;
        game.store.tick();
      }
      return done;
    },
    /** Let the scripted player from the balance tests run the company for `weeks` weeks. */
    async autoplay(weeks = 12, policy = 'competent') {
      const bot = await import('../../shared/game/bot.js');
      return bot.play(game.store.state, { weeks, policy, env: game.env(), dispatch: game.store.dispatch, tick: game.store.tick });
    },
    summary: () => summarise(game.store.state),
  };
}
