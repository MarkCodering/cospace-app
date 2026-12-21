// The two entry points that change the state: tick(state) advances one week,
// act(state, action, env) applies one player action. Both run the owning
// systems from the registry, then hand the happenings to every system.
//
// Promises kept here (F.1, F.2):
//  - the state object never changes identity;
//  - an action that is refused, or that throws, leaves the state exactly as it
//    was (the engine takes a snapshot and puts it back);
//  - a system that throws during a tick does not stop the week;
//  - `env` (facts from outside the sim: `{ night, guests }`) reaches only
//    `venue/do`, `venue/call` and `selectors.activitiesAt`; tick() never sees it.

import { TOTAL_WEEKS, WEEKS_PER_MONTH, WEEKS_PER_QUARTER, WEEKS_PER_YEAR, SAVE_EVERY_WEEKS, CAPS, STAGES, TRAVEL_MODES } from './constants.js';
import { SYSTEMS, system, table, happeningTypes, activities } from './registry.js';
import { config, emit, toast, log, fail, capEnd, capStart, peak, bump, happen, passWeeks, num } from './kit.js';
import { createCompany, restart } from './state.js';
import { sanitizePeers } from './public.js';
import { computeRichList, trip } from './selectors.js';
import { venue as venueDef } from './data/venues.js';
import * as duel from './duel.js';

export { SYSTEMS, system, config };

/** How many rounds of happenings one action or tick may cause before the engine stops passing them on. */
export const HAPPENING_ROUNDS = 8;
/** Weeks between two net-worth samples in `company.stats.netWorthAt`. */
const NET_WORTH_EVERY = 24;
/** The most weeks one action may let pass (a trip, a rest, a burnout). */
const MAX_OWED_WEEKS = 12;
/** Weeks between two blocking event modals (G.8). */
const EVENT_GAP = 3;
/** An inbox card without an expiry of its own is answered with its fallback after this many weeks. */
const INBOX_WEEKS = 4;

// ------------------------------------------------------------------ tables ---

/** Actions the engine handles itself; everything else belongs to a system (or to debug.js). */
const CORE_ACTIONS = {
  'create/company': (state, action) => {
    const result = createCompany(state, action);
    if (result?.ok !== false) state.richList = computeRichList(state);
    return result;
  },
  'event/choose': chooseAction,
  'duel/move': duelMoveAction,
  'duel/abandon': (state) => duel.abandon(state),
  'duel/delegate': (state) => duel.delegate(state),
  'travel/arrive': travelAction,
  'city/peers': peersAction,
  'game/newGamePlus': (state) => restartAction(state, 'ngPlus'),
  'game/foundAgain': (state) => restartAction(state, 'again'),
  'game/epilogue': epilogueAction,
};

/** Allowed whatever the mode and even during a duel: messages from outside must never be lost. */
const ALWAYS = new Set(['city/peers']);
/** Allowed after the game ended, next to every `game/…` action. */
const WHEN_ENDED = new Set(['event/choose', 'travel/arrive']);
/** The only actions that receive `env`. */
const WITH_ENV = new Set(['venue/do', 'venue/call']);
const NO_ENV = Object.freeze({});

/** The action table (and every other table: a duplicate anywhere is reported at the first action or tick). */
function actionTable() {
  const actions = table('actions', CORE_ACTIONS, 'engine');
  table('choiceHandlers');
  table('duelHandlers');
  activities();
  happeningTypes();
  return actions;
}

/** Every action type the engine accepts (for tools and tests). */
export function actionTypes() {
  return [...actionTable().keys()];
}

// -------------------------------------------------------------------- tick ---

/**
 * Advance the game by one week (plus any weeks a system asked to skip, e.g. a burnout). Does
 * nothing unless the game is in play; never throws unless `config.strict`.
 * @param {import('./types.js').GameState} state
 * @returns {{ ok: boolean, week?: number, ended?: boolean, error?: string }}
 */
