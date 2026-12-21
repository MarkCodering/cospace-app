// A scripted player. It founds a company when there is none, answers every
// pending decision and duel, and each week lets every system take its own
// steps, so a whole career can run unattended: in tests, in balance runs and
// from the browser's dev tools.
//
// This file is only the runner. What the bot does lives with the system that
// owns it: a system exports
//
//   export const bot = {
//     competent(state, api) {…}, passive(state, api) {…},      // one step per week, per policy
//     reckless(state, api) {…},  bootstrap(state, api) {…},
//     spare(state, api) {…},                                   // every policy but 'passive', after the others
//     answers: { 'handler/key': (state, modal, policy) => choiceId },
//   };
//
// with `api = { act(action), go(venue, activity, option?), view(venue, activity), env, policy }`.
// The steps run in registry order. Nothing here knows a system by name.

import { act as engineAct, tick as engineTick, drainOutbox } from './engine.js';
import { POLICIES, INDUSTRIES, DEFAULTS } from './constants.js';
import { SYSTEMS } from './registry.js';
import { suggestMove } from './duel.js';
import { activitiesAt } from './systems/venues.js';

export { POLICIES };

/** How each policy spreads the founder's stat points at creation. */
export const TUNING = {
  stats: {
    competent: { vision: 3, hustle: 4, charisma: 3, tech: 3, grit: 2 },
    passive: { vision: 3, hustle: 3, charisma: 3, tech: 3, grit: 3 },
    reckless: { vision: 5, hustle: 2, charisma: 5, tech: 2, grit: 1 },
    bootstrap: { vision: 2, hustle: 5, charisma: 2, tech: 4, grit: 2 },
  },
  /** Decisions and duel rounds answered in one go before the runner gives up on a week. */
  settleGuard: 60,
};

/**
 * Play a career forward, in place.
 *
 * @param {import('./types.js').GameState} state the live state (in mode 'create' the bot founds a company first)
 * @param {object} [options]
 * @param {number} [options.weeks] how many weeks of game time to play at most (default 480)
 * @param {import('./types.js').Policy} [options.policy] 'competent' (default) | 'passive' | 'reckless' | 'bootstrap'
 * @param {import('./types.js').Env} [options.env] passed with every action (`{ night, guests, dev }`)
 * @returns {{ weeks: number, ended: boolean, week: number, stage: number, ending: string|null, policy: string,
 *   reason: 'weeks'|'ended'|'stuck', actions: number, refused: number }}
 *   `weeks`: game weeks that passed (trips and rests count); `ended`: the career is over
 */
