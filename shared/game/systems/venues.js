// Places: where the founder is, what can be done there, and the `venue/do`
// action that runs an activity and charges what it costs. Activities are
// declared by the systems (`venueActivities`); this file collects them.

import { venue as venueDef } from '../data/venues.js';
import { SYSTEMS } from '../registry.js';
import { clamp, happen, toast, fail, ok, num } from '../kit.js';
import { money } from '../format.js';
import { startDuel } from '../duel.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as scrutiny from './scrutiny.js';
import * as market from './market.js';
import * as team from './team.js';
import * as rivals from './rivals.js';

export const id = 'venues';

export const TUNING = {
  interview: { energy: 12, awareness: 4, hype: 3, cooldown: 3 },
  legal: { costWeeks: 2, scrutiny: -10 },
  court: { energy: 25, minLevel: 2, win: { pass: -18, strong: -28, legendary: -45 }, loseFineWeeks: 2 },
  lobby: { costWeeks: 3, scrutiny: -8, rep: 2, minStage: 5, slowLabWeeks: 6, cooldown: 12 },
  allHands: { energy: 10, morale: 4, cooldown: 4 },
  wire: [0.1, 0.5, 1],
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.location = { at: 'home', visited: { home: true }, last: {} };
}

export function migrate(state) {
  state.location ??= { at: 'home', visited: { home: true }, last: {} };
  state.location.last ??= {};
  if (!venueDef(state.location.at)) state.location.at = 'home';
}

// ---------------------------------------------------------------- readers ---

/** Weeks since a generic activity was last done (a large number when never). */
function since(state, activityId) {
  const last = state.location.last[activityId];
  return last == null ? 999 : state.week - last;
}

function mark(state, activityId) {
  state.location.last[activityId] = state.week;
}

/** Every activity declared by any system, in registry order. */
function allActivities() {
  const list = [];
  for (const sys of SYSTEMS) for (const activity of sys.venueActivities ?? []) list.push(activity);
  return list;
}

/**
 * What can be done at a venue right now. Each entry is the activity's `describe()` with the
 * defaults filled in, its id, and whether the founder can pay for it:
 * `{ id, venue, label, hint, cost: { energy, cash }, gain?, enabled, reason?, tone, badge?, spot?, options? }`.
 * A venue that only opens at night lists its activities disabled during the day.
 *
 * @param {import('../types.js').GameState} state
 * @param {string} venueId
 * @param {import('../types.js').Env} [env] `{ night }`
 * @returns {import('../types.js').ActivityView[]}
 */
export function activitiesAt(state, venueId, env = {}) {
  const v = venueDef(venueId);
  if (!v || !state.company || state.mode !== 'play') return [];
  const closed = v.night && !env.night ? 'Opens after dark.' : null;
  const away = founder.unavailable(state);
  const out = [];
  for (const activity of allActivities()) {
    if (!activity.where(state, v, env)) continue;
    const d = activity.describe(state, v, env) ?? {};
    const cost = { energy: Math.max(0, num(d.cost?.energy)), cash: Math.max(0, Math.round(num(d.cost?.cash))) };
    let enabled = d.enabled !== false;
    let reason = d.reason;
    if (closed) [enabled, reason] = [false, closed];
    else if (enabled && away) [enabled, reason] = [false, away];
    else if (enabled && state.founder.energy < cost.energy) [enabled, reason] = [false, `You are too tired for that (${cost.energy} energy).`];
    else if (enabled && cost.cash > 0 && !finance.canAfford(state, cost.cash)) [enabled, reason] = [false, `The company cannot afford ${money(cost.cash)}.`];
    out.push({ tone: 'neutral', hint: '', ...d, id: activity.id, venue: v.id, cost, enabled, reason: enabled ? undefined : reason ?? 'Not available right now.' });
  }
  return out;
}

// ---------------------------------------------------------------- actions ---

function arrive(state, action) {
  const v = venueDef(action.to);
  if (!v) return fail('There is no such place in San Venturo Bay.');
  const loc = state.location;
  loc.at = v.id;
  const first = !loc.visited[v.id];
  loc.visited[v.id] = true;
  happen(state, 'travel.arrived', { venue: v.id, first });
  return ok({ at: v.id, first });
}

