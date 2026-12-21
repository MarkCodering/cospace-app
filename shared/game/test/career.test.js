// Whole careers played by the bot, in strict mode: invariants only (nothing throws, the state
// stays plain JSON, the same seed gives the same career, every career ends by week 480). Pacing
// and which endings are reachable by play are checked by shared/game/balance/pacing.mjs, which
// is not a test until the balancing pass says what the numbers should be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, drainOutbox, selectors, sanitizePublic, POLICIES, TOTAL_WEEKS, ENDINGS, MAX_STAGE } from '../index.js';
import { play } from '../bot.js';
import { assertJsonClean, atStage } from './helpers.js';

const career = (policy, seed, options = {}) => {
  const state = createGame({ seed, citySeed: 7, ...options });
  const out = play(state, { weeks: TOTAL_WEEKS + 20, policy });
  return { state, out };
};

test('every policy plays a whole career without a throw, and the career ends by week 480', () => {
  for (const policy of POLICIES) {
    for (const seed of [1, 2, 3]) {
      const { state, out } = career(policy, seed);
      const label = `${policy} seed ${seed}`;
      assert.equal(out.ended, true, `${label} is still going at week ${state.week} (${out.reason})`);
      assert.equal(out.policy, policy);
      assert.ok(state.week <= TOTAL_WEEKS, `${label} ended at week ${state.week}`);
      assert.equal(out.week, state.week);
      assert.ok(ENDINGS.includes(out.ending), `${label}: ending "${out.ending}"`);
      assert.equal(out.ending, state.ending.id);
      assert.ok(out.stage >= 1 && out.stage <= MAX_STAGE);
      assert.ok(state.ending.title.length > 2 && state.ending.text.length > 20 && !/[{}]|undefined|NaN/.test(state.ending.title + state.ending.text), label);
      assert.equal(state.log.filter((entry) => entry.fault).length, 0, `${label} logged a fault`);
      assertJsonClean(state, label);
      const snap = selectors.publicSnapshot(state);
      assert.deepEqual(sanitizePublic(snap), snap, `${label}: the public snapshot passes its own door`);
      assert.ok(Number.isFinite(selectors.netWorth(state)));
      assert.ok(serialize(state).length < 400_000, `${label}: the save is ${serialize(state).length} bytes`);
    }
  }
});

test('the same seed and policy give exactly the same career; another seed does not', () => {
  for (const policy of ['competent', 'reckless']) {
    const a = career(policy, 11);
    const b = career(policy, 11);
    assert.equal(serialize(a.state), serialize(b.state), policy);
    assert.deepEqual(a.out, b.out);
  }
  assert.notEqual(serialize(career('competent', 11).state), serialize(career('competent', 12).state));
});

test('a passive founder never leaves the garage and comes second; an active one gets out of it', () => {
  for (const seed of [4, 5]) {
    const passive = career('passive', seed);
    assert.equal(passive.out.stage, 1);
    assert.equal(passive.out.ending, 'second');
    const active = career('competent', seed);
    assert.ok(active.out.stage >= 3, `a competent founder reached only stage ${active.out.stage}`);
    assert.ok(active.state.company.stats.peakMrr > 0);
    assert.ok(selectors.netWorth(active.state) > selectors.netWorth(passive.state) || active.out.ending === 'bankrupt');
  }
});

test('the bot is the contract the client calls: play(state, { weeks, policy, env }) → { weeks, ended }', () => {
  const state = createGame({ seed: 9 });
  const first = play(state, { weeks: 10, policy: 'competent', env: { night: false, guests: 0 } });
  assert.equal(state.mode, 'play', 'the bot founds a company when there is none');
  assert.ok(first.weeks >= 10 && first.weeks <= 14, `${first.weeks} weeks`);
  assert.equal(first.ended, false);
  assert.equal(first.reason, 'weeks');
  assert.equal(state.outbox.length, 0, 'the bot leaves the outbox drained');
  assert.equal(play(state, { weeks: 0 }).weeks, 0);
  assert.equal(play(state, {}).ended, true, 'with no limit it plays to the end');
  assert.equal(play(state, { weeks: 5 }).weeks, 0, 'a finished career does not move');
  // Unknown policies fall back to the competent one; a company that exists is taken as it is.
  const mid = atStage(4, 10);
  const out = play(mid, { weeks: 8, policy: 'galaxy-brain' });
  assert.equal(out.policy, 'competent');
  assert.ok(out.weeks >= 8 || out.ended);
  drainOutbox(mid);
});

test('a sandbox career and a second career (new game plus) run the same way', () => {
  const sandbox = career('competent', 6, { sandbox: true });
  assert.equal(sandbox.out.ended, true);
  assert.equal(selectors.publicSnapshot(sandbox.state).sandbox, true);
  const plus = career('competent', 6, { ngPlus: 1 });
  assert.equal(plus.out.ended, true);
  assert.ok(plus.state.difficulty > 1);
  assertJsonClean(plus.state, 'new game plus');
});
