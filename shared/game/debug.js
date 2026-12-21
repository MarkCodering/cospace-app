// Tools for testers (`debug/*` actions). The client only lets them through
// with ?dev in the address. This is the one file that writes into any slice
// by hand: it builds states the game would take hours to reach.

import { STAGES, MAX_STAGE, ENDINGS, DUEL_KINDS, GATES, ROLES, ACTS } from './constants.js';
import { featuresFor } from './data/features.js';
import { eventDef } from './data/events.js';
import { MISSIONS } from './data/missions.js';
import { fail, ok, num } from './kit.js';
import { createCompany } from './state.js';
import { startDuel } from './duel.js';
import * as finance from './systems/finance.js';
import * as market from './systems/market.js';
import * as team from './systems/team.js';
import * as funding from './systems/funding.js';
import * as lab from './systems/lab.js';
import * as events from './systems/events.js';
import * as story from './systems/story.js';
import * as founder from './systems/founder.js';

export const id = 'debug';

/** What a company at each stage plausibly looks like (index = stage − 1). */
const SHAPE = [
  { customers: 0, mrr: 0, cash: 2000, raised: 0, round: 'none', staff: 0, quality: 0, pmf: 0, features: 0 },
  { customers: GATES.customers + 20, mrr: 0, cash: 30_000, raised: 0, round: 'none', staff: 1, quality: 40, pmf: 30, features: 0 },
  { customers: 0, mrr: 30_000, cash: 2_200_000, raised: 2_500_000, round: 'seed', staff: 8, quality: 55, pmf: 48, features: 1 },
  { customers: 0, mrr: 350_000, cash: 14_000_000, raised: 22_000_000, round: 'A', staff: 40, quality: 76, pmf: 74, features: 2 },
  { customers: 0, mrr: 9_000_000, cash: 180_000_000, raised: 420_000_000, round: 'C', staff: 320, quality: 84, pmf: 80, features: 3 },
  { customers: 0, mrr: 70_000_000, cash: 1_600_000_000, raised: 1_800_000_000, round: 'public', staff: 1800, quality: 88, pmf: 82, features: 3 },
  { customers: 0, mrr: 110_000_000, cash: 3_000_000_000, raised: 1_800_000_000, round: 'public', staff: 2600, quality: 90, pmf: 84, features: 3 },
];

function ensureCompany(state) {
  if (state.company) return null;
  const result = createCompany(state, { industry: 'saas', name: 'Debug Labs', tagline: 'Built by a tester' });
  return result.ok ? null : result;
}

/** Make the company look like one that has reached `stage`, then move it there. */
function shapeFor(state, stage) {
  const c = state.company;
  const shape = SHAPE[stage - 1];
  const p = c.product;
  p.built = true;
  p.queue = [];
  if (stage >= 2) {
    p.launched = true;
    p.launchWeek ??= state.week;
  }
  p.quality = Math.max(p.quality, shape.quality);
  p.pmf = Math.max(p.pmf, shape.pmf);
  p.bugs = Math.min(p.bugs, 8);
  for (const f of featuresFor(c.industry)) {
    p.features[f.id] = Math.max(p.features[f.id] ?? 0, shape.features);
    if (!p.features[f.id]) delete p.features[f.id];
    if (shape.features) p.insights[f.id] = true;
  }
  const m = c.market;
  const wanted = shape.customers || Math.ceil(shape.mrr / Math.max(0.01, m.price));
  m.customers = Math.max(m.customers, wanted);
  m.awareness = Math.max(m.awareness, 10 * stage);
  m.mrr = market.mrr(state);
  c.cash = Math.max(c.cash, shape.cash);
  c.raisedTotal = Math.max(c.raisedTotal, shape.raised);
  if (shape.raised > 0 && c.cap.investors.length === 0) {
    funding.grantEquity(state, { id: 'hale', name: 'Victoria Hale (Hale Capital)' }, Math.min(0.6, 0.12 * (stage - 1)));
    if (!c.board.seats.some((s) => s.who === 'hale')) c.board.seats.push({ who: 'hale', name: 'Victoria Hale' });
    state.investors.hale.met = true;
  }
  c.round = shape.round;
  if (!team.person(state, 'sam')) {
    team.addSam(state);
    funding.grantEquity(state, 'cofounder', funding.TUNING.cofounder);
  }
  story.buildNova(state);
  const t = c.team;
  const share = { eng: 0.4, design: 0.1, sales: 0.18, marketing: 0.12, ops: 0.12, research: 0.08 };
  for (const role of ROLES) t.headcount[role] = Math.max(t.headcount[role], Math.round(shape.staff * share[role]));
  if (stage >= 5) {
    const value = stage >= 6 ? GATES.titan * 1.2 : GATES.unicorn * 1.3;
    c.lastRound = { name: shape.round, postMoney: value, week: state.week };
    finance.markValuation(state, Math.max(finance.valuation(state), value));
  }
  if (stage >= 6 && !c.public) {
    const shares = funding.TUNING.ipo.shares;
    const price = Math.round((finance.valuation(state) / shares) * 100) / 100;
    c.public = { sharePrice: price, shares, guidance: 'steady', ipoWeek: state.week, ipoPrice: price, quarterMrr: m.mrr };
  }
  if (stage >= 7 && !c.lab?.built) lab.buildNow(state);
}