function doActivity(state, action, env) {
  const v = venueDef(state.location.at);
  if (!v) return fail('You are nowhere in particular.');
  if (typeof action.activity !== 'string') return fail('Do what, exactly?');
  const view = activitiesAt(state, v.id, env).find((a) => a.id === action.activity);
  if (!view) return fail('You cannot do that here.');
  if (!view.enabled) return fail(view.reason);
  if (view.options && action.option != null) {
    const option = view.options.find((o) => o.id === action.option);
    if (!option) return fail('That is not one of the options.');
    if (option.enabled === false) return fail(option.reason ?? 'That option is not available.');
  }
  const activity = allActivities().find((a) => a.id === action.activity);
  const result = activity.run(state, v, action, env) ?? { ok: true };
  if (result.ok === false) return result;
  // The price on the label is charged here, once, after the activity went through.
  if (state.mode === 'play') {
    founder.spendEnergy(state, Math.min(view.cost.energy, state.founder.energy));
    if (view.cost.cash > 0) finance.spend(state, view.cost.cash, 'activity', { force: true });
  }
  happen(state, 'venue.did', { venue: v.id, activity: activity.id });
  return { ...result, ok: true, activity: activity.id, venue: v.id };
}

export const actions = {
  /** `travel/arrive { to }`: the founder is now at venue `to` (the client decides how long the trip took). */
  'travel/arrive': arrive,
  /** `venue/do { activity, option?, ... }`: do one of `activitiesAt(state, here)`. */
  'venue/do': doActivity,
};

// ------------------------------------------------------------------ duels ---

