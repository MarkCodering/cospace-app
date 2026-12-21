// Tools for testers (`debug/*` actions): jump to a stage, add money, fire an
// event, start a duel, end the career. The engine refuses them when
// `config.debug` is false or the caller passes `env.dev === false`; the client
// only sends them with `?dev` in the address (its store checks that itself).
//
// Jumping to a stage is not done here by hand: every system exports
// `setup(state, stage)` for its own slice and `state.setupAt` runs them in
// registry order. `debug/set` is the one place that writes anywhere.

import { STAGES, MAX_STAGE, ENDINGS, DEFAULTS, INDUSTRIES, TOTAL_WEEKS } from './constants.js';
import { clamp, fail, ok, num, own, emit, dismiss } from './kit.js';
import { createCompany, setupAt } from './state.js';
import { startDuel, kinds as duelKinds } from './duel.js';
import { computeRichList } from './selectors.js';
import { missionDef } from './data/missions.js';
import * as economy from './systems/economy.js';
import * as finance from './systems/finance.js';
import * as events from './systems/events.js';
import * as story from './systems/story.js';
import * as founder from './systems/founder.js';
import * as product from './systems/product.js';

export const id = 'debug';

export const TUNING = {
  /** The week a company plausibly reaches each stage (index = stage − 1): `debug/start` moves the calendar there. */
  week: [0, 8, 30, 70, 150, 230, 300],
  /** The most money one debug action hands out or takes away. */
  maxCash: 1e12,
};

/** Bring a company in play to `stage` (never backwards) and tidy up what the jump left behind. */
function jump(state, stage) {
  const c = state.company;
  if (state.week < TUNING.week[stage - 1]) {
    state.week = TUNING.week[stage - 1];
    economy.migrate(state); // the economy is a function of the week
  }
  setupAt(state, stage, { debug: true });
  // A jump is not a story: no queue of modals, no backlog of happenings, no trip owed.
  dismiss(state);
  state.happenings = [];
  state.location.debt = 0;
  finance.markValuation(state, Math.max(finance.valuation(state), finance.fundamentalValue(state)));
  state.richList = computeRichList(state);
  emit(state, { kind: 'world', change: 'company' });
  emit(state, { kind: 'world', change: 'hq', venue: c.hq });
  emit(state, { kind: 'save' });
  return ok({ stage: c.stage, stageName: STAGES[c.stage - 1].name, week: state.week });
}

function stageOf(action, fallback) {
  const stage = action.stage == null ? fallback : Math.trunc(num(action.stage, 0));
  return stage >= 1 && stage <= MAX_STAGE ? stage : null;
}

function start(state, action) {
  if (state.mode !== 'create') return fail('There is already a company. Use debug/stage to move it.');
  const stage = stageOf(action, 1);
  if (!stage) return fail(`Stages go from 1 to ${MAX_STAGE}.`);
  const industry = action.industry == null ? DEFAULTS.industry : action.industry;
  if (typeof industry !== 'string' || !INDUSTRIES.includes(industry)) return fail(`Industries: ${INDUSTRIES.join(', ')}.`);
  const card = product.ideaCards(state.seed, industry, 0)[0];
  const made = createCompany(state, { industry, name: `${card.name} Inc`, tagline: card.pitch.slice(0, 60), background: DEFAULTS.background, idea: card.idea, productName: card.name });
  if (made.ok === false) return made;
  return jump(state, stage);
}

function setStage(state, action) {
  if (!state.company || state.mode !== 'play') return fail('There is no company in play. Use debug/start.');
  const stage = stageOf(action, state.company.stage);
  if (!stage) return fail(`Stages go from 1 to ${MAX_STAGE}.`);
  if (stage < state.company.stage) return fail('Companies do not go back a stage. Start a new career instead.');
  return jump(state, stage);
}

function cash(state, action) {
  const asked = num(action.amount, NaN);
  if (!Number.isFinite(asked) || !asked) return fail('How much?');
  const amount = Math.round(clamp(asked, -TUNING.maxCash, TUNING.maxCash));
  if (action.personal) {
    state.founder.cash = Math.max(0, Math.round(state.founder.cash + amount));
    return ok({ personal: state.founder.cash });
  }
  if (!state.company) return fail('There is no company yet.');
  if (amount >= 0) finance.earn(state, amount, 'income');
  else finance.spend(state, -amount, 'other', { force: true });
  return ok({ cash: state.company.cash });
}