export function tick(state) {
  if (!state || state.mode !== 'play' || !state.company) return fail('The clock only runs while a company is in play.');
  if (state.duel) return fail('The clock waits while a duel is in progress.');
  actionTable();
  week(state);
  runOwedWeeks(state);
  return { ok: true, week: state.week, ended: state.mode === 'ended' };
}

/** One week: every system's tick in registry order, the happenings, then the engine's bookkeeping. */
function week(state) {
  const w = state.week;
  /** @type {import('./types.js').TickInfo} */
  const t = {
    week: w,
    monthEnd: (w + 1) % WEEKS_PER_MONTH === 0,
    quarterEnd: (w + 1) % WEEKS_PER_QUARTER === 0,
    yearEnd: (w + 1) % WEEKS_PER_YEAR === 0,
    quarterStart: w % WEEKS_PER_QUARTER === 0,
  };
  let fault = null;
  const run = (owner, phase, fn) => {
    try {
      fn();
    } catch (err) {
      fault ??= err;
      report(state, owner, phase, err);
    }
  };
  try {
    state.company.stats.lastTick = {};
    for (const sys of SYSTEMS) {
      if (!sys.tick) continue;
      run(sys.id, 'tick', () => sys.tick(state, t));
      if (state.mode !== 'play') break; // an ending: the remaining systems have nothing left to run
    }
    run('engine', 'happenings', () => flushHappenings(state));
    if (state.mode === 'play') run('engine', 'modals', () => budgetModals(state));
  } finally {
    if (state.mode === 'play') {
      state.week += 1;
      bump(state, 'weeksAlive');
    }
  }
  if (state.mode === 'play' && state.week >= TOTAL_WEEKS) {
    // Ten years are up: whoever leads the race takes it.
    run('story', 'timeUp', () => {
      const story = system('story');
      if (story?.timeUp) story.timeUp(state);
      else finish(state, 'second', { reason: 'timeUp' });
      flushHappenings(state);
    });
  }
  run('engine', 'bookkeeping', () => bookkeeping(state));
  if (fault && config.strict) throw fault;
}

/** Weeks owed to the clock (`kit.passWeeks`: a trip, a rest, a burnout) run here, right away. */
function runOwedWeeks(state) {
  let ran = 0;
  while (state.mode === 'play' && !state.duel && state.location.debt >= 1 && ran < MAX_OWED_WEEKS) {
    state.location.debt = Math.round((state.location.debt - 1) * 1e4) / 1e4;
    week(state);
    ran += 1;
  }
  if (state.location.debt >= 1 && state.mode === 'play' && !state.duel) state.location.debt %= 1; // never owe more than the cap
  return ran;
}

/** After the systems ran: expire unanswered modals, rebuild the Rich List, cap the lists. */
function bookkeeping(state) {
  if (state.mode === 'play') settlePending(state);
  state.richList = computeRichList(state);
  capStart(state.news, CAPS.news);
  capEnd(state.log, CAPS.log);
  if (state.company) {
    const you = state.richList.find((row) => row.kind === 'you');
    if (you) peak(state, 'peakNetWorth', you.netWorth);
    // A net-worth sample every 24 weeks, for the charts and the public snapshot: plain dollars,
    // sample i taken at week 24 × (i + 1) of the career (a company founded later fills the
    // earlier samples with its first one).
    const stats = state.company.stats;
    const at = state.week / NET_WORTH_EVERY - 1;
    if (you && Number.isInteger(at) && at >= 0 && at < CAPS.netWorthSamples) {
      const sample = Math.round(you.netWorth);
      while (stats.netWorthAt.length < at) stats.netWorthAt.push(sample);
      stats.netWorthAt[at] = sample;
    }
  }
  if (state.mode === 'play' && state.week % SAVE_EVERY_WEEKS === 0) emit(state, { kind: 'save' });
}

/** A contained fault: logged, and shown once per place. */
function report(state, owner, phase, err) {
  const fault = `${owner}.${phase}`;
  const msg = String(err?.message ?? err).slice(0, 160);
  const seen = state.log.some((entry) => entry.fault === fault);
  log(state, { fault, msg });
  if (!seen && !config.strict) toast(state, `[dev] ${fault} failed: ${msg.slice(0, 120)}`, 'bad');
}

