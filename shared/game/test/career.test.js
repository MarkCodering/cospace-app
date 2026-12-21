// Whole careers: three bot policies over several seeds, in strict mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize, act, tick, drainOutbox, config, selectors, ENDINGS, TOTAL_WEEKS } from '../index.js';
import { play, POLICIES } from '../bot.js';
import { assertJsonClean } from './helpers.js';

config.strict = true;
const SEEDS = [1, 2, 3, 4, 7];

/** Play in ten-week legs so the state can be inspected along the way. */
function career(seed, policy, { weeks = TOTAL_WEEKS, each } = {}) {
  const state = createGame({ seed });
  let out = { reason: 'weeks' };
  for (let w = 0; w < weeks && out.reason === 'weeks'; w += 10) {
    out = play(state, { weeks: Math.min(10, weeks - w), policy });
    each?.(state, out);
  }
  return { state, out };
}

const finals = new Map();

for (const policy of POLICIES) {
  test(`the ${policy} bot plays whole careers without throwing, and the state stays JSON-clean`, () => {
    for (const seed of SEEDS) {
      const { state, out } = career(seed, policy, {
        each: (s) => assertJsonClean(s, `${policy} seed ${seed} week ${s.week}`),
      });
      assert.ok(['ended', 'weeks'].includes(out.reason), `${policy} seed ${seed} got ${out.reason} at week ${state.week}`);
      assert.equal(state.mode, 'ended', `${policy} seed ${seed}: a career is over by week ${TOTAL_WEEKS}`);
      assert.ok(ENDINGS.includes(state.ending.id), `ending ${state.ending.id}`);
      assert.ok(state.week <= TOTAL_WEEKS);
      assert.ok(state.ending.title && state.ending.text && !/[{}]/.test(state.ending.text));
      assert.equal(out.ending, state.ending.id);
      assert.equal(out.week, state.week);
      for (const item of state.news) assert.ok(!/[{}]|undefined|NaN/.test(item.text), `headline with a hole: ${item.text}`);
      finals.set(`${policy}:${seed}`, serialize(state));
    }
  });
}

test('the same seed and policy give exactly the same career', () => {
  for (const policy of POLICIES) {
    for (const seed of SEEDS.slice(0, 3)) {
      const again = serialize(career(seed, policy).state);
      const first = finals.get(`${policy}:${seed}`) ?? serialize(career(seed, policy).state);
      assert.equal(again, first, `${policy} seed ${seed} is not deterministic`);
    }
  }
  assert.notEqual(serialize(career(1, 'competent', { weeks: 60 }).state), serialize(career(2, 'competent', { weeks: 60 }).state));
});

test('a passive founder ends in second place or bankrupt; a careful one can win', () => {
  const endings = (policy) => SEEDS.map((seed) => JSON.parse(finals.get(`${policy}:${seed}`) ?? serialize(career(seed, policy).state)).ending.id);
  for (const id of endings('passive')) assert.ok(['second', 'bankrupt'].includes(id), `passive ended ${id}`);
  const careful = endings('competent');
  assert.ok(careful.some((id) => ['golden', 'gilded', 'open'].includes(id)), `competent endings: ${careful}`);
});

test('save, load and continue equals an uninterrupted run', () => {
  for (const [seed, policy] of [[3, 'competent'], [4, 'reckless'], [2, 'passive']]) {
    const straight = createGame({ seed });
    play(straight, { weeks: 90, policy });
    play(straight, { weeks: 90, policy });

    const first = createGame({ seed });
    play(first, { weeks: 90, policy });
    const loaded = deserialize(serialize(first));
    assert.ok(loaded, 'the save loads');
    play(loaded, { weeks: 90, policy });
    assert.equal(serialize(loaded), serialize(straight), `${policy} seed ${seed}`);
    assert.equal(selectors.valuation(loaded), selectors.valuation(straight));
  }
});

test('the bot plays through a dispatch and tick it is given', () => {
  const state = createGame({ seed: 9 });
  const seen = [];
  let ticks = 0;
  const out = play(state, {
    weeks: 30,
    policy: 'competent',
    dispatch: (action) => {
      seen.push(action.type);
      return act(state, action, {});
    },
    tick: () => {
      ticks += 1;
      const result = tick(state, {});
      drainOutbox(state);
      return result;
    },
  });
  assert.equal(ticks, 30);
  assert.equal(out.weeks, 30);
  assert.equal(state.week, 30);
  assert.equal(seen[0], 'create/company');
  assert.equal(out.actions, seen.length);
  assert.ok(seen.includes('founder/do') && seen.includes('product/startBuild'));

  // The same career through the engine directly is the same career.
  const direct = createGame({ seed: 9 });
  play(direct, { weeks: 30, policy: 'competent' });
  assert.equal(serialize(direct), serialize(state));
});

test('the bot reports what happened', () => {
  const state = createGame({ seed: 1 });
  const out = play(state, { weeks: 12, policy: 'competent' });
  assert.deepEqual(Object.keys(out).sort(), ['actions', 'ending', 'netWorth', 'policy', 'reason', 'refused', 'stage', 'valuation', 'week', 'weeks']);
  assert.equal(out.reason, 'weeks');
  assert.equal(out.ending, null);
  assert.ok(out.stage >= 1 && out.actions > 10);
  // An unknown policy plays as the competent one.
  assert.equal(play(createGame({ seed: 1 }), { weeks: 2, policy: 'lucky' }).policy, 'competent');
});