function setStage(state, action) {
  const target = Math.trunc(num(action.stage, 0));
  if (target < 1 || target > MAX_STAGE) return fail(`Stages go from 1 to ${MAX_STAGE}.`);
  const refusal = ensureCompany(state);
  if (refusal) return refusal;
  if (state.mode !== 'play') return fail('This career is over.');
  const c = state.company;
  if (target < c.stage) return fail('Companies do not go back a stage. Start a new career instead.');
  while (c.stage < target) {
    shapeFor(state, c.stage + 1);
    const before = c.stage;
    finance.advanceStage(state);
    if (c.stage === before) break;
  }
  shapeFor(state, c.stage);
  // The story catches up: earlier acts' missions count as done.
  const act = ACTS.filter((a) => c.stage >= a.fromStage).at(-1).act;
  for (const def of MISSIONS) {
    const mission = state.story.missions[def.id];
    if (def.act < act && !def.manual && mission.state !== 'done') mission.state = 'done';
  }
  state.story.act = act;
  return ok({ stage: c.stage, stageName: STAGES[c.stage - 1].name });
}

function setPath(state, action) {
  if (typeof action.path !== 'string' || !action.path) return fail('Give a path like "company.cash".');
  const keys = action.path.split('.');
  if (keys.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype')) return fail('Not that path.');
  let value;
  try {
    value = action.value === undefined ? null : JSON.parse(JSON.stringify(action.value));
  } catch {
    return fail('The value must be plain data.');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return fail('The value must be a finite number.');
  let at = state;
  for (const key of keys.slice(0, -1)) {
    if (at == null || typeof at[key] !== 'object' || at[key] === null) return fail(`There is nothing at "${action.path}".`);
    at = at[key];
  }
  at[keys.at(-1)] = value;
  return ok({ path: action.path });
}

export const actions = {
  /** `debug/cash { amount }`: add to (or with a negative amount take from) the company's cash. */
  'debug/cash': (state, action) => {
    const amount = Math.round(num(action.amount, NaN));
    if (!Number.isFinite(amount)) return fail('How much?');
    if (!state.company) return fail('There is no company yet.');
    if (amount >= 0) finance.earn(state, amount, 'income');
    else finance.spend(state, -amount, 'other', { force: true });
    return ok({ cash: state.company.cash });
  },
  /** `debug/personal { amount }`: add to the founder's own money. */
  'debug/personal': (state, action) => {
    const amount = Math.round(num(action.amount, NaN));
    if (!Number.isFinite(amount)) return fail('How much?');
    state.founder.cash = Math.max(0, state.founder.cash + amount);
    return ok({ cash: state.founder.cash });
  },
  /** `debug/energy`: fill the founder's energy and clear stress and burnout. */
  'debug/energy': (state) => {
    state.founder.burnoutWeeks = 0;
    state.founder.awayWeeks = 0;
    state.founder.stress = 0;
    state.founder.rests = 0;
    state.founder.energy = founder.maxEnergy(state);
    return ok({ energy: state.founder.energy });
  },
  /** `debug/stage { stage }`: build a plausible company at that stage (creates one when there is none). */
  'debug/stage': setStage,
  /** `debug/lab { capability?, alignment? }`: a company at stage 7 with the lab open. */
  'debug/lab': (state, action) => {
    const result = setStage(state, { stage: MAX_STAGE });
    if (!result.ok) return result;
    const l = state.company.lab;
    if (action.capability != null) l.capability = Math.max(0, Math.min(100, num(action.capability)));
    if (action.alignment != null) l.alignment = Math.max(0, Math.min(100, num(action.alignment)));
    if (action.compute != null) l.compute = Math.max(0, Math.round(num(action.compute)));
    return ok({ capability: l.capability, alignment: l.alignment });
  },
  /** `debug/event { id }`: open an event from the deck now. */
  'debug/event': (state, action, env) => {
    if (!state.company || state.mode !== 'play') return fail('Events need a company in play.');
    if (!eventDef(action.id)) return fail('There is no event with that id.');
    events.trigger(state, action.id, env);
    return ok({ event: action.id });
  },
  /** `debug/duel { kind }`: start a practice duel ('pitch' | 'negotiate' | 'recruit' | 'court' | 'board' | 'demo'). */
  'debug/duel': (state, action) => {
    const kind = action.kind ?? 'pitch';
    if (!DUEL_KINDS.includes(kind)) return fail(`Duel kinds: ${DUEL_KINDS.join(', ')}.`);
    if (!state.company || state.mode !== 'play') return fail('Duels need a company in play.');
    return startDuel(state, {
      kind,
      handler: 'debug/duel',
      title: `Practice: ${kind}`,
      opponent: { id: 'sparring', name: 'A sparring partner', role: 'Debug', portrait: 1, toughness: num(action.toughness, 5), patience: num(action.patience, 5) },
      stakes: 'Nothing at all',
    });
  },
  /** `debug/ending { id }`: end the career with one of the seven endings. */
  'debug/ending': (state, action) => {
    if (!ENDINGS.includes(action.id)) return fail(`Endings: ${ENDINGS.join(', ')}.`);
    const refusal = ensureCompany(state);
    if (refusal) return refusal;
    if (state.mode === 'ended') return fail('This career is already over.');
    story.endGame(state, action.id, {});
    return ok({ ending: action.id });
  },
  /** `debug/set { path, value }`: write any plain value into the state (e.g. path "company.cash"). */
  'debug/set': setPath,
};

export const duelHandlers = {
  'debug/duel': (state, duel, result) => ({ text: `Practice over: ${result.grade}.` }),
};
