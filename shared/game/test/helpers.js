// Shared helpers for the simulation tests (not a test file itself). Tests import the barrel
// (`../index.js`), the bot (`../bot.js`) and this file, nothing else of the simulation.
import assert from 'node:assert/strict';
import { createGame, act, tick, drainOutbox, config, selectors } from '../index.js';

config.strict = true;

export const STATS = { vision: 3, hustle: 3, charisma: 3, tech: 3, grit: 3 };

/** A fresh career with a company founded through the creation form (week 0, stage 1, at home). */
export function newCompany(seed = 5, industry = 'saas', options = {}) {
  const state = createGame({ seed, ...options });
  const result = act(state, { type: 'create/company', industry, name: 'Test Co', tagline: 'Tested daily', background: 'dropout', stats: STATS });
  assert.equal(result.ok, true, result.error);
  drainOutbox(state);
  return state;
}

/** A healthy company at the start of `stage` (the debug action the client's quick start uses). */
export function atStage(stage, seed = 5, industry = 'saas', options = {}) {
  const state = createGame({ seed, ...options });
  must(state, { type: 'debug/start', stage, industry });
  drainOutbox(state);
  return state;
}

/** Dispatch and insist it worked. */
export function must(state, action, env) {
  const result = act(state, action, env);
  assert.equal(result.ok, true, `${action.type}: ${result.error}`);
  return result;
}

/** Dispatch and insist it was refused with a readable reason, leaving no trace at all. */
export function refused(state, action, env) {
  const before = JSON.stringify(state);
  const result = act(state, action, env);
  assert.equal(result.ok, false, `${action?.type} should be refused`);
  assert.ok(typeof result.error === 'string' && result.error.length > 3, 'a refusal carries a sentence');
  assert.equal(JSON.stringify(state), before, `${action?.type} was refused but changed the state`);
  return result;
}

/** Put the founder at a venue without the ride (debug), then do an activity there. */
export function goDo(state, venue, activity, payload, env) {
  if (state.location.at !== venue) must(state, { type: 'debug/set', path: 'location.at', value: venue });
  return act(state, { type: 'venue/do', venue, activity, payload }, env);
}

/** The view of one activity at a venue (undefined when it is not offered there). */
export function activityAt(state, venue, activity, env = {}) {
  return selectors.activitiesAt({ ...state, location: { ...state.location, at: venue } }, venue, env).find((a) => a.id === activity);
}

/** Answer the pending modal with this id (or the first pending one) with a choice (default: its first enabled choice). */
export function answer(state, modalId, choice) {
  const modal = state.events.pending.find((m) => (modalId ? m.id === modalId : m.pending !== false));
  assert.ok(modal, 'there is a modal to answer');
  const pick = choice ?? modal.choices.find((c) => !c.disabled)?.id;
  return must(state, { type: 'event/choose', id: modal.id, choice: pick });
}

/** Play a running duel to its end with the first offered move each turn. */
export function finishDuel(state, limit = 40) {
  for (let i = 0; i < limit && state.duel; i++) {
    const move = state.duel.hand.find((m) => m.id !== 'words') ?? state.duel.hand[0];
    must(state, { type: 'duel/move', move: move.id });
  }
  assert.equal(state.duel, null, 'the duel ended');
}

/** Advance `weeks` weeks (stops when the career ends). */
export function run(state, weeks) {
  for (let i = 0; i < weeks && state.mode === 'play'; i++) tick(state);
  return state;
}

/** Freeze a value all the way down (for purity tests) and return it. */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Every problem that would not survive JSON: undefined, NaN, Infinity, -0, functions, class instances. */
export function jsonProblems(value, path = 'state', out = []) {
  if (out.length > 20) return out;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return out;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} = ${value}`);
    else if (Object.is(value, -0)) out.push(`${path} = -0`);
    return out;
  }
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    out.push(`${path} is ${typeof value}`);
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => jsonProblems(item, `${path}[${i}]`, out));
    return out;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) {
    out.push(`${path} is not a plain object`);
    return out;
  }
  for (const [key, item] of Object.entries(value)) jsonProblems(item, `${path}.${key}`, out);
  return out;
}

export function assertJsonClean(state, label = '') {
  const problems = jsonProblems(state);
  assert.deepEqual(problems, [], `${label} state is not JSON-clean: ${problems.slice(0, 5).join('; ')}`);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state), `${label} state does not survive a JSON round trip`);
}
