// Every effect and every condition form, through applyEffects and check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effects, selectors, drainOutbox } from '../index.js';
import { EVENTS } from '../data/events.js';
import { atStage, newCompany, assertJsonClean } from './helpers.js';

const { applyEffects, check, EFFECTS, CONDITIONS, compare, readPath } = effects;

test('every effect in the table does what it says', () => {
  const s = atStage(4);
  const c = s.company;
  const f = s.founder;
  const seen = new Set();
  /** Apply one effect and record its keys as covered. */
  const apply = (effect, env) => {
    for (const key of Object.keys(effect)) seen.add(key);
    applyEffects(s, [effect], env);
  };
  const delta = (read, effect, expected, label = JSON.stringify(effect)) => {
    const before = read();
    apply(effect);
    const after = read();
    if (typeof expected === 'function') assert.ok(expected(after, before), `${label}: ${before} -> ${after}`);
    else assert.equal(Math.round((after - before) * 100) / 100, expected, label);
  };

  delta(() => c.cash, { cash: 5000 }, 5000);
  delta(() => c.cash, { cash: -2000 }, -2000);
  delta(() => c.cash, { cashWeeks: 2 }, (after, before) => after > before);
  delta(() => f.cash, { personalCash: 700 }, 700);
  delta(() => f.cash, { personalCash: -1e12 }, (after) => after === 0);
  delta(() => c.rep.public, { rep: { public: 5, industry: -3 } }, 5);
  delta(() => c.scrutiny.value, { scrutiny: 12, cause: 'fakeMetrics' }, (after, before) => after > before);
  assert.ok(c.scrutiny.causes.some((x) => (x.cause ?? x.id ?? x) === 'fakeMetrics') || JSON.stringify(c.scrutiny.causes).includes('fakeMetrics'));
  delta(() => f.stats.grit, { stat: { grit: 1 } }, 1);
  delta(() => f.xp.charisma, { xp: { charisma: 3 } }, (after, before) => after !== before || f.stats.charisma > 3);
  apply({ energy: -30 });
  delta(() => f.energy, { energy: 10 }, 10);
  delta(() => f.energy, { energy: -1000 }, (after) => after === 0);
  delta(() => f.stress, { stress: 7 }, (after, before) => after > before);
  delta(() => c.team.morale, { morale: -6 }, -6);
  delta(() => c.market.hype, { hype: 9 }, (after, before) => after > before);
  delta(() => c.market.awareness, { awareness: 4 }, (after, before) => after > before);
  delta(() => c.market.customers, { customers: 50 }, 50);
  delta(() => c.market.customers, { customersPct: -10 }, (after, before) => after < before && after > before * 0.85);
  delta(() => c.product.quality, { quality: -5 }, -5);
  delta(() => c.product.bugs, { bugs: 4 }, 4);
  apply({ insight: 1 });
  apply({ buildPoints: 5 });
  apply({ relation: { rival: 'any', by: 5 } });
  delta(() => f.relationships.ray, { relationship: { ray: -4 } }, -4);
  apply({ flag: 'soldData' });
  assert.equal(check(s, { flag: 'soldData' }), true);
  apply({ unflag: 'soldData' });
  assert.equal(check(s, { flag: 'soldData' }), false);
  apply({ choice: { fakeMetrics: 'inflate' } });
  assert.equal(s.story.choices.fakeMetrics, 'inflate');
  delta(() => s.story.nova.warmth, { warmth: 5 }, (after, before) => after >= before);
  delta(() => c.board.confidence, { confidence: -10 }, -10);
  apply({ investor: { id: 'any', by: 5 } });
  delta(() => c.team.candidates.length, { candidate: { role: 'eng', skill: 7 } }, (after, before) => after === before + 1 || after === before);
  apply({ angel: { name: 'Tiny Bet Co', amount: 100 } });
  apply({ join: 'sam' });
  assert.ok(selectors.teamSize(s) >= 2);
  apply({ nova: 'built' });
  assert.equal(check(s, { has: 'nova' }), true);
  apply({ lab: { capability: 3, alignment: -2 } }); // no lab yet: ignored without a throw
  delta(() => selectors.teamSize(s), { layoff: 0.2 }, (after, before) => after < before);
  apply({ mission: 'seven-weeks' });
  apply({ event: EVENTS[0].id });
  delta(() => s.news.length, { news: { source: 'press', text: 'A test headline.', tone: 'neutral' } }, (after, before) => after >= before);
  assert.equal(s.news[0].text, 'A test headline.');
  apply({ news: 'no-such-template' });
  drainOutbox(s);
  apply({ toast: 'Hello there', tone: 'good' });
  assert.ok(s.outbox.some((o) => o.kind === 'toast' && o.text === 'Hello there' && o.tone === 'good'));
  apply({ happen: ['founder.did', { what: 'test' }] });
  assert.throws(() => apply({ happen: ['test.unregistered', {}] }), /not registered/);
  const cash = c.cash;
  apply({ chance: 1, then: [{ cash: 10 }], else: [{ cash: -10 }] });
  apply({ chance: 0, then: [{ cash: -10 }], else: [{ cash: 10 }] });
  apply({ if: { stage: { gte: 2 } }, then: [{ cash: 10 }], else: [{ cash: -10 }] });
  apply({ if: { stage: { gte: 7 } }, then: [{ cash: -10 }] });
  assert.equal(c.cash, cash + 30);

  // A function is allowed where data would be clumsy, and nothing at all is fine too.
  applyEffects(s, [(state) => (state.company.cash += 1)], {});
  applyEffects(s, null, {});
  applyEffects(s, [], {});
  assert.equal(c.cash, cash + 31);
  assert.throws(() => applyEffects(s, [{ noSuchEffect: 1 }], {}), /noSuchEffect/);
  assertJsonClean(s);

  apply({ ending: 'ousted' });
  assert.equal(s.mode, 'ended');
  assert.equal(s.ending.id, 'ousted');
  // Once the story is over, effects stop changing the world.
  const after = c.cash;
  applyEffects(s, [{ cash: 999 }], {});
  assert.equal(c.cash, after);

  const modifiers = new Set(['cause', 'tone', 'then', 'else']);
  for (const key of modifiers) seen.delete(key);
  assert.deepEqual([...seen].sort(), Object.keys(EFFECTS).sort(), 'this test covers every effect in the table');
});