/** Run one piece outside a tick; in non-strict mode a fault is contained and reported once. */
function guard(state, owner, phase, fn) {
  try {
    return fn();
  } catch (err) {
    if (config.strict) throw err;
    report(state, owner, phase, err);
    return undefined;
  }
}

/** Hand the happenings to every system, batch after batch, until nobody has anything to add (at most HAPPENING_ROUNDS). */
function flushHappenings(state) {
  for (let round = 0; round < HAPPENING_ROUNDS && state.happenings.length; round++) {
    const batch = state.happenings;
    state.happenings = [];
    for (const sys of SYSTEMS) {
      if (sys.onHappenings) guard(state, sys.id, 'onHappenings', () => sys.onHappenings(state, batch));
    }
  }
  state.happenings = [];
}

/** End the game through the story system (it owns the endings' text). */
function finish(state, endingId, extra) {
  const story = system('story');
  if (story?.endGame) return story.endGame(state, endingId, extra);
  state.ending = { id: endingId, week: state.week, title: endingId, text: '', stats: {} };
  state.mode = 'ended';
  return state.ending;
}

// --------------------------------------------------------------------- act ---

/**
 * Apply one player action. Actions are flat objects: `{ type: 'market/setPrice', price: 12 }`.
 * An unknown, refused or faulty action returns `{ ok: false, error }` and leaves the state
 * exactly as it was (also the outbox).
 *
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').Action} action
 * @param {import('./types.js').Env} [env] `{ night, guests, dev }`; only `venue/do` and `venue/call` see it
 * @returns {import('./types.js').ActionResult}
 */
export function act(state, action, env) {
  if (!state || typeof state !== 'object') return fail('There is no game to act on.');
  if (!action || typeof action !== 'object' || Array.isArray(action) || typeof action.type !== 'string') return fail('That is not an action.');
  const type = action.type;
  const entry = actionTable().get(type);
  if (!entry) return fail(`Nobody knows how to do "${type.slice(0, 60)}".`);
  const refusal = gate(state, type, env);
  if (refusal) return fail(refusal);

  const before = JSON.stringify(state);
  let result;
  try {
    result = entry.value(state, action, WITH_ENV.has(type) && env && typeof env === 'object' ? env : NO_ENV) ?? { ok: true };
    if (result.ok !== false) {
      if (!ALWAYS.has(type)) log(state, { a: type });
      flushHappenings(state);
      if (state.mode === 'play') {
        runOwedWeeks(state);
        if (state.mode === 'play') settlePending(state);
      }
    }
  } catch (err) {
    restore(state, before);
    if (config.strict) throw err;
    const msg = String(err?.message ?? err).slice(0, 160);
    log(state, { fault: `act.${type}`, msg });
    return { ok: false, error: 'That did not work. Nothing was changed.', fault: msg };
  }
  if (result.ok === false) {
    restore(state, before);
    return { ok: false, error: typeof result.error === 'string' ? result.error : 'That did not work.' };
  }
  return { ...result, ok: true };
}

/** Why this action is not allowed right now, or null. */
function gate(state, type, env) {
  if (type.startsWith('debug/')) {
    return config.debug === false || env?.dev === false ? 'Debug actions are switched off.' : null;
  }
  if (ALWAYS.has(type)) return null;
  const creating = type.startsWith('create/');
  if (state.mode === 'create') return creating ? null : 'Create your company first.';
  if (creating) return 'You already have a company.';
  if (state.mode === 'ended') return type.startsWith('game/') || WHEN_ENDED.has(type) ? null : 'This career is over. Start a new one to keep building.';
  if (state.duel && !type.startsWith('duel/')) return 'Finish the conversation you are in first.';
  return null;
}

/** Put a snapshot back into the same object, so nobody is left holding a different state. */
function restore(state, text) {
  const saved = JSON.parse(text);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, saved);
}