function setPath(state, action) {
  if (typeof action.path !== 'string' || !action.path) return fail('Give a path like "company.cash".');
  const keys = action.path.split('.');
  if (keys.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype' || k === '')) return fail('Not that path.');
  if (action.value === undefined || (typeof action.value === 'number' && !Number.isFinite(action.value))) return fail('Give a value (plain data, finite numbers).');
  let value;
  try {
    value = JSON.parse(JSON.stringify(action.value));
  } catch {
    return fail('The value must be plain data.');
  }
  if (typeof value === 'number') value = clamp(value, -1e15, 1e15) + 0;
  let at = state;
  for (const key of keys.slice(0, -1)) {
    const next = at != null && typeof at === 'object' && Object.hasOwn(at, key) ? at[key] : null;
    if (next === null || typeof next !== 'object') return fail(`There is nothing at "${action.path}".`);
    at = next;
  }
  if (keys.length === 1 && ['v', 'mode', 'rng', 'outbox', 'happenings'].includes(keys[0])) return fail('That part of the state is not for setting.');
  at[keys.at(-1)] = value;
  return ok({ path: action.path });
}

export const actions = {
  /**
   * `debug/start { stage = 1, industry? }`: only in mode 'create'. Founds a ready-made company (the default
   * founder's first idea card) and, for `stage > 1`, puts it plausibly at the start of that stage → `{ stage, stageName, week }`.
   */
  'debug/start': start,
  /** `debug/stage { stage }`: the same jump for a company already in play (never backwards) → `{ stage, stageName, week }`. */
  'debug/stage': setStage,
  /** `debug/cash { amount, personal? }`: add to (negative: take from) the company's cash, or the founder's own with `personal: true`. */
  'debug/cash': cash,
  /** `debug/set { path, value }`: write a plain value at a dot path of the state ("company.market.hype"). */
  'debug/set': setPath,
  /** `debug/event { id }`: fire an event of the deck (as a blocking card) or start a mission by id, now. */
  'debug/event': (state, action) => {
    if (!state.company || state.mode !== 'play') return fail('Events need a company in play.');
    if (typeof action.id !== 'string') return fail('Which event or mission?');
    if (events.eventDef(action.id)) {
      events.trigger(state, action.id, { blocking: true });
      return ok({ event: action.id });
    }
    if (missionDef(action.id)) {
      const mission = own(state.story.missions, action.id);
      if (mission) mission.state = 'locked';
      return story.startMission(state, action.id) ? ok({ mission: action.id }) : fail('That mission is already running.');
    }
    return fail('There is no event or mission with that id.');
  },
  /** `debug/duel { kind, handler? }`: start a practice duel of a kind (`selectors.duelKinds`); with `handler`, its result goes to that duel handler. */
  'debug/duel': (state, action) => {
    const known = duelKinds().map((k) => k.id);
    const kind = action.kind ?? known[0];
    if (typeof kind !== 'string' || !known.includes(kind)) return fail(`Duel kinds: ${known.join(', ')}.`);
    if (!state.company || state.mode !== 'play') return fail('Duels need a company in play.');
    return startDuel(state, {
      kind,
      handler: typeof action.handler === 'string' ? action.handler : 'debug/duel',
      title: `Practice: ${kind}`,
      length: ['quick', 'standard', 'boss'].includes(action.length) ? action.length : 'standard',
      opponent: { id: 'sparring', name: 'A sparring partner', role: 'Debug', portrait: 1, toughness: clamp(Math.round(num(action.toughness, 5)), 1, 10) },
      stakes: 'Nothing at all',
      context: {},
    });
  },
  /** `debug/ending { id }`: end the career with one of the endings (ENDINGS), now. */
  'debug/ending': (state, action) => {
    if (typeof action.id !== 'string' || !ENDINGS.includes(action.id)) return fail(`Endings: ${ENDINGS.join(', ')}.`);
    if (!state.company) return fail('There is no company yet. Use debug/start.');
    if (state.mode === 'ended') return fail('This career is already over.');
    if (state.week > TOTAL_WEEKS) state.week = TOTAL_WEEKS;
    story.endGame(state, action.id, {});
    return ok({ ending: action.id });
  },
  /** `debug/energy`: fill the founder's energy and clear stress and burnout. */
  'debug/energy': (state) => {
    state.founder.burnoutWeeks = 0;
    state.founder.stress = 0;
    state.founder.energy = founder.maxEnergy(state);
    return ok({ energy: state.founder.energy });
  },
};

export const duelHandlers = {
  'debug/duel': (state, duel, result) => ({ text: `Practice over: ${result.grade}.` }),
};