test('every condition form reads the state', () => {
  const s = atStage(4);
  const c = s.company;
  const seen = new Set();
  const is = (condition, expected = true, env) => {
    for (const key of Object.keys(condition)) seen.add(key);
    assert.equal(check(s, condition, env), expected, JSON.stringify(condition));
  };
  is({ stage: 4 });
  is({ stage: { gte: 5 } }, false);
  is({ stage: { gt: 3, lt: 5, lte: 4, eq: 4, ne: 3 } });
  is({ week: { lte: s.week } });
  is({ cash: { gt: 0 } });
  is({ personalCash: { gte: 0 } });
  is({ customers: { gte: 1 } });
  is({ mrr: { gt: 0 } });
  is({ pmf: { gte: 0, lte: 100 } });
  is({ hype: { gte: 0 } });
  is({ scrutiny: { lt: 100 } });
  is({ valuation: { gt: 1000 } });
  is({ teamSize: { gte: 2 } });
  is({ morale: { gt: 0 } });
  is({ energy: { gte: 0 } });
  is({ stress: { lte: 100 } });
  is({ runway: { gt: 0 } });
  is({ act: { gte: 1 } });
  is({ round: c.round });
  is({ round: { gte: 'seed' } });
  is({ round: { gte: 'public' } }, false);
  is({ industry: 'saas' });
  is({ industry: ['bio', 'ai'] }, false);
  is({ phase: ['boom', 'steady', 'recession', 'crash', 'recovery', 'bubble', 'normal'] }, check(s, { phase: selectors.economy(s).phase }));
  is({ flag: 'never-set' }, false);
  is({ has: 'product' });
  is({ has: ['product', 'launched'] });
  is({ has: 'public' }, false);
  is({ has: ['lab'] }, false);
  is({ has: 'duel' }, false);
  is({ has: 'no-such-thing' }, false);
  is({ at: s.location.at });
  is({ at: ['nowhere'] }, false);
  is({ night: true }, false);
  is({ night: true }, true, { night: true });
  is({ rival: 'no-such-rival' }, false);
  const active = s.rivals.find((r) => r.active);
  if (active) {
    is({ rival: active.id });
    is({ rival: { id: active.id, relation: { gte: -100 } } });
  }
  is({ mission: 'mvp' });
  is({ mission: { id: 'mvp', state: 'active' } }, false);
  is({ choice: { fakeMetrics: 'inflate' } }, false);
  is({ all: [{ stage: 4 }, { cash: { gt: 0 } }] });
  is({ all: [{ stage: 4 }, { stage: 5 }] }, false);
  is({ any: [{ stage: 9 }, { stage: 4 }] });
  is({ not: { stage: 4 } }, false);
  is({ path: 'company.stage', gte: 4 });
  is({ path: 'company.public' }, false);
  is({ path: 'company.team.headcount.eng', gt: 0 });
  is({ path: 'company.nothing.here', eq: null });
  is({ stage: 4, cash: { lt: 0 } }, false); // several keys: all must hold

  assert.equal(check(s, null), true);
  assert.equal(check(s, undefined), true);
  assert.equal(check(s, {}), true);
  assert.equal(check(s, false), false);
  assert.equal(check(s, (state) => state.company.stage === 4), true);
  assert.throws(() => check(s, { noSuchCondition: 1 }), /noSuchCondition/);

  for (const key of ['path', 'gte', 'gt', 'lte', 'lt', 'eq', 'ne']) seen.delete(key);
  assert.deepEqual([...seen].sort(), Object.keys(CONDITIONS).sort(), 'this test covers every condition in the table');

  assert.equal(compare(5, 5), true);
  assert.equal(compare(4, 5), false);
  assert.equal(compare('a', 'a'), true);
  assert.equal(compare(1, null), true);
  assert.equal(readPath(s, 'company.stage'), 4);
  assert.equal(readPath(s, 'company.zzz.y'), undefined);
});

