import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rng from '../rng.js';
import * as format from '../format.js';
import { createGame, serialize, deserialize, act, tick, drainOutbox, SAVE_VERSION, TOTAL_WEEKS, WEEKS_PER_YEAR } from '../index.js';

test('the same seed gives the same random numbers, a different seed does not', () => {
  const a = rng.makeRng(42), b = rng.makeRng(42), c = rng.makeRng(43);
  const draw = (cur) => [rng.rand(cur), rng.int(cur, 1, 6), rng.pick(cur, ['x', 'y', 'z']), rng.chance(cur, 0.5), rng.gauss(cur), rng.shuffle(cur, [1, 2, 3, 4, 5]), rng.weighted(cur, [{ weight: 1 }, { weight: 3 }])];
  const first = draw(a);
  assert.deepEqual(first, draw(b));
  assert.notDeepEqual(first, draw(c));
  assert.equal(a.n, b.n);
  assert.ok(Number.isInteger(a.s) && a.s >= 0 && a.s <= 0xffffffff);
});

test('random helpers stay inside their ranges and take a state or a bare cursor', () => {
  const state = { rng: rng.makeRng('city') };
  for (let i = 0; i < 2000; i++) {
    const r = rng.rand(state);
    assert.ok(r >= 0 && r < 1);
    const n = rng.int(state, 3, 7);
    assert.ok(Number.isInteger(n) && n >= 3 && n <= 7);
    const g = rng.gauss(state);
    assert.ok(g >= -4 && g <= 4);
  }
  assert.equal(rng.pick(state, []), undefined);
  assert.equal(rng.weighted(state, [{ weight: 0 }]), undefined);
  assert.deepEqual(rng.shuffle(state, [1, 2, 3]).sort(), [1, 2, 3]);
  assert.equal(rng.sample(state, [1, 2, 3, 4], 2).length, 2);
  const mean = Array.from({ length: 4000 }, () => rng.rand(state)).reduce((a, b) => a + b, 0) / 4000;
  assert.ok(Math.abs(mean - 0.5) < 0.03, `mean ${mean}`);
});

test('money, percentages and the calendar read the way the HUD shows them', () => {
  assert.equal(format.money(1_234_567), '$1.2M');
  assert.equal(format.money(950), '$950');
  assert.equal(format.money(-5300), '-$5.3K');
  assert.equal(format.money(2_000_000_000), '$2B');
  assert.equal(format.money(999_999), '$1M');
  assert.equal(format.money(NaN), '$0');
  assert.equal(format.compact(12_400), '12.4K');
  assert.equal(format.pct(12.34), '12%');
  assert.equal(format.share(0.1234), '12.3%');
  assert.equal(format.signed(3), '+3');
  assert.equal(format.int(1234567), '1,234,567');
  assert.equal(format.weekLabel(0), 'Y1 · Q1 · W1');
  assert.equal(format.weekLabel(WEEKS_PER_YEAR + 24 + 6), 'Y2 · Q3 · W7');
  assert.equal(format.weekLabel(TOTAL_WEEKS - 1), 'Y10 · Q4 · W12');
  assert.deepEqual(
    (({ year, quarter, month, quarterEnd, yearEnd }) => ({ year, quarter, month, quarterEnd, yearEnd }))(format.calendar(47)),
    { year: 1, quarter: 4, month: 12, quarterEnd: true, yearEnd: true },
  );
  assert.equal(format.runwayLabel(Infinity), 'profitable');
  assert.equal(format.runwayLabel(0), 'out of cash');
  assert.equal(format.runwayLabel(7), '7 weeks');
  assert.equal(format.runwayLabel(100), '2.1 years');
  assert.equal(format.ordinal(22), '22nd');
  assert.equal(format.fill('{a} beats {b}', { a: 'You' }), 'You beats {b}');
});

test('a new game starts in creation mode and survives a JSON round trip unchanged', () => {
  const state = createGame({ seed: 7, citySeed: 99, founder: { name: 'Ada', color: '#336699' } });
  assert.equal(state.v, SAVE_VERSION);
  assert.equal(state.mode, 'create');
  assert.equal(state.week, 0);
  assert.equal(state.company, null);
  assert.equal(state.founder.name, 'Ada');
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.deepEqual(deserialize(serialize(state)), state);
  assert.deepEqual(createGame({ seed: 7, citySeed: 99, founder: { name: 'Ada', color: '#336699' } }), state);
  assert.notDeepEqual(createGame({ seed: 8, citySeed: 99 }).rng, state.rng);
});

test('text that is not a save is refused with a message a player can read', () => {
  for (const bad of ['', 'hello', '{"v":1}', '[]', 'null', '{"v":"x"}', JSON.stringify({ v: SAVE_VERSION + 1, mode: 'play' })]) {
    assert.throws(() => deserialize(bad), (err) => err instanceof Error && /save|version/i.test(err.message), `accepted ${bad}`);
  }
});

test('unknown and invalid actions are refused and change nothing', () => {
  const state = createGame({ seed: 3 });
  const before = serialize(state);
  for (const action of [null, undefined, 42, 'x', {}, { type: 7 }, { type: 'nope/never' }, { type: 'market/setPrice', price: 5 }, { type: 'create/company' }, { type: 'create/company', industry: 'saas' }, { type: 'duel/move', move: 'x' }, { type: 'event/choose', id: 'm1', choice: 'a' }]) {
    const result = act(state, action);
    assert.equal(result.ok, false, JSON.stringify(action));
    assert.equal(typeof result.error, 'string');
    assert.ok(result.error.length > 3);
  }
  assert.equal(serialize(state), before);
  assert.equal(tick(state).ok, false, 'the clock does not run before the company exists');
  assert.equal(serialize(state), before);
  assert.deepEqual(drainOutbox(state), []);
});
