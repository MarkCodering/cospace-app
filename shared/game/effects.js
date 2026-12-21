// The small data language that lets content be data instead of code.
//
//   applyEffects(state, [{ cash: -5000 }, { rep: { public: 3 } }, { scrutiny: 12, cause: 'fakeMetrics' }])
//   check(state, { all: [{ stage: { gte: 3 } }, { flag: 'soldData' }] })
//
// Events, missions, moral choices and activities are written in it. Every
// effect goes through the owning system's mutator, so nothing here writes
// into a system's slice by hand.
//
// The language is open: the basic keys are in the two tables below, and any
// system adds its own with
//   export const effects = { key: (state, value, effect) => void };
//   export const conditions = { key: (state, value) => boolean };
// (collected by the registry; the same key twice throws at first use). An
// unknown key throws under `config.strict` and is logged and skipped
// otherwise. Effects never fail and never check affordability: callers gate
// with check() or canAfford() first. Without a company, effects that need one
// are skipped.

import { ROUNDS, STATS, REP_TRACKS } from './constants.js';
import { chance, toast, happen as announce, config, log, own } from './kit.js';
import { table } from './registry.js';
import * as finance from './systems/finance.js';
import * as founder from './systems/founder.js';
import * as scrutiny from './systems/scrutiny.js';
import * as team from './systems/team.js';
import * as market from './systems/market.js';
import * as product from './systems/product.js';
import * as rivals from './systems/rivals.js';
import * as funding from './systems/funding.js';
import * as lab from './systems/lab.js';
import * as story from './systems/story.js';
import * as events from './systems/events.js';
import * as news from './systems/news.js';
import * as economy from './systems/economy.js';

// ----------------------------------------------------------------- effects ---

/**
 * One function per effect key. `value` is what the key holds; `effect` is the whole effect
 * object (for keys that take a companion field, like `scrutiny` + `cause`).
 * @type {Object<string, (state: object, value: any, effect: object) => void>}
 */
