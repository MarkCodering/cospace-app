// The two entry points that change the state: tick(state) advances one week,
// act(state, action) applies one player action. Both run the owning systems
// from the registry, then hand the happenings to every system.

import { TOTAL_WEEKS, WEEKS_PER_MONTH, WEEKS_PER_QUARTER, WEEKS_PER_YEAR, SAVE_EVERY_WEEKS, CAPS, STAGES } from './constants.js';
import { SYSTEMS, system } from './registry.js';
import { emit, toast, log, fail, capEnd, capStart, peak, bump, happen } from './kit.js';
import { createCompany, restart } from './state.js';
import { sanitizePublic } from './public.js';
import { computeRichList } from './selectors.js';
import * as duel from './duel.js';
import * as debug from './debug.js';

export { SYSTEMS, system };

/**
 * `strict: false` (the browser): a system that throws during a tick is caught, reported once
 * and the week goes on. `strict: true` (tests): the fault is thrown so it surfaces.
 */
export const config = { strict: false };

/** How many rounds of happenings one action or tick may cause before the engine stops passing them on. */
const HAPPENING_ROUNDS = 6;

// ------------------------------------------------------------------ tables ---

/** Actions the engine handles itself; everything else belongs to a system (or to debug.js). */
const CORE_ACTIONS = {
  'create/company': (state, action) => createCompany(state, action),
  'event/choose': chooseAction,
  'duel/move': duelMoveAction,
  'duel/abandon': duelAbandonAction,
  'city/peers': peersAction,
  'game/newGamePlus': (state) => restartAction(state, 'ngPlus'),
  'game/foundAgain': (state) => restartAction(state, 'again'),
  'game/epilogue': epilogueAction,
};

/** Allowed whatever the mode and even during a duel: messages from outside must never be lost. */
const ALWAYS = new Set(['city/peers', 'p2p/receive']);
/** Allowed after the game ended. */
const WHEN_ENDED = new Set(['game/newGamePlus', 'game/foundAgain', 'game/epilogue', 'event/choose', 'travel/arrive']);

let tables = null;

/** Action, choice and duel handlers of every system, built once on first use. */
function lookup() {
  if (tables) return tables;
  const actions = new Map();
  const choices = new Map();
  const duels = new Map();
  const add = (map, key, fn, owner, what) => {
    if (typeof fn !== 'function') throw new Error(`${owner}: the ${what} "${key}" is not a function`);
    if (map.has(key)) throw new Error(`Two modules handle the ${what} "${key}": ${map.get(key).owner} and ${owner}`);
    map.set(key, { fn, owner });
  };
  for (const [type, fn] of Object.entries(CORE_ACTIONS)) add(actions, type, fn, 'engine', 'action');
  for (const mod of [...SYSTEMS, debug]) {
    for (const [type, fn] of Object.entries(mod.actions ?? {})) add(actions, type, fn, mod.id, 'action');
    for (const [key, fn] of Object.entries(mod.choiceHandlers ?? {})) add(choices, key, fn, mod.id, 'choice handler');
    for (const [key, fn] of Object.entries(mod.duelHandlers ?? {})) add(duels, key, fn, mod.id, 'duel handler');
  }
  tables = { actions, choices, duels };
  return tables;
}

/** Every action type the engine accepts (for tools and tests). */
export function actionTypes() {
  return [...lookup().actions.keys()];
}

// -------------------------------------------------------------------- tick ---

/**
 * Advance the game by one week.
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').Env} [env] facts from outside the sim, e.g. `{ night: true }`
 * @returns {{ ok: boolean, week?: number, ended?: boolean, error?: string }}
 */
export function tick(state, env = {}) {
  if (!state || state.mode !== 'play') return fail('The clock only runs while a company is in play.');
  if (state.duel) return fail('The clock waits while a duel is in progress.');
  const week = state.week;
  /** @type {import('./types.js').TickInfo} */
  const t = {
    week,
    monthEnd: (week + 1) % WEEKS_PER_MONTH === 0,
    quarterEnd: (week + 1) % WEEKS_PER_QUARTER === 0,
    yearEnd: (week + 1) % WEEKS_PER_YEAR === 0,
    env: env ?? {},
  };
  for (const sys of SYSTEMS) {
    if (!sys.tick) continue;
    guard(state, sys.id, 'tick', () => sys.tick(state, t));
    if (state.mode !== 'play') break; // an ending: the remaining systems have nothing left to run
  }
  flushHappenings(state);

  if (state.mode === 'play') {
    state.week += 1;
    bump(state, 'weeksAlive');
    if (state.week >= TOTAL_WEEKS) {
      // Ten years are up: whoever leads the race takes it.
      guard(state, 'story', 'timeUp', () => finish(state, 'second', { reason: 'timeUp' }));
      flushHappenings(state);
    }
  }
  guard(state, 'engine', 'bookkeeping', () => bookkeeping(state, t));
  return { ok: true, week: state.week, ended: state.mode === 'ended' };
}

