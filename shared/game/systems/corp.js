// Corporate moves of a big company: buying smaller ones, lobbying City Hall,
// expanding into new regions and filing patents. Owns `company.corp`.
//
// This is the foundation's simple version of G.12 (the ops-and-corp builder
// deepens it and moves the tables below into data/corp.js): what is final is
// the slice shape, the four actions, the activity ids and the reader names.

import { CAPS } from '../constants.js';
import { feature as featureDef } from '../data/features.js';
import { happen, toast, fail, ok, uid, own, pick, chance } from '../kit.js';
import { money } from '../format.js';
import * as finance from './finance.js';
import * as market from './market.js';
import * as team from './team.js';
import * as scrutiny from './scrutiny.js';
import * as lab from './lab.js';
import * as venues from './venues.js';

export const id = 'corp';

export const TUNING = {
  minStage: 5,
  /** Small companies that come up for sale. */
  targets: { max: 3, chancePerWeek: 0.08, weeks: 16, arrMultiple: 6, customersShare: [0.03, 0.08], morale: -3, scrutiny: 5 },
  names: ['Tinybird Labs', 'Quokka Systems', 'Paper Crane', 'Lumen & Sons', 'Oddjob', 'Half Moon Data', 'Pocket Giant', 'Second Draft'],
  /** Lobbying issues: what it costs (weeks of the company's money) and what it moves. */
  issues: {
    privacy: { name: 'Privacy rules', costWeeks: 3, scrutiny: -8, rep: 2 },
    antitrust: { name: 'Antitrust review', costWeeks: 4, scrutiny: -12, rep: 0 },
    labor: { name: 'Labour rules', costWeeks: 3, scrutiny: -5, rep: 1, morale: -2 },
    ai: { name: 'AI oversight', costWeeks: 3, scrutiny: -6, rep: 2, slowRivalWeeks: 6 },
  },
  lobbyCooldown: 12,
  /** Regions to expand into: one-off cost (weeks of money), market size and running cost. */
  regions: {
    east: { name: 'The East Coast', costWeeks: 10, tam: 0.35, opex: 0.06 },
    europe: { name: 'Europe', costWeeks: 14, tam: 0.5, opex: 0.08 },
    asia: { name: 'Asia-Pacific', costWeeks: 18, tam: 0.8, opex: 0.1 },
  },
  patent: { costWeeks: 2, minStage: 2, max: 12 },
};

// -------------------------------------------------------------- lifecycle ---

const fresh = () => ({ targets: [], acquisitions: [], lobbied: {}, regions: [], patents: [] });

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  state.company.corp = fresh();
}

export function migrate(state) {
  if (state.company) state.company.corp = { ...fresh(), ...(state.company.corp ?? {}) };
}

export function tick(state) {
  const c = state.company;
  const corp = c.corp;
  const T = TUNING.targets;
  corp.targets = corp.targets.filter((t) => t.untilWeek > state.week);
  if (c.stage >= TUNING.minStage && corp.targets.length < T.max && chance(state, T.chancePerWeek)) {
    const share = T.customersShare[0] + (T.customersShare[1] - T.customersShare[0]) * ((state.week % 7) / 6);
    const customers = Math.max(50, Math.round(c.market.customers * share));
    const price = Math.max(250_000, Math.round(customers * (market.mrr(state) / Math.max(1, c.market.customers)) * 12 * T.arrMultiple));
    corp.targets.push({ id: uid(state, 'tgt'), name: pick(state, TUNING.names), customers, price, untilWeek: state.week + T.weeks });
  }
}

export const happenings = ['corp.acquired', 'corp.lobbied', 'corp.expanded', 'patent.filed'];

// ---------------------------------------------------------------- readers ---

/** Extra market size from the regions the company is in (market multiplies its TAM by 1 + this). */
export function tamBonus(state) {
  return (state.company?.corp?.regions ?? []).reduce((sum, r) => sum + (TUNING.regions[r]?.tam ?? 0), 0);
}

/** Extra running cost of the regions, as a share of payroll (finance adds it to `other`). */
export function opexShare(state) {
  return (state.company?.corp?.regions ?? []).reduce((sum, r) => sum + (TUNING.regions[r]?.opex ?? 0), 0);
}

/** Is this feature protected by a patent of the company? */
export function isPatented(state, featureId) {
  return Boolean(state.company?.corp?.patents.some((p) => p.feature === featureId));
}

