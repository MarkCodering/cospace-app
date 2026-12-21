// Places: where the founder is, what can be done there, and the `venue/do`
// action that runs an activity and charges what it costs. Activities are
// declared by the systems that own the mechanics (`venueActivities` exports);
// this file only collects and runs them. (Getting from place to place is
// `travel/arrive`, handled by the engine.) Owns `state.location`.

import { ACTIVITY_GROUPS, HOME_SPOTS, UNLOCKS } from '../constants.js';
import { venue as venueDef } from '../data/venues.js';
import { activities } from '../registry.js';
import { config, happen, fail, num } from '../kit.js';
import { money } from '../format.js';
import * as finance from './finance.js';
import * as founder from './founder.js';

export const id = 'venues';

export const TUNING = {
  /** Activity groups that also exist as a phone call, and the stage from which they do (G.4). */
  call: { groups: ['meet', 'deal', 'recruit'], fromStage: UNLOCKS.calls ?? 3 },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.location = { at: 'home', visited: { home: true }, debt: 0, last: {} };
}

export function migrate(state) {
  state.location ??= { at: 'home', visited: { home: true }, debt: 0, last: {} };
  state.location.last ??= {};
  state.location.visited ??= { home: true };
  state.location.debt = num(state.location.debt);
  if (!venueDef(state.location.at)) state.location.at = 'home';
}

export const happenings = ['venue.did'];

// ---------------------------------------------------------------- readers ---

/** Weeks since an activity was last done, anywhere (a large number when never). Every activity is marked when it runs. */
export function weeksSince(state, activityId) {
  const last = state.location.last[activityId];
  return last == null ? 999 : state.week - last;
}

/** Record that an activity was done this week (`venue/do` does it by itself; an action that does the same thing by phone calls this). */
export function mark(state, activityId) {
  state.location.last[activityId] = state.week;
}

/** Does this activity have a phone version right now? */
function callable(state, activity) {
  return activity.call !== false && TUNING.call.groups.includes(activity.group) && (state.company?.stage ?? 0) >= TUNING.call.fromStage;
}

/** Under strict mode a description that would not fit ActivityView is a programming error. */
function checkDescription(activity, d) {
  const wrong = (what) => {
    throw new Error(`Activity "${activity.id}": describe() returned ${what}`);
  };
  if (typeof d.label !== 'string' || !d.label) wrong('no label');
  if (d.gain != null && (typeof d.gain !== 'object' || Array.isArray(d.gain))) wrong('a gain that is not an object ({ energy?, stress?, text? })');
  if (d.cost != null && typeof d.cost !== 'object') wrong('a cost that is not an object ({ energy?, cash?, personal? })');
  if (d.options != null && !Array.isArray(d.options)) wrong('options that are not a list');
  for (const o of d.options ?? []) {
    if (typeof o?.id !== 'string' || typeof o.label !== 'string') wrong('an option without an id and a label');
    if (typeof o.enabled !== 'boolean') wrong(`an option ("${o.id}") without enabled: true | false`);
  }
}

/** One activity as the interface shows it (see ActivityView in types.js). */
function view(state, activity, v, env, phone) {
  const d = activity.describe(state, v, env) ?? {};
  if (config.strict) checkDescription(activity, d);
  const cost = { energy: Math.max(0, num(d.cost?.energy)), cash: Math.max(0, Math.round(num(d.cost?.cash))), personal: Math.max(0, Math.round(num(d.cost?.personal))) };
  let enabled = d.enabled !== false;
  let reason = d.reason;
  const closed = !phone && v.night && !env.night ? 'Opens after dark.' : null;
  const away = founder.unavailable(state);
  if (closed) [enabled, reason] = [false, closed];
  else if (enabled && away) [enabled, reason] = [false, away];
  else if (enabled && cost.cash > 0 && !finance.canAfford(state, cost.cash)) [enabled, reason] = [false, `The company cannot afford ${money(cost.cash)}.`];
  else if (enabled && cost.personal > state.founder.cash) [enabled, reason] = [false, `You cannot afford ${money(cost.personal)} yourself.`];
  // Too little energy never blocks (G.5): the founder pushes through and pays in stress.
  const short = Math.max(0, cost.energy - state.founder.energy);
  const out = {
    tone: 'neutral',
    hint: '',
    badge: undefined,
    ...d,
    id: activity.id,
    venue: v.id,
    group: activity.group,
    spot: v.home ? activity.spot : undefined,
    cost,
    enabled,
    reason: enabled ? undefined : reason ?? 'Not available right now.',
    pushThrough: enabled && short > 0 ? short : undefined,
    call: callable(state, activity) || undefined,
  };
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  // Options are copied without their undefined fields, so `'reason' in option` means what it says.
  if (out.options) out.options = out.options.map((o) => Object.fromEntries(Object.entries(o).filter(([, value]) => value !== undefined)));
  return out;
}

/**
 * What can be done at a venue right now, in registry order. Each entry (ActivityView):
 * `{ id, venue, group, spot?, label, hint, cost: { energy, cash, personal }, enabled, reason?,
 * tone, badge?, options?, needsOption?, gain?, pushThrough?, call? }`. An activity with `options`
 * either has a default (the first enabled one; `venue/do` fills it into `payload.option` before
 * `run` sees it) or says `needsOption: true`: `venue/do` is then refused without `payload.option`. A venue that only opens at night lists
 * its activities disabled during the day. Pure: nothing shown here is rolled here.
 *
 * @param {import('../types.js').GameState} state
 * @param {string} venueId
 * @param {import('../types.js').Env} [env] `{ night, guests }`
 * @returns {import('../types.js').ActivityView[]}
 */
