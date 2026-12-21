// The game layer: the company simulation (shared/game), its interface and the
// city around the house. main.js calls initGame once and then only the hooks
// at the bottom of the returned object; every feature is a module that plugs
// into that object through `install(game)`.

import * as sim from '../../shared/game/index.js';
import { createBus } from './bus.js';
import { createStore } from './store.js';
import { createClock } from './clock.js';
import { createSave, summarise } from './save.js';
import { createKeys } from './keys.js';

// Loaded one after another in this order (the interface first, so the others can use game.ui).
// Each is fetched on its own: one that fails to load or start is reported and the rest carry on.
const MODULES = [
  ['interface', () => import('./ui/shell.js')],
  ['sound', () => import('./audio.js')],
  ['city', () => import('./world/city.js')],
  ['house', () => import('./world/house.js')],
  ['travel', () => import('./travel.js')],
  ['multiplayer', () => import('./sync.js')],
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
  return box[0] || 1;
}

/**
 * @param {{ stage: object, controls: object, house: object, monitor: object, sky: object,
 *   net: object, ui: object, tv: object, getRoom: () => object | null }} ctx
 */
export function initGame(ctx) {
  const params = new URLSearchParams(location.search);
  const dev = params.has('dev');
  const autostart = dev && params.has('autostart');
  const bus = createBus();
  const frames = new Set();
  let mode = null; // the stage mode last announced on the bus
  let phase = null; // the sim mode last seen: 'create' | 'play' | 'ended'
  let ready = false; // every module had its chance to install
  const waiting = []; // what main.js told us before that, replayed once they have

  /** Tell the modules something main.js reported; held back until they are all installed. */
  const announce = (type, data) => (ready ? bus.emit(type, data) : waiting.push([type, data]));

  const game = {
    ctx,
    sim,
    dev,
    bus,
    /** `{ bay, map, drive }` once the 3D city has loaded; null until then. */
    city: null,
    /** True when the 3D city could not be built: rides fall back to BayRail and "skip the ride". */
    cityFailed: false,
    /** The city (room) the player is in: `{ id, code, roomName, name, color, peers, now }`. */
    info: null,
    /**
     * Everyone else in this city: peer id → `{ name, color, biz }`, where `biz` is their public
     * company snapshot or null (the multiplayer module keeps this up to date).
     */
    peers: new Map(),
    /** In-house hotspots (house module): `prompt(me)` → text or null, `interact(me)` → boolean. */
    hotspots: { prompt: null, interact: null },
    /** Names of the modules that installed, and those that did not (with the error). */
    modules: { ok: [], failed: [] },

    /**
     * The interface. The shell module replaces these with the real thing; the fallbacks keep the
     * other modules working (and testable) without it.
     */
    ui: {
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

    /** True while a blocking screen (a venue, a duel, a modal, a full screen) is in front. */
    get busy() {
      return game.keys.blocked;
    },
    /** True while it is night in the city (the sky is cosmetic; the sim only asks for this). */
    get night() {
      return (ctx.sky.look?.town ?? 0) > 0.5;
    },
    /** Other founders who are in the house right now (not out in the city). */
    get guests() {
      let n = 0;
      for (const peer of game.peers.values()) if (!peer?.biz?.away) n++;
      return n;
    },
    /** What the sim is told about the world outside it with every action. */
    env() {
      return { night: game.night, guests: game.guests };
    },
    /** Where the founder is: 'home' or a venue id. */
    get where() {
      return game.store.state?.location?.at ?? 'home';
    },

    /** Run `fn(dt)` every rendered frame. Returns a function that stops it. */
    onFrame(fn) {
      frames.add(fn);
      return () => frames.delete(fn);
    },

    // ------------------------------------------------------- career ---

    /** Continue this founder's saved career. Returns false when there is none to continue. */
    resume() {
      const state = game.save.read();
      if (!state) return false;
      game.store.load(state);
      return true;
    },

    /**
     * Start a new career. The state begins in `mode: 'create'`; the creation screens finish it
     * with the `create/company` action, and the 'career' event follows.
     */
    found(options = {}) {
      const seed = Number(params.get('seed')) || randomSeed();
      return game.store.start({
        seed,
        citySeed: seedFromCode(game.info?.code),
        ...options,
        founder: { name: game.info?.name, color: game.info?.color, ...options.founder },
      });
    },

    // ------------------------------------------- hooks for main.js ---

    /** The 3D city finished loading: `{ bay, map, drive }`. */
    attachCity(city) {
      game.city = city;
      game.cityFailed = false;
      announce('city', city);
    },

    /** The 3D city could not be built (no WebGL memory, a failed download…). */
    noCity(err) {
      game.cityFailed = true;
      announce('nocity', err);
    },

    /** The server let the player into a city (a room), or back into it after a dropped connection. */
    enterCity(info) {
      game.info = info;
      if (info.rejoin) return announce('rejoin', info);
      announce('enter:core', info);
    },

    /** Every rendered frame. */
    frame(dt) {
      if (ctx.stage.mode !== mode) {
        mode = ctx.stage.mode;
        bus.emit('mode', mode);
      }
      game.clock.update();
      for (const fn of [...frames]) {
        try {
          fn(dt);
        } catch (err) {
          console.error('[game] A frame task failed and was removed', err);
          frames.delete(fn);
        }
      }
    },

    /** Text for the "press E" prompt while walking in the house, or null. */
    prompt(me) {
      if (game.busy || game.store.state?.mode !== 'play') return null;
      return game.hotspots.prompt?.(me) ?? null;
    },

    /** E was pressed in the house: true when a game hotspot used it. */
    interact(me) {
      if (game.busy || game.store.state?.mode !== 'play') return false;
      return Boolean(game.hotspots.interact?.(me));
    },
  };
  game.store = createStore(bus, { env: game.env, dev });
  game.clock = createClock(game.store, bus, sim.WEEK_SECONDS);
  game.save = createSave(game.store, bus, () => game.info?.name);
  game.keys = createKeys({
    root: () => document.getElementById('rou'),
    bindsOn: () => game.store.state?.mode === 'play' && document.body.classList.contains('in-room'),
    onBlocking(name, open) {
      if (open) {
        // Whatever the avatar was doing stops: no walking on under a screen.
        ctx.controls.held?.clear?.();
        ctx.controls.destination = null;
        game.clock.hold(`screen:${name}`);
      } else {
        game.clock.release(`screen:${name}`);
      }
    },
    onChange: (info) => bus.emit('layer', info),
  });

  // Announce the moments a career starts (or restarts) and ends, whatever caused them.
  game.store.subscribe((state) => {
    const next = state?.mode ?? null;
    if (next === phase) return;
    const before = phase;
    phase = next;
    if (next === 'play') {
      game.clock.reset(); // every career, new or loaded, waits for the player to start the clock
      game.save.write();
      bus.emit('career', state);
    } else if (next === 'ended' && before === 'play') {
      game.save.write();
      game.save.record(state);
      bus.emit('ended', state);
    }
  });

  // Entering a city: the interface answers 'enter' with game.resume() or game.found().
  bus.on('enter:core', (info) => {
    bus.emit('enter', { ...info, saved: game.save.summary(), auto: autostart });
    if (autostart) quickStart(game, params);
  });

  // Autosave when the sim says it is a calm moment, and whenever the page may be going away.
  bus.on('out:save', () => game.save.write());
  bus.on('save:taken', () => game.ui.toast('This founder is being played in another tab. This tab has stopped saving.', 'warn'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.save.write();
  });
  window.addEventListener('pagehide', () => game.save.write());

  if (dev) installDevTools(game);

  /** Resolves once every module was loaded and installed (or reported as failed). */
  game.ready = (async () => {
    for (const [name, load] of MODULES) {
      try {
        const module = await load();
        await module.install?.(game);
        game.modules.ok.push(name);
      } catch (err) {
        game.modules.failed.push({ name, error: String(err?.message ?? err) });
        console.error(`[game] The ${name} module failed to start`, err);
      }
    }
    ready = true;
    for (const [type, data] of waiting.splice(0)) bus.emit(type, data);
    return game;
  })();

  return game;
}

/** `?dev&autostart` skips the welcome and creation screens: continue this founder's save or start a ready-made company. */
function quickStart(game, params) {
  try {
    if (game.resume()) return;
    game.found();
    const stage = Math.max(1, Math.min(7, Number(params.get('stage')) || 1));
    const result = game.store.dispatch({ type: 'debug/start', stage });
    if (!result.ok) console.error('[game] Quick start failed:', result.error);
  } catch (err) {
    console.error('[game] Quick start failed', err);
  }
}

/** `?dev` in the address adds shortcuts for testing: `rou.devtools.act(...)`, `rou.devtools.skip(weeks)`. */
function installDevTools(game) {
  game.devtools = {
    /** Run a `debug/*` (or any) action: `act('debug/cash', { amount: 1e6 })`. */
    act: (type, payload = {}) => game.store.dispatch({ ...payload, type }),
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
      const state = game.store.state;
      if (!state) return null;
      const bot = await import('../../shared/game/bot.js');
      const result = bot.play(state, { weeks, policy, env: game.env() });
      game.store.load(state); // hand out what happened and repaint everything
      return result;
    },
    summary: () => summarise(game.store.state),
  };
}