/**
 * The corporate screen: `{ open, targets: [{ id, name, customers, price, untilWeek, enabled, reason }],
 * issues: [{ id, name, cost, enabled, reason }], regions: [{ id, name, cost, entered, enabled, reason }],
 * acquisitions, patents }`.
 */
export function corpView(state) {
  const c = state.company;
  const open = c.stage >= TUNING.minStage;
  const week = finance.weekOfMoney(state);
  const gate = open ? undefined : 'Corporate moves open at the Unicorn stage.';
  const can = (cost) => (!open ? gate : finance.canAfford(state, cost) ? undefined : `That costs ${money(cost)}.`);
  const cool = venues.weeksSince(state, 'corp/lobby') < TUNING.lobbyCooldown ? 'The council has heard enough from you this quarter.' : undefined;
  return {
    open,
    targets: c.corp.targets.map((t) => ({ ...t, enabled: !can(t.price), reason: can(t.price) })),
    issues: Object.entries(TUNING.issues).map(([key, def]) => {
      const cost = Math.round(week * def.costWeeks);
      const reason = can(cost) ?? cool;
      return { id: key, name: def.name, cost, enabled: !reason, reason };
    }),
    regions: Object.entries(TUNING.regions).map(([key, def]) => {
      const cost = Math.round(week * def.costWeeks);
      const entered = c.corp.regions.includes(key);
      const reason = entered ? 'You are already there.' : can(cost);
      return { id: key, name: def.name, cost, entered, enabled: !reason, reason };
    }),
    acquisitions: c.corp.acquisitions.map((a) => ({ ...a })),
    patents: c.corp.patents.map((p) => ({ ...p })),
  };
}

export const selectors = {
  /** See corp.corpView. */
  corp: (state) => (state.company ? corpView(state) : { open: false, targets: [], issues: [], regions: [], acquisitions: [], patents: [] }),
};

// ---------------------------------------------------------------- actions ---

/** `corp/acquire { target }`: buy one of the companies for sale (`selectors.corp(state).targets`). */
function acquire(state, action) {
  const view = corpView(state).targets.find((t) => t.id === action.target);
  if (!view) return fail('That company is not for sale.');
  if (!view.enabled) return fail(view.reason);
  const corp = state.company.corp;
  const T = TUNING.targets;
  finance.spend(state, view.price, 'other', { force: true });
  corp.targets = corp.targets.filter((t) => t.id !== view.id);
  market.addCustomers(state, view.customers);
  team.changeMorale(state, T.morale);
  scrutiny.addScrutiny(state, T.scrutiny, 'acquisition');
  corp.acquisitions.push({ name: view.name, price: view.price, customers: view.customers, week: state.week });
  if (corp.acquisitions.length > CAPS.facilities) corp.acquisitions.shift();
  happen(state, 'corp.acquired', { name: view.name, price: view.price, customers: view.customers });
  toast(state, `${state.company.name} acquires ${view.name} for ${money(view.price)}.`, 'good');
  return ok({ name: view.name, price: view.price });
}

/** `corp/lobby { issue }`: pay for friendlier rules (also the City Hall activity `corp/lobby`). */
function lobby(state, action) {
  const def = own(TUNING.issues, action.issue);
  if (!def) return fail('That is not something the council is deciding.');
  const view = corpView(state).issues.find((i) => i.id === action.issue);
  if (!view.enabled) return fail(view.reason);
  finance.spend(state, view.cost, 'legal', { force: true });
  venues.mark(state, 'corp/lobby');
  scrutiny.addScrutiny(state, def.scrutiny, 'lobbying');
  if (def.rep) scrutiny.changeRep(state, 'industry', def.rep);
  if (def.morale) team.changeMorale(state, def.morale);
  if (def.slowRivalWeeks) {
    const leader = lab.leadingRival(state);
    if (leader) lab.slowRival(state, leader.id, def.slowRivalWeeks);
  }
  state.company.corp.lobbied[action.issue] = (state.company.corp.lobbied[action.issue] ?? 0) + 1;
  happen(state, 'corp.lobbied', { issue: action.issue });
  return ok({ issue: action.issue, cost: view.cost });
}