export function activitiesAt(state, venueId, env = {}) {
  const v = venueDef(venueId);
  if (!v || !state.company || state.mode !== 'play') return [];
  if (v.minStage && state.company.stage < v.minStage) return [];
  env ??= {};
  const out = [];
  for (const { value: activity } of activities().values()) {
    if (!activity.where(state, v, env)) continue;
    out.push(view(state, activity, v, env, false));
  }
  return out;
}

/**
 * Activities that can be done by phone right now, wherever the founder is: every activity of
 * group meet, deal or recruit (from stage 3), at each venue where it is offered. Same shape as
 * `activitiesAt`; run one with `venue/call`. A call never earns more than a pass.
 */
export function callsAvailable(state) {
  if (!state.company || state.mode !== 'play') return [];
  const out = [];
  for (const { value: activity } of activities().values()) {
    if (!callable(state, activity)) continue;
    for (const venueId of Object.keys(state.location.visited)) {
      const v = venueDef(venueId);
      if (v && activity.where(state, v, {})) out.push(view(state, activity, v, {}, true));
    }
  }
  return out;
}

export const selectors = {
  /** See venues.callsAvailable. */
  callsAvailable,
};

// ---------------------------------------------------------------- actions ---

/** Check the declared shape of every activity once (in strict mode a mistake throws at the first use). */
function checkShapes() {
  if (!config.strict || checkShapes.done) return;
  checkShapes.done = true;
  for (const { value: a, owner } of activities().values()) {
    if (!ACTIVITY_GROUPS.includes(a.group)) throw new Error(`${owner}: the activity "${a.id}" needs a group (one of ${ACTIVITY_GROUPS.join(', ')})`);
    if (a.spot != null && !HOME_SPOTS.includes(a.spot)) throw new Error(`${owner}: the activity "${a.id}" has an unknown spot "${a.spot}"`);
    for (const fn of ['where', 'describe', 'run']) if (typeof a[fn] !== 'function') throw new Error(`${owner}: the activity "${a.id}" needs ${fn}()`);
  }
}

function run(state, action, env, phone) {
  checkShapes();
  const v = venueDef(action.venue);
  if (!v) return fail('There is no such place in San Venturo Bay.');
  if (!phone && state.location.at !== v.id) return fail('You are not there.');
  if (typeof action.activity !== 'string') return fail('Do what, exactly?');
  const entry = activities().get(action.activity);
  if (!entry || !entry.value.where(state, v, env)) return fail(phone ? 'You cannot do that by phone.' : 'You cannot do that here.');
  const activity = entry.value;
  if (phone && !callable(state, activity)) return fail('That needs you there in person.');
  if (phone && !state.location.visited[v.id]) return fail('You have never been there: go once in person.');
  const shown = view(state, activity, v, env, phone);
  if (!shown.enabled) return fail(shown.reason);
  let payload = action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload) ? action.payload : {};
  if (shown.options) {
    let option = shown.options.find((o) => o.id === payload.option);
    if (payload.option != null && !option) return fail('That is not one of the options.');
    if (option && option.enabled === false) return fail(option.reason ?? 'That option is not available.');
    if (!option && shown.needsOption) return fail('Pick one of the options first.');
    if (!option) {
      // No choice made: the first option that is open is the default, here and nowhere else.
      option = shown.options.find((o) => o.enabled !== false);
      if (!option) return fail(shown.options[0]?.reason ?? 'None of the options is open right now.');
      payload = { ...payload, option: option.id };
    }
  }
  const result = activity.run(state, v, payload, phone ? { ...env, call: true } : env) ?? { ok: true };
  if (result.ok === false) return result;
  // The price on the label is charged here, once, after the activity went through.
  if (state.mode === 'play') {
    const short = Math.max(0, shown.cost.energy - state.founder.energy);
    founder.spendEnergy(state, Math.min(shown.cost.energy, state.founder.energy));
    if (short > 0) founder.addStress(state, short);
    if (shown.cost.cash > 0) finance.spend(state, shown.cost.cash, 'activity', { force: true });
    if (shown.cost.personal > 0) founder.spendPersonal(state, Math.min(shown.cost.personal, state.founder.cash));
  }
  // A duel started by phone is capped at a pass.
  if (phone && state.duel) {
    state.duel.call = true;
    state.duel.cap = 'pass';
  }
  mark(state, activity.id);
  happen(state, 'venue.did', { venue: v.id, activity: activity.id, group: activity.group, call: phone });
  return { ...result, ok: true, activity: activity.id, venue: v.id };
}

export const actions = {
  /** `venue/do { venue, activity, payload? }`: do one of `activitiesAt(state, venue, env)`; refused unless the founder is at `venue`. Options go in `payload.option`. */
  'venue/do': (state, action, env) => run(state, action, env ?? {}, false),
  /** `venue/call { venue, activity, payload? }`: the phone version of an activity of group meet, deal or recruit (`selectors.callsAvailable`). */
  'venue/call': (state, action, env) => run(state, action, env ?? {}, true),
};