/** Return the queued interface messages and empty the queue. */
export function drainOutbox(state) {
  const out = state?.outbox ?? [];
  if (state) state.outbox = [];
  return out;
}

// ------------------------------------------------------------------ modals ---

/** `event/choose { id, choice }`: answer a pending modal. */
function chooseAction(state, action) {
  const modal = state.events.pending.find((m) => m.id === action.id);
  if (!modal) return fail('That decision is no longer waiting for you.');
  const choice = modal.choices.find((c) => c.id === action.choice);
  if (!choice) return fail('That is not one of the options.');
  if (choice.disabled) return fail(choice.reason ?? 'That option is not available.');
  return resolveChoice(state, modal, choice.id, 'answered');
}

/** Run the modal's handler and take the modal off the pending list (unless the handler refuses). */
function resolveChoice(state, modal, choiceId, reason) {
  const handler = table('choiceHandlers').get(modal.handler);
  if (modal.handler && !handler && config.strict) throw new Error(`No system exports the choice handler "${modal.handler}"`);
  const result = (handler ? handler.value(state, modal, choiceId) : null) ?? { ok: true };
  if (result.ok === false) return result;
  closeModal(state, modal, reason, choiceId);
  return { ...result, ok: true, choice: choiceId };
}

function closeModal(state, modal, reason, choice) {
  const at = state.events.pending.findIndex((m) => m.id === modal.id);
  if (at < 0) return;
  state.events.pending.splice(at, 1);
  emit(state, { kind: 'modalClosed', id: modal.id, reason, choice });
}

/** Answer a modal nobody answered with its fallback choice (the last one unless `modal.fallback` says otherwise). */
function autoAnswer(state, modal, reason) {
  const open = modal.choices.filter((c) => !c.disabled);
  const choiceId = (open.find((c) => c.id === modal.fallback) ?? open.at(-1) ?? modal.choices.at(-1)).id;
  const result = guard(state, modal.handler ?? 'modal', 'autoAnswer', () => resolveChoice(state, modal, choiceId, reason));
  // A handler that refuses (or faults) must not leave the modal stuck forever.
  if (!result || result.ok === false) closeModal(state, modal, reason, null);
}

/** Expired modals are answered with their fallback; so are the oldest inbox cards beyond the cap. */
function settlePending(state) {
  for (const modal of [...state.events.pending]) {
    if (!modal.sticky && modal.expiresWeek != null && state.week >= modal.expiresWeek) autoAnswer(state, modal, 'expired');
  }
  while (state.events.pending.length > CAPS.pending) {
    const oldest = state.events.pending.find((m) => !m.sticky && !m.blocking) ?? state.events.pending.find((m) => !m.sticky);
    if (!oldest) break;
    autoAnswer(state, oldest, 'crowded');
  }
  flushHappenings(state);
}

/**
 * The interruption budget (G.8), applied to the modals raised this week: one blocking modal at
 * most (the highest priority; none while an older one still waits with equal or higher priority),
 * and at least EVENT_GAP weeks between two blocking `event` modals. The others become inbox
 * cards (`blocking: false`) with an expiry.
 */
function budgetModals(state) {
  const pending = state.events.pending;
  const fresh = pending.filter((m) => m.blocking && m.week === state.week);
  if (!fresh.length) return;
  const demote = (m) => {
    m.blocking = false;
    if (!m.sticky && m.expiresWeek == null) m.expiresWeek = state.week + INBOX_WEEKS;
  };
  const last = state.events.lastBlocking ?? -99;
  let best = null;
  for (const m of fresh) {
    if (m.type === 'event' && state.week - last < EVENT_GAP) demote(m);
    else if (!best || m.priority > best.priority) best = m;
  }
  const older = Math.max(-1, ...pending.filter((m) => m.blocking && m.week < state.week).map((m) => m.priority));
  if (best && older >= best.priority) best = null;
  for (const m of fresh) if (m.blocking && m !== best) demote(m);
  if (best?.type === 'event') state.events.lastBlocking = state.week;
}

