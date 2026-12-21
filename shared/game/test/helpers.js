// Shared helpers for the simulation tests (not a test file itself).
import assert from 'node:assert/strict';
import { createGame, act, tick, drainOutbox, config } from '../index.js';

config.strict = true;

export const STATS = { vision: 3, hustle: 3, charisma: 3, tech: 3, grit: 3 };

/** A fresh career with a company already founded. */
export function newCompany(seed = 5, industry = 'saas', options = {}) {
  const state = createGame({ seed, ...options });
  const result = act(state, { type: 'create/company', industry, name: 'Test Co', tagline: 'Tested daily', background: 'dropout', stats: STATS });
  assert.equal(result.ok, true, result.error);
  drainOutbox(state);
  return state;
}

/** Dispatch and insist it worked. */
export function must(state, action, env) {
  const result = act(state, action, env);
  assert.equal(result.ok, true, `${action.type}: ${result.error}`);
  return result;
}

/** Dispatch and insist it was refused with a readable reason, changing nothing. */
export function refused(state, action, env) {
  const before = JSON.stringify(state);
  const result = act(state, action, env);
  assert.equal(result.ok, false, `${action?.type} should be refused`);
  assert.ok(typeof result.error === 'string' && result.error.length > 3, 'a refusal carries a sentence');
  assert.equal(JSON.stringify(state), before, `${action?.type} was refused but changed the state`);
  return result;
}

/** Advance `weeks` weeks (stops when the career ends). */
export function run(state, weeks, env = {}) {
  for (let i = 0; i < weeks && state.mode === 'play'; i++) tick(state, env);
  return state;
}

/** A company moved to `stage` with the debug action. */
export function atStage(stage, seed = 5, industry = 'saas') {
  const state = newCompany(seed, industry);
  must(state, { type: 'debug/stage', stage });
  drainOutbox(state);
  return state;
}

/** Every problem that would not survive JSON: undefined, NaN, Infinity, functions, class instances. */
export function jsonProblems(value, path = 'state', out = []) {
  if (out.length > 20) return out;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return out;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} = ${value}`);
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
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state, `${label} state does not survive a JSON round trip`);
}
