// Creating, saving and loading the simulation state. The state is one plain
// JSON object (see types.js); a save is exactly its JSON text.

import { SAVE_VERSION, MODES, INDUSTRIES, CREATE, START, DEFAULTS, STAGES } from './constants.js';
import { makeRng, hash } from './rng.js';
import { happen, emit, round, cleanText, own } from './kit.js';
import { SYSTEMS, hooks } from './registry.js';

export { SAVE_VERSION };

const HEX = /^#[0-9a-f]{6}$/i;

/** A uint32 seed from whatever the caller passed (number, numeric string, text, nothing). */
function toSeed(value, fallback) {
  if (value == null || value === '') return fallback >>> 0;
  const n = Number(value);
  return Number.isFinite(n) ? Math.abs(Math.trunc(n)) >>> 0 : hash(value);
}

/**
 * A new career. The state starts in `mode: 'create'` (no company yet); the `create/company`
 * action finishes it and moves it to `mode: 'play'`.
 *
 * @param {import('./types.js').GameOptions} [options]
 * @returns {import('./types.js').GameState}
 */
export function createGame(options = {}) {
  const seed = toSeed(options.seed, 1);
  const citySeed = toSeed(options.citySeed, seed);
  const ngPlus = Math.max(0, Math.min(99, Math.trunc(Number(options.ngPlus) || 0)));
  const founder = {
    name: cleanText(options.founder?.name, 40) ?? DEFAULTS.founder.name,
    color: typeof options.founder?.color === 'string' && HEX.test(options.founder.color) ? options.founder.color.toLowerCase() : DEFAULTS.founder.color,
  };
  /** @type {import('./types.js').GameState} */
  const state = {
    v: SAVE_VERSION,
    seed,
    citySeed,
    rng: makeRng(seed),
    week: 0,
    mode: 'create',
    ngPlus,
    difficulty: round(1 + 0.25 * ngPlus, 2),
    sandbox: options.sandbox === true,
    /** The stage a company founded now starts at (1, or more for a founder who has done this before: G.14). */
    headStart: 1,
    founder: { ...founder }, // the founder system fills in the rest
    company: null,
    economy: null,
    rivals: [],
    conflicts: [],
    investors: {},
    offers: [],
    events: { pending: [], located: [], seen: {}, cooldowns: {}, lastBlocking: -99 },
    story: null,
    richList: [],
    news: [],
    location: { at: 'home', visited: { home: true }, debt: 0, last: {} },
    duel: null,
    ending: null,
    seq: 0,
    peers: [],
    happenings: [],
    outbox: [],
    log: [],
  };
  const initOptions = { ...options, seed, citySeed, ngPlus, founder, carry: options.carry ?? null };
  for (const sys of SYSTEMS) sys.init?.(state, initOptions);
  return state;
}

/**
 * The `create/company` action: checks the creation form and founds the company.
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').CreateCompanyPayload} payload
 */
export function createCompany(state, payload = {}) {
  if (state.mode !== 'create') return { ok: false, error: 'You already have a company.' };
  if (!INDUSTRIES.includes(payload.industry)) return { ok: false, error: 'Pick an industry for your company.' };
  const name = cleanText(payload.name, CREATE.nameMax + 1);
  if (!name || [...name].length > CREATE.nameMax) return { ok: false, error: `Give your company a name (up to ${CREATE.nameMax} characters).` };
  const tagline = payload.tagline == null ? '' : cleanText(payload.tagline, CREATE.taglineMax + 1) ?? '';
  if (payload.tagline != null && (typeof payload.tagline !== 'string' || [...tagline].length > CREATE.taglineMax)) {
    return { ok: false, error: `Keep the tagline under ${CREATE.taglineMax} characters.` };
  }
  if (payload.color != null && !(typeof payload.color === 'string' && HEX.test(payload.color))) return { ok: false, error: 'That is not a colour.' };
  let glyph = [...name][0].toUpperCase();
  let shape = CREATE.logoShapes[0];
  if (payload.logo != null) {
    glyph = cleanText(payload.logo?.glyph, 5);
    shape = payload.logo?.shape;
    if (!glyph || [...glyph].length > 4 || !CREATE.logoShapes.includes(shape)) return { ok: false, error: 'That logo will not print.' };
    glyph = glyph.toUpperCase();
  }
  if (payload.stats != null) {
    const error = checkStatSpread(payload.stats);
    if (error) return { ok: false, error };
  }
  if (payload.founderName != null) {
    const founderName = cleanText(payload.founderName, 40);
    if (!founderName) return { ok: false, error: 'Give your founder a name.' };
    state.founder.name = founderName;
  }
  for (const sys of SYSTEMS) {
    const refusal = sys.checkCreate?.(state, payload);
    if (refusal) return { ok: false, error: refusal };
  }
  if (payload.sandbox === true) state.sandbox = true;

  state.company = {
    name,
    industry: payload.industry,
    tagline,
    color: (payload.color ?? state.founder.color).toLowerCase(),
    logo: { glyph, shape },
    foundedWeek: state.week,
    stage: 1,
    round: 'none',
    hq: 'home',
    hqs: ['home'],
    cash: START.companyCash,
    /** Lifetime counters and marks shared by all systems (kit.bump, kit.peak, kit.note). */
    stats: { weeksAlive: 0, peakValuation: 0, peakMrr: 0, peakCustomers: 0, peakTeam: 0, peakNetWorth: 0, layoffs: 0, crashes: 0, dealsWon: 0, duels: 0, stageWeeks: [state.week], gateReached: {}, netWorthAt: [], lastTick: {} },
  };
  for (const sys of SYSTEMS) sys.onCompanyCreated?.(state, payload);
  state.mode = 'play';
  // A founder who has done this before does not start in the garage again (G.14).
  const headStart = Math.max(1, Math.min(STAGES.length, Math.trunc(Number(state.headStart) || 1)));
  if (headStart > 1) setupAt(state, headStart, { headStart: true });
  state.headStart = 1;
  happen(state, 'company.created', { name, industry: payload.industry, headStart });
  emit(state, { kind: 'world', change: 'company' });
  emit(state, { kind: 'save' });
  return { ok: true };
}