export function play(state, { weeks = 480, policy = 'competent', env = {} } = {}) {
  if (!POLICIES.includes(policy)) policy = 'competent';
  weeks = Math.max(0, Math.trunc(Number(weeks) || 0));
  const run = { actions: 0, refused: 0, skipped: new Set() };
  const api = {
    env,
    policy,
    /** Dispatch one action; returns its result (`{ ok: false, error }` when refused). */
    act(action) {
      const result = engineAct(state, action, env) ?? { ok: true };
      run.actions += 1;
      if (result.ok === false) run.refused += 1;
      return result;
    },
    /** One activity of a venue as `activitiesAt` shows it right now (null when it is not offered there). */
    view(venueId, activityId) {
      return activitiesAt(state, venueId, env).find((a) => a.id === activityId) ?? null;
    },
    /** Go to a venue (when not there) and do an activity. Returns the result of `venue/do`, or a refusal. */
    go(venueId, activityId, option) {
      if (state.mode !== 'play' || state.duel) return { ok: false, error: 'Busy.' };
      // Look before travelling: a trip costs weeks.
      const before = api.view(venueId, activityId);
      if (!before || !before.enabled) return { ok: false, error: before?.reason ?? 'Not available.' };
      if (option != null && before.options?.find((o) => o.id === option)?.enabled === false) return { ok: false, error: 'Option not available.' };
      if (state.location.at !== venueId) {
        const trip = api.act({ type: 'travel/arrive', venue: venueId, by: 'drive' });
        if (trip.ok === false) return trip;
        if (state.mode !== 'play' || state.duel) return { ok: false, error: 'Interrupted on the way.' };
      }
      return api.act({ type: 'venue/do', venue: venueId, activity: activityId, payload: option == null ? {} : { option } });
    },
  };

  const from = state.week;
  let reason = 'weeks';
  if (state.mode === 'create') found(state, api);
  while (state.week - from < weeks) {
    if (state.mode !== 'play') break;
    settle(state, api, run);
    // A passive founder only answers what is put in front of them: no `spare` steps.
    for (const step of policy === 'passive' ? [policy] : [policy, 'spare']) {
      for (const sys of SYSTEMS) {
        if (state.mode !== 'play') break;
        const fn = sys.bot?.[step];
        if (typeof fn !== 'function') continue;
        fn(state, api);
        if (state.duel || state.events.pending.some((m) => m.blocking)) settle(state, api, run);
      }
    }
    settle(state, api, run);
    if (state.mode !== 'play') break;
    const before = state.week;
    engineTick(state);
    drainOutbox(state);
    if (state.week === before && state.mode === 'play') {
      reason = 'stuck';
      break;
    }
  }
  drainOutbox(state);
  const ended = state.mode === 'ended';
  if (ended) reason = 'ended';
  return { weeks: state.week - from, ended, week: state.week, stage: state.company?.stage ?? 0, ending: state.ending?.id ?? null, policy, reason, actions: run.actions, refused: run.refused };
}

/** Found a company when the career has none yet. */
function found(state, api) {
  const industry = api.policy === 'competent' ? DEFAULTS.industry : INDUSTRIES[state.seed % INDUSTRIES.length];
  return api.act({ type: 'create/company', industry, name: `Bot ${industry} Co`, tagline: 'Run by a script', background: DEFAULTS.background, stats: TUNING.stats[api.policy] });
}

/** The answer a system gives for one of its modals, or a default by tone. */
function pickChoice(state, modal, policy) {
  const open = modal.choices.filter((c) => !c.disabled);
  for (const sys of SYSTEMS) {
    const answer = sys.bot?.answers && Object.hasOwn(sys.bot.answers, modal.handler) ? sys.bot.answers[modal.handler] : null;
    if (!answer) continue;
    const choice = answer(state, modal, policy);
    if (open.some((c) => c.id === choice)) return choice;
  }
  if (policy === 'passive') return (open.at(-1) ?? modal.choices.at(-1)).id;
  if (policy === 'reckless') return (open.find((c) => c.tone === 'bad' || c.tone === 'warn') ?? open[0] ?? modal.choices[0]).id;
  return (open.find((c) => c.tone === 'good') ?? open.find((c) => c.tone !== 'bad' && c.tone !== 'warn') ?? open[0] ?? modal.choices[0]).id;
}

/** Answer every waiting decision and play any duel to its end. */
function settle(state, api, run) {
  for (let guard = 0; guard < TUNING.settleGuard; guard++) {
    if (state.mode !== 'play') return;
    if (state.duel) {
      const move = suggestMove(state, api.policy);
      const result = move ? api.act({ type: 'duel/move', ...move }) : api.act({ type: 'duel/abandon' });
      if (result.ok === false) api.act({ type: 'duel/abandon' });
      continue;
    }
    const modal = state.events.pending.find((m) => !run.skipped.has(m.id));
    if (!modal) return;
    const choice = pickChoice(state, modal, api.policy);
    if (api.act({ type: 'event/choose', id: modal.id, choice }).ok !== false) continue;
    // Try the others once; a modal that refuses everything is left for its expiry.
    const other = modal.choices.find((c) => !c.disabled && c.id !== choice && api.act({ type: 'event/choose', id: modal.id, choice: c.id }).ok !== false);
    if (!other) run.skipped.add(modal.id);
  }
}