export const EFFECTS = {
  /** `{ cash: n }` company cash, dollars (negative: paid even when it overdraws). */
  cash: (state, n) => (n >= 0 ? finance.earn(state, n, 'income') : finance.spend(state, -n, 'other', { force: true })),
  /** `{ cashWeeks: n }` company cash, in weeks of the company's own money (scales with its size). */
  cashWeeks: (state, n) => EFFECTS.cash(state, Math.round(n * finance.weekOfMoney(state))),
  /** `{ personalCash: n }` the founder's own money (never below zero). */
  personalCash: (state, n) => (n >= 0 ? founder.earnPersonal(state, n, 'event') : founder.spendPersonal(state, Math.min(-n, state.founder.cash))),
  /** `{ rep: { industry?: d, employer?: d, public?: d } }` */
  rep: (state, tracks) => {
    for (const track of REP_TRACKS) if (own(tracks, track)) scrutiny.changeRep(state, track, tracks[track]);
  },
  /** `{ scrutiny: n, cause?: 'fakeMetrics' }` */
  scrutiny: (state, n, effect) => scrutiny.addScrutiny(state, n, effect.cause),
  /** `{ stat: { grit: 1 } }` whole levels. */
  stat: (state, stats) => {
    for (const s of STATS) if (own(stats, s)) founder.changeStat(state, s, stats[s]);
  },
  /** `{ xp: { charisma: 6 } }` */
  xp: (state, stats) => {
    for (const s of STATS) if (own(stats, s)) founder.gainXp(state, s, stats[s]);
  },
  /** `{ energy: n }` (negative: spent, never below zero). */
  energy: (state, n) => (n >= 0 ? founder.restoreEnergy(state, n) : founder.spendEnergy(state, Math.min(-n, state.founder.energy))),
  /** `{ stress: n }` */
  stress: (state, n) => founder.addStress(state, n),
  /** `{ morale: n }` */
  morale: (state, n) => team.changeMorale(state, n),
  /** `{ hype: n }` */
  hype: (state, n) => market.addHype(state, n),
  /** `{ awareness: n }` */
  awareness: (state, n) => market.addAwareness(state, n),
  /** `{ customers: n }` paying customers. */
  customers: (state, n) => market.addCustomers(state, n),
  /** `{ customersPct: n }` percent of the current customers. */
  customersPct: (state, n) => market.addCustomers(state, Math.round((state.company.market.customers * n) / 100)),
  /** `{ quality: n }` */
  quality: (state, n) => product.changeQuality(state, n),
  /** `{ bugs: n }` */
  bugs: (state, n) => product.addBugs(state, n),
  /** `{ insight: n }` reveal n hidden customer desires. */
  insight: (state, n) => product.addInsight(state, n),
  /** `{ buildPoints: n }` */
  buildPoints: (state, n) => product.addBuildPoints(state, n),
  /** `{ relation: { rival: 'chase' | 'any', by: n } }` */
  relation: (state, v) => rivals.changeRelation(state, v.rival, v.by),
  /** `{ relationship: { sam?: d, ray?: d, friends?: d } }` */
  relationship: (state, people) => {
    for (const [who, d] of Object.entries(people)) founder.changeRelationship(state, who, d);
  },
  /** `{ flag: 'soldData' }` */
  flag: (state, flag) => founder.setFlag(state, flag, true),
  /** `{ unflag: 'soldData' }` */
  unflag: (state, flag) => founder.setFlag(state, flag, false),
  /** `{ choice: { fakeMetrics: 'inflate' } }` record a story choice. */
  choice: (state, choices) => {
    for (const [choiceId, option] of Object.entries(choices)) story.setChoice(state, choiceId, option);
  },
  /** `{ warmth: n }` Nova's warmth. */
  warmth: (state, n) => story.changeWarmth(state, n),
  /** `{ confidence: n }` board confidence. */
  confidence: (state, n) => funding.changeConfidence(state, n),
  /** `{ investor: { id: 'hale' | 'any', by: n } }` */
  investor: (state, v) => funding.changeInvestorRelation(state, v.id, v.by),
  /** `{ candidate: { role?, skill?, exec?, from? } }` add someone to the shortlist. */
  candidate: (state, spec) => team.addCandidate(state, spec),
  /** `{ angel: { name, amount } }` an angel bet from personal cash (skipped when unaffordable). */
  angel: (state, spec) => founder.addAngel(state, spec),
  /** `{ join: 'sam' }` Sam Park joins as co-founder. */
  join: (state, who) => {
    if (who !== 'sam' || team.person(state, 'sam')) return;
    team.addSam(state);
    funding.grantEquity(state, 'cofounder', funding.TUNING.cofounder);
  },
  /** `{ nova: 'built' }` Nova comes online. */
  nova: (state) => story.buildNova(state),
  /** `{ lab: { capability?: d, alignment?: d } }` */
  lab: (state, v) => lab.change(state, v),
  /** `{ layoff: 0.2 }` lay off a fraction of the team. */
  layoff: (state, fraction) => team.layoff(state, fraction),
  /** `{ ending: 'ousted' }` end the career. */
  ending: (state, endingId) => story.endGame(state, endingId, {}),
  /** `{ mission: 'seven-weeks' }` start a mission. */
  mission: (state, missionId) => story.startMission(state, missionId),
  /** `{ event: 'viral-moment' }` trigger an event from the deck now. */
  event: (state, eventId) => events.trigger(state, eventId),
  /** `{ news: 'key' }` a headline template, or `{ news: { source, text, tone } }`. */
  news: (state, v) => (typeof v === 'string' ? news.postTemplate(state, v, {}) : news.post(state, v)),
  /** `{ toast: 'text', tone?: 'good' }` */
  toast: (state, text, effect) => toast(state, text, effect.tone ?? 'info'),
  /** `{ happen: ['domain.verb', data] }` */
  happen: (state, v) => announce(state, v[0], v[1] ?? {}),
  /** `{ chance: 0.5, then: [...], else: [...] }` a seeded coin. */
  chance: (state, p, effect) => applyEffects(state, chance(state, p) ? effect.then : effect.else),
  /** `{ if: condition, then: [...], else: [...] }` */
  if: (state, condition, effect) => applyEffects(state, check(state, condition) ? effect.then : effect.else),
};

/** Keys that only accompany another key in the same effect object. */
const COMPANIONS = new Set(['cause', 'then', 'else', 'tone']);

/** Basic effects that work without a company (everything else is skipped when there is none). */
const FOUNDER_ONLY = new Set(['personalCash', 'stat', 'xp', 'energy', 'stress', 'relationship', 'flag', 'unflag', 'choice', 'warmth', 'angel', 'news', 'toast', 'happen', 'chance', 'if']);

/** Every effect key there is: `{ key: { value: fn, owner } }` as a Map (the basic ones plus every system's `effects`). */
export function effectTable() {
  return table('effects', EFFECTS, 'effects.js');
}

/** Every condition key there is (the basic ones plus every system's `conditions`). */
export function conditionTable() {
  return table('conditions', CONDITIONS, 'effects.js');
}

function unknown(state, what, key) {
  const message = `Unknown ${what} "${key}"`;
  if (config.strict) throw new Error(message);
  log(state, { week: state.week, system: 'effects', phase: what, error: message });
}