/**
 * Make the company look like one at the start of `stage`: every system's `setup(state, stage,
 * options)` in registry order, once per stage on the way up. Used by a head start (G.14) and by
 * the debug actions. `options`: `{ headStart?: true, debug?: true }`.
 */
export function setupAt(state, stage, options = {}) {
  const from = state.company.stage;
  for (let s = Math.min(from + 1, stage); s <= stage; s++) {
    for (const { fn } of hooks('setup')) fn(state, s, options);
  }
  return state.company.stage;
}

/** The reason a stat spread from the creation form is not acceptable, or null. */
export function checkStatSpread(stats) {
  if (typeof stats !== 'object') return 'Hand out your stat points first.';
  let total = 0;
  for (const key of ['vision', 'hustle', 'charisma', 'tech', 'grit']) {
    const n = stats[key];
    if (!Number.isInteger(n) || n < CREATE.statMin || n > CREATE.statMax) {
      return `Each stat starts between ${CREATE.statMin} and ${CREATE.statMax}.`;
    }
    total += n;
  }
  if (total > CREATE.statPoints) return `You have ${CREATE.statPoints} stat points to hand out.`;
  return null;
}

/**
 * Start over inside the same state object (the client keeps its reference): New Game+ after an
 * ending, or founding again after a failure or an exit. Each system's `carry(state, kind)`
 * says what survives; everything else is created fresh. The state returns to `mode: 'create'`.
 * @param {import('./types.js').GameState} state
 * @param {'ngPlus' | 'again'} kind
 */
export function restart(state, kind) {
  const carry = { kind };
  for (const sys of SYSTEMS) Object.assign(carry, sys.carry?.(state, kind) ?? {});
  const fresh = createGame({
    seed: hash(`${state.seed}/${state.ngPlus}/${state.week}/${kind}`),
    citySeed: state.citySeed,
    founder: { name: state.founder.name, color: state.founder.color },
    ngPlus: state.ngPlus + (kind === 'ngPlus' ? 1 : 0),
    sandbox: state.sandbox,
    carry,
  });
  if (kind === 'again') {
    // The same city, the same decade: the clock, the economy, the rivals and what investors
    // think of this founder go on (each system's init reads what it keeps from `carry`).
    fresh.week = state.week;
    fresh.headStart = own(carry, 'headStart') ?? 1;
  }
  fresh.peers = state.peers ?? [];
  fresh.outbox = state.outbox ?? [];
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  happen(state, 'game.restarted', { kind });
  emit(state, { kind: 'world', change: 'company' });
  return { ok: true, kind };
}

// ------------------------------------------------------------ save / load ---

/**
 * The state as save text. The transient parts (`outbox`, `happenings`, `peers`) are written as
 * empty lists; nothing else is left out, and the state itself is not touched.
 */
export function serialize(state) {
  return JSON.stringify({ ...state, outbox: [], happenings: [], peers: [] });
}

/** One step per old version: `MIGRATIONS[n]` turns a version-n state into version n + 1. */
const MIGRATIONS = {};

const NOT_A_SAVE = 'That is not a Rise of Unicorns save.';

/**
 * A live state from save text (or from an already parsed save). Checks the version, runs the
 * migrations and every system's `migrate(state)`, and drops what must not survive a load.
 * @param {string | object} text
 * @returns {import('./types.js').GameState}
 * @throws {Error} with a message a player can read when the text is not a usable save
 */
export function deserialize(text) {
  let state = text;
  if (typeof text === 'string') {
    try {
      state = JSON.parse(text);
    } catch {
      throw new Error(`${NOT_A_SAVE} The text is damaged or incomplete.`);
    }
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error(NOT_A_SAVE);
  if (!Number.isInteger(state.v) || state.v < 1) throw new Error(`${NOT_A_SAVE} It has no version number.`);
  if (state.v > SAVE_VERSION) throw new Error('This save comes from a newer version of the game. Reload the page to update, then try again.');
  const looksRight =
    MODES.includes(state.mode) &&
    Number.isInteger(state.week) &&
    state.week >= 0 &&
    state.rng &&
    Number.isInteger(state.rng.s) &&
    state.founder &&
    typeof state.founder === 'object' &&
    state.events &&
    Array.isArray(state.events.pending) &&
    (state.mode === 'create' || (state.company && typeof state.company === 'object'));
  if (!looksRight) throw new Error(`${NOT_A_SAVE} Parts of the career are missing.`);

  while (state.v < SAVE_VERSION) {
    const step = MIGRATIONS[state.v];
    if (!step) throw new Error('This save is too old for this version of the game.');
    state = step(state) ?? state;
    state.v += 1;
  }
  // Transient parts: never trusted from a file, rebuilt as the game runs.
  state.outbox = [];
  state.happenings = [];
  state.peers = [];
  state.log = Array.isArray(state.log) ? state.log : [];
  state.seq = Number.isInteger(state.seq) ? state.seq : 0;
  state.headStart = Number.isInteger(state.headStart) ? state.headStart : 1;
  for (const sys of SYSTEMS) sys.migrate?.(state);
  return state;
}
