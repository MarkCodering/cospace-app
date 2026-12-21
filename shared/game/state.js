// Creating, saving and loading the simulation state. The state is one plain
// JSON object (see types.js); a save is exactly its JSON text.

import { SAVE_VERSION, MODES, INDUSTRIES, CREATE, START } from './constants.js';
import { makeRng, hash } from './rng.js';
import { happen, emit, isText, round } from './kit.js';
import { SYSTEMS } from './registry.js';

export { SAVE_VERSION };

const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT_FOUNDER = { name: 'Alex Rivera', color: '#f2a65a' };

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
    name: isText(options.founder?.name, 40) ? options.founder.name.trim() : DEFAULT_FOUNDER.name,
    color: HEX.test(options.founder?.color ?? '') ? options.founder.color.toLowerCase() : DEFAULT_FOUNDER.color,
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
    sandbox: Boolean(options.sandbox),
    founder: { ...founder }, // the founder system fills in the rest
    company: null,
    economy: null,
    rivals: [],
    conflicts: [],
    investors: {},
    offers: [],
    events: { pending: [], located: [], seen: {}, cooldowns: {} },
    story: null,
    richList: [],
    news: [],
    location: { at: 'home', visited: { home: true } },
    duel: null,
    ending: null,
    city: { peers: [] },
    ids: 0,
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
  if (!isText(payload.name, CREATE.nameMax)) return { ok: false, error: `Give your company a name (up to ${CREATE.nameMax} characters).` };
  if (payload.tagline != null && (typeof payload.tagline !== 'string' || payload.tagline.length > CREATE.taglineMax)) {
    return { ok: false, error: `Keep the tagline under ${CREATE.taglineMax} characters.` };
  }
  if (payload.color != null && !HEX.test(payload.color)) return { ok: false, error: 'That is not a colour.' };
  if (payload.logo != null) {
    const { glyph, shape } = payload.logo;
    if (!isText(glyph, 4) || !CREATE.logoShapes.includes(shape)) return { ok: false, error: 'That logo will not print.' };
  }
  if (payload.stats != null) {
    const error = checkStatSpread(payload.stats);
    if (error) return { ok: false, error };
  }
  for (const sys of SYSTEMS) {
    const refusal = sys.checkCreate?.(state, payload);
    if (refusal) return { ok: false, error: refusal };
  }

  const name = payload.name.trim();
  state.company = {
    name,
    industry: payload.industry,
    tagline: (payload.tagline ?? '').trim(),
    color: (payload.color ?? state.founder.color).toLowerCase(),
    logo: { glyph: (payload.logo?.glyph ?? name[0]).trim().toUpperCase(), shape: payload.logo?.shape ?? CREATE.logoShapes[0] },
    foundedWeek: state.week,
    stage: 1,
    round: 'none',
    hq: 'home',
    hqs: ['home'],
    cash: START.companyCash,
    stats: { weeksAlive: 0, peakValuation: 0, peakMrr: 0, peakCustomers: 0, peakTeam: 0, layoffs: 0, crashes: 0, dealsWon: 0, duels: 0 },
  };
  for (const sys of SYSTEMS) sys.onCompanyCreated?.(state, payload);
  state.mode = 'play';
  happen(state, 'company.created', { name, industry: payload.industry });
  emit(state, { kind: 'world', change: 'company' });
  emit(state, { kind: 'save' });
  return { ok: true };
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
  fresh.city.peers = state.city?.peers ?? [];
  fresh.outbox = state.outbox ?? [];
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  emit(state, { kind: 'world', change: 'company' });
  return { ok: true };
}

// ------------------------------------------------------------ save / load ---

/** The state as save text. */
export function serialize(state) {
  return JSON.stringify(state);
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
  state.city = { peers: [] };
  state.log = Array.isArray(state.log) ? state.log : [];
  state.ids = Number.isInteger(state.ids) ? state.ids : 0;
  for (const sys of SYSTEMS) sys.migrate?.(state);
  return state;
}