/**
 * Apply a list of effects in order.
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').Effect[] | import('./types.js').Effect | null | undefined} effects
 * @throws {Error} on an unknown effect key, when `config.strict` (otherwise it is logged and skipped)
 */
export function applyEffects(state, effects) {
  if (!effects) return;
  const list = Array.isArray(effects) ? effects : [effects];
  const known = effectTable();
  for (const effect of list) {
    if (typeof effect === 'function') {
      effect(state);
      continue;
    }
    if (!effect || typeof effect !== 'object') continue;
    // `chance` and `if` own their `then` / `else`; run only them.
    const keys = own(effect, 'chance') !== undefined ? ['chance'] : own(effect, 'if') !== undefined ? ['if'] : Object.keys(effect);
    for (const key of keys) {
      if (COMPANIONS.has(key)) continue;
      const entry = known.get(key);
      if (!entry) {
        unknown(state, 'effect', key);
        continue;
      }
      if (state.mode === 'ended' && key !== 'toast' && key !== 'news') return; // nothing more happens after the ending
      if (!state.company && !FOUNDER_ONLY.has(key)) continue;
      entry.value(state, effect[key], effect);
    }
  }
}

// -------------------------------------------------------------- conditions ---

/** Compare a number with a rule: a bare number means "at least"; or `{ gte, gt, lte, lt, eq, ne }`. */
export function compare(value, rule) {
  if (rule == null) return Boolean(value);
  if (typeof rule !== 'object') return typeof rule === 'number' ? value >= rule : value === rule;
  if ('gte' in rule && !(value >= rule.gte)) return false;
  if ('gt' in rule && !(value > rule.gt)) return false;
  if ('lte' in rule && !(value <= rule.lte)) return false;
  if ('lt' in rule && !(value < rule.lt)) return false;
  if ('eq' in rule && value !== rule.eq) return false;
  if ('ne' in rule && value === rule.ne) return false;
  return true;
}

/** Read `a.b.c` from the state (`.length` works on lists and strings); undefined when missing. */
export function readPath(state, path) {
  let at = state;
  for (const key of String(path).split('.')) {
    if (at == null || typeof at !== 'object') return typeof at === 'string' && key === 'length' ? at.length : undefined;
    at = Array.isArray(at) && key === 'length' ? at.length : Object.hasOwn(at, key) ? at[key] : undefined;
  }
  return at;
}

const HAS = {
  product: (state) => Boolean(state.company?.product?.built),
  launched: (state) => Boolean(state.company?.product?.launched),
  public: (state) => Boolean(state.company?.public),
  lab: (state) => lab.isBuilt(state),
  duel: (state) => Boolean(state.duel),
  gateReady: (state) => Boolean(state.company) && finance.stageGate(state).ready,
  sam: (state) => Boolean(team.person(state, 'sam')),
  nova: (state) => Boolean(state.story?.nova?.built),
  investors: (state) => (state.company?.cap?.investors.length ?? 0) > 0,
  conflict: (state) => state.conflicts.length > 0,
};

/**
 * One function per condition key: `(state, rule, env) => boolean`.
 * @type {Object<string, (state: object, rule: any, env: object) => boolean>}
 */