/** After the systems ran: expire unanswered modals, rebuild the Rich List, cap the lists. */
function bookkeeping(state, t) {
  if (state.mode === 'play') settlePending(state, t.env);
  state.richList = computeRichList(state);
  capStart(state.news, CAPS.news);
  capEnd(state.log, CAPS.log);
  if (state.company) {
    const history = state.company.market?.history;
    if (history) capEnd(history, CAPS.history);
    const you = state.richList.find((row) => row.kind === 'you');
    if (you) peak(state, 'peakNetWorth', you.netWorth);
  }
  if (state.mode === 'play' && state.week % SAVE_EVERY_WEEKS === 0) emit(state, { kind: 'save' });
}

/** Run one piece of a system; in non-strict mode a fault is contained and reported once. */
function guard(state, owner, phase, fn) {
  try {
    return fn();
  } catch (err) {
    if (config.strict) throw err;
    const fault = `${owner}.${phase}`;
    const seen = state.log.some((entry) => entry.fault === fault);
    log(state, { fault, msg: String(err?.message ?? err).slice(0, 160) });
    if (!seen) toast(state, `[dev] ${fault} failed: ${String(err?.message ?? err).slice(0, 120)}`, 'bad');
    return undefined;
  }
}

/** Hand the happenings to every system, round after round, until nobody has anything to add. */
function flushHappenings(state) {
  for (let round = 0; round < HAPPENING_ROUNDS && state.happenings.length; round++) {
    const list = state.happenings;
    state.happenings = [];
    for (const sys of SYSTEMS) {
      if (sys.onHappenings) guard(state, sys.id, 'onHappenings', () => sys.onHappenings(state, list));
    }
  }
  state.happenings = [];
}

/** End the game through the story system (it owns the endings' text). */
function finish(state, endingId, extra) {
  const story = system('story');
  if (story?.endGame) return story.endGame(state, endingId, extra);
  // No story system registered (only in a bare engine): still end cleanly.
  state.ending = { id: endingId, week: state.week, title: endingId, text: '', stats: {} };
  state.mode = 'ended';
  return state.ending;
}

// --------------------------------------------------------------------- act ---

/**
 * Apply one player action. Actions are flat objects: `{ type: 'market/setPrice', price: 12 }`.
 * An unknown or invalid action returns `{ ok: false, error }` and leaves the state untouched.
 *
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').Action} action
 * @param {import('./types.js').Env} [env]
 * @returns {import('./types.js').ActionResult}
 */
export function act(state, action, env = {}) {
  if (!state || typeof state !== 'object') return fail('There is no game to act on.');
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') return fail('That is not an action.');
  const type = action.type;
  const entry = lookup().actions.get(type);
  if (!entry) return fail(`Nobody knows how to do "${type}".`);
  const isDebug = type.startsWith('debug/');
  if (!isDebug && !ALWAYS.has(type)) {
    if (state.mode === 'create' && type !== 'create/company') return fail('Create your company first.');
    if (state.mode === 'ended' && !WHEN_ENDED.has(type)) return fail('This career is over. Start a new one to keep building.');
    if (state.mode === 'play' && type === 'create/company') return fail('You already have a company.');
    if (state.duel && !type.startsWith('duel/')) return fail('Finish the conversation you are in first.');
  }
  const result = entry.fn(state, action, env ?? {}) ?? { ok: true };
  if (result.ok === false) return { ok: false, error: result.error ?? 'That did not work.' };
  if (!ALWAYS.has(type)) log(state, { a: type });
  flushHappenings(state);
  return result.ok === true ? result : { ok: true, ...result };
}

/** Return the queued interface messages and empty the queue. */
export function drainOutbox(state) {
  const out = state.outbox ?? [];
  state.outbox = [];
  return out;
}

// ------------------------------------------------------------ core actions ---

/** `event/choose { id, choice }`: answer a pending modal. */
function chooseAction(state, action, env) {
  const modal = state.events.pending.find((m) => m.id === action.id);
  if (!modal) return fail('That decision is no longer waiting for you.');
  const choice = modal.choices.find((c) => c.id === action.choice);
  if (!choice) return fail('That is not one of the options.');
  if (choice.disabled) return fail(choice.reason ?? 'That option is not available.');
  return resolveChoice(state, modal, choice.id, env);
}