/** `corp/expand { region }`: open a region (more market, more running cost). */
function expand(state, action) {
  const def = own(TUNING.regions, action.region);
  if (!def) return fail('That is not a region you can expand into.');
  const view = corpView(state).regions.find((r) => r.id === action.region);
  if (!view.enabled) return fail(view.reason);
  finance.spend(state, view.cost, 'other', { force: true });
  state.company.corp.regions.push(action.region);
  happen(state, 'corp.expanded', { region: action.region, regionName: def.name });
  toast(state, `${state.company.name} opens in ${def.name}.`, 'good');
  return ok({ region: action.region, cost: view.cost });
}

/** Why a patent cannot be filed for this feature, or null. */
function patentRefusal(state, featureId) {
  const c = state.company;
  const P = TUNING.patent;
  if (c.stage < P.minStage) return 'Lawyers do not make garage calls.';
  if (typeof featureId !== 'string' || !featureDef(c.industry, featureId) || !(c.product.features[featureId] > 0)) return 'You can only patent something you have built.';
  if (isPatented(state, featureId)) return 'That is already patented.';
  if (c.corp.patents.length >= P.max) return 'Your patent folder is full.';
  const cost = Math.round(finance.weekOfMoney(state) * P.costWeeks);
  if (!finance.canAfford(state, cost)) return `Filing costs ${money(cost)}.`;
  return null;
}

/** `legal/filePatent { feature }`: protect a built feature (rivals copy it more slowly). */
function filePatent(state, action) {
  const no = patentRefusal(state, action.feature);
  if (no) return fail(no);
  const cost = Math.round(finance.weekOfMoney(state) * TUNING.patent.costWeeks);
  finance.spend(state, cost, 'legal', { force: true });
  state.company.corp.patents.push({ feature: action.feature, week: state.week });
  happen(state, 'patent.filed', { feature: action.feature });
  toast(state, 'Patent filed. The lawyers send a framed copy and an invoice.', 'info');
  return ok({ feature: action.feature, cost });
}

export const actions = {
  /** `corp/acquire { target }`: buy one of `selectors.corp(state).targets` (its customers join yours). Result: `{ name, price }`. */
  'corp/acquire': acquire,
  /** `corp/lobby { issue }`: 'privacy' | 'antitrust' | 'labor' | 'ai' (`selectors.corp(state).issues`). Lowers scrutiny; costs money. Result: `{ issue, cost }`. */
  'corp/lobby': lobby,
  /** `corp/expand { region }`: 'east' | 'europe' | 'asia' (`selectors.corp(state).regions`): a bigger market, a bigger running cost. Result: `{ region, cost }`. */
  'corp/expand': expand,
  /** `legal/filePatent { feature }`: a built feature id; a patent blunts feature races. Result: `{ feature, cost }`. */
  'legal/filePatent': filePatent,
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'corp/lobby',
    group: 'civic',
    where: (state, v) => v.type === 'cityhall',
    describe: (state) => {
      const issues = corpView(state).issues;
      const any = issues.some((i) => i.enabled);
      return {
        label: 'Lobby the council',
        hint: 'Friendlier rules for you; closer attention for the lab that is furthest ahead.',
        cost: { energy: 10, cash: 0 },
        enabled: any,
        reason: any ? undefined : issues[0].reason,
        options: issues.map((i) => ({ id: i.id, label: i.name, hint: money(i.cost), enabled: i.enabled, reason: i.reason })),
      };
    },
    run: (state, v, payload) => lobby(state, { issue: payload.option ?? 'privacy' }),
  },
  {
    id: 'legal/filePatent',
    group: 'company',
    where: (state, v) => v.type === 'law',
    describe: (state) => {
      const c = state.company;
      const built = Object.keys(c.product.features).filter((f) => c.product.features[f] > 0);
      const options = built.map((f) => {
        const no = patentRefusal(state, f);
        return { id: f, label: featureDef(c.industry, f)?.name ?? f, enabled: !no, reason: no ?? undefined };
      });
      const any = options.some((o) => o.enabled);
      return {
        label: 'File a patent',
        hint: 'Protect something you built. Rivals copy it more slowly.',
        cost: { energy: 5, cash: 0 },
        enabled: any,
        reason: any ? undefined : options[0]?.reason ?? 'You have nothing to patent yet.',
        needsOption: true,
        options,
      };
    },
    run: (state, v, payload) => filePatent(state, { feature: payload.option }),
  },
];

export const bot = {
  /** A reckless player buys whatever is for sale. */
  reckless(state, api) {
    const target = corpView(state).targets.find((t) => t.enabled && finance.canAfford(state, t.price * 3));
    if (target) api.act({ type: 'corp/acquire', target: target.id });
  },
};