// ------------------------------------------------------------------- duels ---

/** `duel/move { move, text? }`: play one of the offered moves. */
function duelMoveAction(state, action) {
  return duel.playMove(state, action);
}

// ------------------------------------------------------------------ travel ---

/**
 * `travel/arrive { venue, by }`: the founder is now at `venue`. `by` is how they got there
 * (TRAVEL_MODES); the trip costs game time by distance (`selectors.travelWeeks`) and, for a cab,
 * a skipped ride or the train, a fare from personal cash. Owed whole weeks tick right here.
 */
function travelAction(state, action) {
  if (typeof action.venue !== 'string') return fail('Say where to go: travel/arrive needs a venue id.');
  const v = venueDef(action.venue);
  if (!v) return fail('There is no such place in San Venturo Bay.');
  const by = action.by ?? 'drive';
  if (!TRAVEL_MODES.includes(by)) return fail('That is not a way to get around.');
  const loc = state.location;
  const from = loc.at;
  const roaming = state.mode === 'ended'; // the epilogue: the clock has stopped, rides are free
  const ride = trip(state, v.id, by);
  if (!roaming && !ride.enabled) return fail(ride.reason);
  const weeks = roaming ? 0 : ride.weeks;
  const fare = roaming ? 0 : ride.fare;
  const founder = system('founder');
  if (fare > 0) founder.spendPersonal(state, fare);
  if (!roaming && (by === 'drive' || by === 'auto') && from !== v.id) founder.addStress(state, by === 'drive' ? -2 : -1);
  if (weeks > 0) passWeeks(state, weeks);
  loc.at = v.id;
  const first = !loc.visited[v.id];
  loc.visited[v.id] = true;
  happen(state, 'travel.arrived', { venue: v.id, from, by, first, weeks, fare });
  return { ok: true, at: v.id, from, by, first, weeks, fare };
}

// ------------------------------------------------------------- multiplayer ---

/**
 * `city/peers { peers: [{ id, name, biz }] }`: who else is in this city, with their public
 * snapshots. Cleaned, kept in `state.peers` (never saved), and the Rich List is rebuilt.
 */
function peersAction(state, action) {
  if (!Array.isArray(action.peers)) return fail('The list of founders in this city is not a list.');
  const { peers, dropped } = sanitizePeers(action.peers, CAPS.peers);
  // News may mention another founder's milestone: a peer who moved up a stage or finished since the last list.
  const before = new Map((state.peers ?? []).map((p) => [p.id, p.biz]));
  for (const peer of peers) {
    const old = before.get(peer.id);
    if (!old) continue;
    const base = { peer: peer.id, peerFounder: peer.biz.founder, peerCompany: peer.biz.company, stage: peer.biz.stage, stageName: STAGES[peer.biz.stage - 1].name, peerWeek: peer.biz.week };
    if (peer.biz.stage > old.stage) happen(state, 'peer.milestone', base);
    if (peer.biz.ending && !old.ending) happen(state, 'peer.milestone', { ...base, ending: peer.biz.ending });
  }
  state.peers = peers;
  state.richList = computeRichList(state);
  return { ok: true, kept: peers.length, dropped: dropped + Math.max(0, num(action.peers.length) - peers.length - dropped) };
}

// ---------------------------------------------------------------- restarts ---

function restartAction(state, kind) {
  if (state.mode !== 'ended') return fail('Your company is still running.');
  if (kind === 'again' && !['bankrupt', 'ousted', 'walkaway'].includes(state.ending?.id)) {
    return fail('Founding again is for founders whose last company is gone. Try New Game+.');
  }
  const result = restart(state, kind);
  state.richList = computeRichList(state);
  return result;
}

/** `game/epilogue`: keep roaming the city after the ending (the clock stays stopped). */
function epilogueAction(state) {
  if (state.mode !== 'ended') return fail('The story is not over yet.');
  const story = system('story');
  if (story?.startEpilogue) return story.startEpilogue(state) ?? { ok: true };
  return { ok: true };
}