export const duelHandlers = {
  /** A hearing at the courthouse. */
  'venues/court': (state, duel, result) => {
    const C = TUNING.court;
    if (result.shady) scrutiny.addScrutiny(state, 10 * result.shady, 'bluff');
    if (result.grade === 'fail') {
      const fine = Math.round(finance.weekOfMoney(state) * C.loseFineWeeks);
      finance.spend(state, fine, 'fines', { force: true });
      return { text: `The judge is unmoved. The company is fined ${money(fine)}.` };
    }
    scrutiny.addScrutiny(state, C.win[result.grade]);
    founder.gainXp(state, 'grit', 8);
    return { text: 'The judge finds most of it without merit. The pressure eases.' };
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'venues/interview',
    where: (state, v) => v.type === 'media',
    describe: (state) => {
      const I = TUNING.interview;
      const launched = state.company.product.launched;
      const recent = since(state, 'venues/interview') < I.cooldown;
      return {
        label: 'Give an interview',
        hint: 'Awareness and a little hype, if you are charming.',
        cost: { energy: I.energy, cash: 0 },
        enabled: launched && !recent,
        reason: !launched ? 'They only cover launched products.' : recent ? 'They ran a piece on you a moment ago.' : undefined,
        tone: 'good',
      };
    },
    run: (state) => {
      const I = TUNING.interview;
      const charm = 0.6 + founder.stat(state, 'charisma') * 0.1;
      mark(state, 'venues/interview');
      market.addAwareness(state, I.awareness * charm);
      market.addHype(state, I.hype * charm);
      founder.gainXp(state, 'charisma', 5);
      return ok();
    },
  },
  {
    id: 'venues/legal',
    where: (state, v) => v.type === 'law',
    describe: (state) => {
      const cost = Math.round(finance.weekOfMoney(state) * TUNING.legal.costWeeks);
      const watched = state.company.scrutiny.value > 0;
      return { label: 'Retain counsel', hint: 'Expensive people make some of the scrutiny go away.', cost: { energy: 5, cash: cost }, enabled: watched, reason: watched ? undefined : 'You have nothing to defend. Enjoy it.', tone: 'neutral' };
    },
    run: (state) => {
      scrutiny.addScrutiny(state, TUNING.legal.scrutiny);
      return ok();
    },
  },
  {
    id: 'venues/court',
    where: (state, v) => v.type === 'court',
    describe: (state) => {
      const C = TUNING.court;
      const level = scrutiny.level(state).level;
      return { label: 'Fight it in court', hint: 'A hearing. Win and the scrutiny drops sharply; lose and you are fined.', cost: { energy: C.energy, cash: 0 }, enabled: level >= C.minLevel, reason: level >= C.minLevel ? undefined : 'Nobody has brought a case against you.', tone: 'warn' };
    },
    run: (state, v) =>
      startDuel(state, {
        kind: 'court',
        handler: 'venues/court',
        title: 'The hearing',
        venue: v.id,
        opponent: { id: 'judge', name: 'Judge Abernathy-Okoro', role: 'Bay County Courthouse', portrait: 4, tastes: { growth: 0.2, revenue: 0.6, pmf: 1, hype: 0.1, team: 1.4, vision: 0.8 }, toughness: clamp(4 + scrutiny.level(state).level, 4, 9), patience: 5 },
        stakes: 'The case against the company',
        context: {},
      }),
  },
  {
    id: 'venues/lobby',
    where: (state, v) => v.type === 'cityhall',
    describe: (state) => {
      const L = TUNING.lobby;
      const cost = Math.round(finance.weekOfMoney(state) * L.costWeeks);
      const open = state.company.stage >= L.minStage;
      const recent = since(state, 'venues/lobby') < L.cooldown;
      return {
        label: 'Lobby the council',
        hint: 'Friendlier rules for you; closer attention for the lab that is furthest ahead.',
        cost: { energy: 10, cash: cost },
        enabled: open && !recent,
        reason: !open ? 'The council takes meetings with unicorns.' : recent ? 'The council has heard enough from you this quarter.' : undefined,
        tone: 'neutral',
      };
    },
    run: (state) => {
      const L = TUNING.lobby;
      mark(state, 'venues/lobby');
      scrutiny.addScrutiny(state, L.scrutiny);
      scrutiny.changeRep(state, 'industry', L.rep);
      const leader = rivals.leadingLab(state);
      if (leader) rivals.slowLab(state, leader.id, L.slowLabWeeks);
      return ok();
    },
  },
  {
    id: 'venues/wire',
    where: (state, v) => v.type === 'bank',
    describe: (state) => {
      const cash = state.founder.cash;
      return {
        label: 'Wire your own money to the company',
        hint: 'A gift from you to the cap table. It does not come back.',
        cost: { energy: 0, cash: 0 },
        enabled: cash >= 100,
        reason: cash >= 100 ? undefined : 'Your own account is nearly empty.',
        tone: 'neutral',
        options: TUNING.wire.map((f) => ({ id: String(f), label: f === 1 ? 'All of it' : `${Math.round(f * 100)}%`, hint: money(cash * f), enabled: cash * f >= 100 })),
      };
    },
    run: (state, v, payload) => {
      const fraction = TUNING.wire.includes(Number(payload.option)) ? Number(payload.option) : TUNING.wire[0];
      const amount = Math.floor(state.founder.cash * fraction);
      if (!(amount > 0) || !founder.spendPersonal(state, amount)) return fail('There is nothing to wire.');
      finance.earn(state, amount, 'income');
      toast(state, `You wired ${money(amount)} to ${state.company.name}.`, 'info');
      return ok({ amount });
    },
  },
  {
    id: 'venues/allHands',
    where: (state, v) => v.id === state.company.hq && team.staffCount(state) >= 1,
    describe: (state) => {
      const A = TUNING.allHands;
      const recent = since(state, 'venues/allHands') < A.cooldown;
      return { label: 'Hold an all-hands', hint: 'Stand on a chair and say where this is going.', cost: { energy: A.energy, cash: 0 }, enabled: !recent, reason: recent ? 'You just held one. Let people work.' : undefined, tone: 'good', spot: 'board' };
    },
    run: (state) => {
      mark(state, 'venues/allHands');
      team.changeMorale(state, TUNING.allHands.morale + founder.stat(state, 'charisma') * 0.4);
      founder.gainXp(state, 'charisma', 3);
      return ok();
    },
  },
];