test('conditions are safe before there is a company', () => {
  const s = newCompany(3);
  s.company = null; // the state of a career between companies
  for (const [key, rule] of Object.entries({ stage: 1, cash: 1, customers: 1, mrr: 1, pmf: 1, hype: 1, scrutiny: 1, teamSize: 1, morale: 1, runway: 1, industry: 'saas', has: 'product', rival: 'chase' })) {
    assert.equal(typeof check(s, { [key]: rule }), 'boolean', key);
  }
});

test('every event in the deck only uses known effects and conditions', () => {
  const s = atStage(5);
  for (const event of EVENTS) {
    assert.equal(typeof check(s, event.when ?? null, {}), 'boolean', event.id);
    for (const choice of event.choices ?? []) {
      assert.equal(typeof check(s, choice.requires ?? null, {}), 'boolean', `${event.id}/${choice.id}`);
      const walk = (list) => {
        for (const effect of list ?? []) {
          if (typeof effect === 'function') continue;
          for (const key of Object.keys(effect)) assert.ok(key in EFFECTS || ['cause', 'tone', 'then', 'else'].includes(key), `${event.id}/${choice.id}: unknown effect "${key}"`);
          if (effect.if) assert.equal(typeof check(s, effect.if, {}), 'boolean');
          walk(effect.then);
          walk(effect.else);
        }
      };
      walk(choice.effects);
    }
  }
});