/** Run the modal's handler and take the modal off the pending list (unless the handler refuses). */
function resolveChoice(state, modal, choiceId, env) {
  const handler = lookup().choices.get(modal.handler);
  const result = (handler ? handler.fn(state, modal, choiceId, env) : null) ?? { ok: true };
  if (result.ok === false) return result;
  const at = state.events.pending.findIndex((m) => m.id === modal.id);
  if (at >= 0) state.events.pending.splice(at, 1);
  return result;
}

/** Answer a modal nobody answered with its fallback choice (the last one unless `modal.fallback` says otherwise). */
function autoAnswer(state, modal, env) {
  const choiceId = modal.choices.some((c) => c.id === modal.fallback) ? modal.fallback : modal.choices.at(-1).id;
  const result = guard(state, modal.handler ?? 'modal', 'autoAnswer', () => resolveChoice(state, modal, choiceId, env));
  // A handler that refuses (or faults) must not leave the modal stuck forever.
  if (!result || result.ok === false) {
    const at = state.events.pending.findIndex((m) => m.id === modal.id);
    if (at >= 0) state.events.pending.splice(at, 1);
  }
}

/** Expired modals are answered with their fallback; so are the oldest ones beyond the cap. */
function settlePending(state, env) {
  for (const modal of [...state.events.pending]) {
    if (modal.expiresWeek != null && state.week >= modal.expiresWeek) autoAnswer(state, modal, env);
  }
  while (state.events.pending.length > CAPS.pending) {
    const oldest = state.events.pending.find((m) => !m.sticky);
    if (!oldest) break;
    autoAnswer(state, oldest, env);
  }
  flushHappenings(state);
}

/** `duel/move { move }`: play one of the offered moves. */
function duelMoveAction(state, action, env) {
  const result = duel.playMove(state, action);
  if (result.ok === false) return result;
  if (result.ended) return { ok: true, ...endDuel(state, env) };
  return result;
}

/** `duel/abandon`: walk out; the duel ends as a fail. */
function duelAbandonAction(state, action, env) {
  const result = duel.abandon(state);
  if (result.ok === false) return result;
  return { ok: true, ...endDuel(state, env) };
}

/** A duel reached its end: tell the system that started it, then clear it. */
function endDuel(state, env) {
  const current = state.duel;
  const result = duel.resultOf(current);
  const handler = lookup().duels.get(current.handler ?? current.kind);
  state.duel = null;
  bump(state, 'duels');
  const outcome = (handler ? handler.fn(state, current, result, env) : null) ?? {};
  emit(state, { kind: 'duel', phase: 'end', result: { ...result, kind: current.kind, title: current.title, opponent: current.opponent.name, text: outcome.text ?? '' } });
  return { ended: true, grade: result.grade, result };
}

/** `city/peers { peers }`: who else is in this city (multiplayer). Sanitised, transient. */
function peersAction(state, action) {
  if (!Array.isArray(action.peers)) return fail('The list of founders in this city is not a list.');
  const peers = [];
  for (const raw of action.peers.slice(0, CAPS.peers)) {
    const snapshot = sanitizePublic(raw);
    if (snapshot && !snapshot.sandbox) peers.push({ ...snapshot, id: String(raw?.id ?? `peer${peers.length}`).slice(0, 40) });
  }
  // News may mention another founder's milestone: a peer who moved up a stage since the last list.
  const before = new Map((state.city?.peers ?? []).map((p) => [p.id, p.stage]));
  for (const peer of peers) {
    if (before.has(peer.id) && peer.stage > before.get(peer.id)) {
      happen(state, 'peer.milestone', { peer: peer.id, peerFounder: peer.founder, peerCompany: peer.company, stage: peer.stage, stageName: STAGES[peer.stage - 1].name });
    }
  }
  state.city = { peers };
  return { ok: true, count: peers.length };
}

function restartAction(state, kind) {
  if (state.mode !== 'ended') return fail('Your company is still running.');
  if (kind === 'again' && !['bankrupt', 'ousted', 'walkaway'].includes(state.ending?.id)) {
    return fail('Founding again is for founders whose last company is gone. Try New Game+.');
  }
  return restart(state, kind);
}

/** `game/epilogue`: keep roaming the city after the ending (the clock stays stopped). */
function epilogueAction(state) {
  if (state.mode !== 'ended') return fail('The story is not over yet.');
  const story = system('story');
  if (story?.startEpilogue) return story.startEpilogue(state) ?? { ok: true };
  return { ok: true };
}