export const CONDITIONS = {
  /** `{ stage: { gte: 3 } }` */
  stage: (state, rule) => compare(state.company?.stage ?? 0, rule),
  week: (state, rule) => compare(state.week, rule),
  /** Company cash, dollars. */
  cash: (state, rule) => compare(state.company?.cash ?? 0, rule),
  personalCash: (state, rule) => compare(state.founder.cash, rule),
  customers: (state, rule) => compare(state.company?.market?.customers ?? 0, rule),
  mrr: (state, rule) => compare(state.company ? market.mrr(state) : 0, rule),
  pmf: (state, rule) => compare(state.company ? product.pmf(state) : 0, rule),
  hype: (state, rule) => compare(state.company?.market?.hype ?? 0, rule),
  /** The scrutiny meter, 0..100. */
  scrutiny: (state, rule) => compare(state.company?.scrutiny?.value ?? 0, rule),
  valuation: (state, rule) => compare(finance.valuation(state), rule),
  teamSize: (state, rule) => compare(state.company ? team.teamSize(state) : 0, rule),
  morale: (state, rule) => compare(state.company?.team?.morale ?? 0, rule),
  energy: (state, rule) => compare(state.founder.energy, rule),
  stress: (state, rule) => compare(state.founder.stress, rule),
  /** Weeks of runway (Infinity when profitable). */
  runway: (state, rule) => compare(state.company ? finance.runwayWeeks(state) : Infinity, rule),
  act: (state, rule) => compare(state.story?.act ?? 1, rule),
  /** `{ round: 'seed' }` exactly that round, or `{ round: { gte: 'A' } }` by the order of ROUNDS. */
  round: (state, rule) => {
    const at = ROUNDS.indexOf(state.company?.round ?? 'none');
    if (typeof rule === 'string') return at === ROUNDS.indexOf(rule);
    return compare(at, Object.fromEntries(Object.entries(rule).map(([k, v]) => [k, ROUNDS.indexOf(v)])));
  },
  /** `{ industry: 'ai' }` or a list of industries. */
  industry: (state, rule) => [].concat(rule).includes(state.company?.industry),
  /** `{ phase: 'crash' }` or a list of economy phases. */
  phase: (state, rule) => [].concat(rule).includes(economy.phaseInfo(state).phase),
  /** `{ flag: 'soldData' }` a founder flag. */
  flag: (state, rule) => founder.hasFlag(state, rule),
  /** `{ has: 'product' }` (or a list: all of them): product, launched, public, lab, duel, gateReady, sam, nova, investors, conflict. */
  has: (state, rule) => [].concat(rule).every((key) => own(HAS, key)?.(state) ?? false),
  /** `{ at: 'home' }` or a list of venue ids: where the founder is. */
  at: (state, rule) => [].concat(rule).includes(state.location?.at),
  /** `{ night: true }` from the environment: only meaningful where an `env` is passed (activities' `where` and `describe`); false elsewhere. */
  night: (state, rule, env) => Boolean(env?.night) === Boolean(rule),
  /** `{ rival: 'chase' }` that rival is in the market; `{ rival: { id, relation: { gte: 30 } } }`. */
  rival: (state, rule) => {
    const r = rivals.rival(state, typeof rule === 'string' ? rule : rule.id);
    if (!r?.active) return false;
    return typeof rule === 'string' || rule.relation == null || compare(r.relation, rule.relation);
  },
  /** `{ mission: 'mvp' }` that mission is done; `{ mission: { id, state: 'active' } }`. */
  mission: (state, rule) => {
    const m = own(state.story?.missions, typeof rule === 'string' ? rule : rule.id);
    return (m?.state ?? 'locked') === (typeof rule === 'string' ? 'done' : rule.state ?? 'done');
  },
  /** `{ choice: { fakeMetrics: 'inflate' } }` story choices made. */
  choice: (state, rule) => Object.entries(rule).every(([choiceId, option]) => own(state.story?.choices, choiceId) === option),
  /** `{ all: [...] }` */
  all: (state, rules, env) => rules.every((rule) => check(state, rule, env)),
  /** `{ any: [...] }` */
  any: (state, rules, env) => rules.some((rule) => check(state, rule, env)),
  /** `{ not: condition }` */
  not: (state, rule, env) => !check(state, rule, env),
};

const COMPARATORS = new Set(['gte', 'gt', 'lte', 'lt', 'eq', 'ne']);

/**
 * Does a condition hold? `{}`, `null` and `undefined` are always true. Several keys in one
 * object must all hold. `{ path: 'company.market.customers', gte: 100 }` reads any number (or
 * list length) from the state. A plain function `(state, env) => boolean` also works (data
 * files may hold functions; the state may not). Pure: never changes the state.
 *
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').Condition} condition
 * @param {import('./types.js').Env} [env] only where the caller has one (activities); `{ night }` is false without it
 * @throws {Error} on an unknown condition key, when `config.strict` (otherwise the condition is false)
 */
export function check(state, condition, env = {}) {
  if (condition == null) return true;
  if (typeof condition === 'function') return Boolean(condition(state, env));
  if (typeof condition === 'boolean') return condition;
  if (typeof condition !== 'object') return false;
  const known = conditionTable();
  const hasPath = own(condition, 'path') !== undefined;
  for (const key of Object.keys(condition)) {
    if (key === 'path') {
      const rule = Object.fromEntries(Object.entries(condition).filter(([k]) => COMPARATORS.has(k)));
      const value = readPath(state, condition.path);
      if (!(Object.keys(rule).length ? compare(value ?? null, rule) : Boolean(value))) return false;
      continue;
    }
    if (COMPARATORS.has(key) && hasPath) continue;
    const entry = known.get(key);
    if (!entry) {
      if (config.strict) throw new Error(`Unknown condition "${key}"`);
      return false;
    }
    if (!entry.value(state, condition[key], env)) return false;
  }
  return true;
}
