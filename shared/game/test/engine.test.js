// The engine's promises: refusals change nothing, every ending is reachable, a career can restart,
// and what goes over the wire is checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize, act, tick, drainOutbox, config, actionTypes, selectors, publicSnapshot, sanitizePublic, PUBLIC_VERSION, ENDINGS, TOTAL_WEEKS, INDUSTRIES } from '../index.js';
import { play } from '../bot.js';
import { newCompany, atStage, must, refused, run, assertJsonClean, STATS } from './helpers.js';

test('unknown and malformed actions are refused and change nothing', () => {
  const s = atStage(3);
  run(s, 3);
  drainOutbox(s);
  for (const action of [null, undefined, 42, 'travel/arrive', [], {}, { type: 7 }, { type: '' }, { type: 'nope/nothing' }, { type: 'constructor' }, { type: '__proto__' }, { type: 'toString' }]) {
    refused(s, action);
  }
  const bad = [
    { type: 'create/company', industry: 'saas', name: 'Again', stats: STATS },
    { type: 'market/setPrice', price: 'abc' },
    { type: 'market/setPrice', price: -5 },
    { type: 'market/setPrice', price: Infinity },
    { type: 'market/setPricing', pricing: 'barter' },
    { type: 'market/setChannel', channel: 'skywriting', level: 2 },
    { type: 'market/setChannel', channel: 'social', level: 9 },
    { type: 'team/hire', id: 'nobody' },
    { type: 'team/fire', id: 'nobody' },
    { type: 'team/hireBatch', role: 'wizard', count: 3 },
    { type: 'team/hireBatch', role: 'eng', count: -2 },
    { type: 'team/layoff', fraction: 7 },
    { type: 'team/setCulture', hours: 'always' },
    { type: 'product/startBuild', kind: 'teleporter' },
    { type: 'product/cancelBuild', id: 'zzz' },
    { type: 'product/setTradeoff', tradeoff: 'vibes' },
    { type: 'finance/setSalary', salary: -1 },
    { type: 'finance/rescue', option: 'ray' },
    { type: 'hq/move', to: 'the-moon' },
    { type: 'funding/acceptOffer', id: 'zzz' },
    { type: 'funding/declineOffer', id: 'zzz' },
    { type: 'funding/secondary', pct: 0.9 },
    { type: 'funding/ipo' },
    { type: 'funding/boardVote' },
    { type: 'exit/sellCompany', id: 'zzz' },
    { type: 'p2p/offer', to: '', amount: -1 },
    { type: 'rival/startMove', rival: 'nobody', type2: 'priceWar' },
    { type: 'rival/counter', conflict: 'zzz', counter: 'sue' },
    { type: 'scrutiny/respond', response: 'deny-everything-loudly' },
    { type: 'lab/build' },
    { type: 'lab/setBudget', budgetPerWeek: 5 },
    { type: 'lab/buyCompute', units: 3 },
    { type: 'lab/setPolicy', policy: 'audits', on: true },
    { type: 'lab/finalChoice', choice: 'finish' },
    { type: 'story/choose', id: 'zzz', option: 'x' },
    { type: 'event/choose', id: 'zzz', choice: 'ok' },
    { type: 'duel/move', move: 'x' },
    { type: 'duel/abandon' },
    { type: 'travel/arrive', to: 'atlantis' },
    { type: 'venue/do', activity: 'nope/nothing' },
    { type: 'founder/do', what: 'levitate' },
    { type: 'life/buy', item: 'the-moon' },
    { type: 'life/donate', amount: -5 },
    { type: 'game/newGamePlus' },
    { type: 'game/foundAgain' },
    { type: 'game/epilogue' },
    { type: 'debug/stage', stage: 99 },
    { type: 'debug/ending', id: 'nope' },
    { type: 'debug/event', id: 'nope' },
    { type: 'debug/set', path: 'company.nothing.here', value: 1 },
  ];
  for (const action of bad) refused(s, action);
  assert.equal(s.outbox.length, 0, 'a refusal emits nothing');

  // Every registered action type survives being called with no fields at all.
  for (const type of actionTypes()) {
    const probe = deserialize(serialize(s));
    const result = act(probe, { type }, {});
    assert.equal(typeof result.ok, 'boolean', type);
    if (!result.ok) assert.equal(serialize(probe), serialize(s), `${type} refused but changed the state`);
    assertJsonClean(probe, type);
  }
});

test('actions are refused before a company exists and after the story ends', () => {
  const s = createGame({ seed: 2 });
  refused(s, { type: 'founder/do', what: 'hack' });
  refused(s, { type: 'create/company', industry: 'crypto', name: 'X', stats: STATS });
  refused(s, { type: 'create/company', industry: 'saas', name: '', stats: STATS });
  refused(s, { type: 'create/company', industry: 'saas', name: 'Fine Co', stats: { vision: 9, hustle: 9, charisma: 9, tech: 9, grit: 9 } });
  assert.equal(tick(s, {}).ok, false, 'time does not pass on the creation screen');
  assert.equal(s.week, 0);
  must(s, { type: 'create/company', industry: 'saas', name: 'Fine Co', tagline: 'ok', background: 'dropout', stats: STATS });
  must(s, { type: 'debug/ending', id: 'bankrupt' });
  refused(s, { type: 'founder/do', what: 'hack' });
  const week = s.week;
  tick(s, {});
  assert.equal(s.week, week, 'the clock stops at the ending');
});

test('every ending is reachable', () => {
  const reached = new Map();
  const done = (s, expected) => {
    assert.equal(s.mode, 'ended', `expected ${expected}`);
    assert.equal(s.ending.id, expected);
    assert.ok(s.ending.title.length > 2 && s.ending.text.length > 20 && !/[{}]/.test(s.ending.text + s.ending.title));
    assert.equal(typeof s.ending.stats.netWorth, 'number');
    assert.ok(s.outbox.some((o) => o.kind === 'modal' && o.modal.type === 'ending'), 'the ending is shown');
    assertJsonClean(s, expected);
    reached.set(expected, s);
  };

  // Bankrupt: the money runs out and nobody is asked for help (a garage cannot go bankrupt: stage 2 on).
  let s = atStage(2, 11);
  must(s, { type: 'debug/cash', amount: -(s.company.cash + 50_000) });
  run(s, 14);
  done(s, 'bankrupt');

  // Walk away: sell the company (here: the fire sale while insolvent).
  s = atStage(3, 12);
  must(s, { type: 'debug/cash', amount: -(s.company.cash + 1_000_000) });
  run(s, 1);
  assert.ok(s.events.pending.some((m) => m.handler === 'finance/rescue'), 'the rescue is offered');
  must(s, { type: 'finance/rescue', option: 'sell' });
  done(s, 'walkaway');
  assert.ok(s.founder.cash > 0, 'the founder is paid for their stake');

  // Ousted: an investor-run board loses patience and the vote is missed.
  s = atStage(4, 13);
  must(s, { type: 'debug/set', path: 'company.board.seats', value: [{ who: 'founder', name: 'You' }, { who: 'hale', name: 'Victoria Hale' }, { who: 'okafor', name: 'An investor' }] });
  must(s, { type: 'debug/cash', amount: 500_000_000 });
  for (let i = 0; i < 40 && s.mode === 'play'; i++) {
    must(s, { type: 'debug/set', path: 'company.board.confidence', value: 1 });
    tick(s, {});
    for (const modal of [...s.events.pending]) if (modal.handler === 'funding/coup') must(s, { type: 'event/choose', id: modal.id, choice: 'later' });
  }
  done(s, 'ousted');

  // Golden, gilded and open: the lab's last ten points.
  for (const [alignment, choice, expected] of [[90, 'finish', 'golden'], [20, 'finish', 'gilded'], [60, 'open', 'open']]) {
    s = atStage(7, 14);
    must(s, { type: 'debug/cash', amount: 50_000_000_000 });
    must(s, { type: 'debug/set', path: 'company.lab.capability', value: 95 });
    must(s, { type: 'debug/set', path: 'company.lab.alignment', value: alignment });
    must(s, { type: 'lab/finalChoice', choice });
    run(s, 60);
    done(s, expected);
    assert.equal(s.ending.win, expected !== 'open', 'crossing the line is a win; opening the work is a choice');
  }

  // Second place: somebody else finishes first.
  s = createGame({ seed: 15 });
  const out = play(s, { policy: 'passive' });
  assert.ok(out.week >= 440 && out.week <= TOTAL_WEEKS, `the leading rival lab finished at week ${out.week}`);
  assert.equal(s.mode, 'ended');
  assert.equal(s.ending.id, 'second');
  reached.set('second', s);

  assert.deepEqual([...reached.keys()].sort(), [...ENDINGS].sort());
  // The debug action reaches each of them too.
  for (const id of ENDINGS) {
    const quick = newCompany(16);
    must(quick, { type: 'debug/ending', id });
    assert.equal(quick.ending.id, id);
  }
});

test('after an ending the founder can start again', () => {
  const s = atStage(3, 21);
  run(s, 5);
  must(s, { type: 'debug/ending', id: 'bankrupt' });
  const founderName = s.founder.name;
  must(s, { type: 'game/epilogue' });
  assert.equal(s.mode, 'ended');
  must(s, { type: 'game/foundAgain' });
  assert.equal(s.mode, 'create');
  assert.equal(s.company, null);
  assert.equal(s.ending, null);
  assert.equal(s.founder.name, founderName);
  assert.equal(s.founder.companies, 1, 'the last company is remembered');
  must(s, { type: 'create/company', industry: 'bio', name: 'Second Try', tagline: 'again', background: 'dropout', stats: STATS });
  assert.equal(s.company.stage, 1);
  assert.equal(s.founder.companies, 2);
  run(s, 10);
  assertJsonClean(s);

  const won = atStage(7, 22);
  must(won, { type: 'debug/ending', id: 'golden' });
  refused(won, { type: 'game/foundAgain' });
  must(won, { type: 'game/newGamePlus' });
  assert.equal(won.mode, 'create');
  assert.equal(won.ngPlus, 1);
  assert.equal(won.week, 0);
  must(won, { type: 'create/company', industry: 'ai', name: 'Round Two', tagline: 'harder', background: 'dropout', stats: STATS });
  run(won, 10);
  assertJsonClean(won);
});

test('the public snapshot is small, and what arrives from other players is checked', () => {
  assert.equal(publicSnapshot(createGame({ seed: 1 })), null);
  const s = atStage(4, 31);
  const snap = publicSnapshot(s);
  assert.equal(snap.v, PUBLIC_VERSION);
  assert.deepEqual(sanitizePublic(snap), snap);
  assert.deepEqual(sanitizePublic(JSON.parse(JSON.stringify(snap))), snap);
  assert.ok(JSON.stringify(snap).length < 800);
  assert.equal(snap.stage, 4);
  assert.equal(snap.valuation, Math.round(selectors.valuation(s)));
  assert.ok(INDUSTRIES.includes(snap.industry));

  for (const garbage of [null, undefined, 0, 'hello', [], [snap], {}, { v: 999 }, { ...snap, v: 0 }, { ...snap, company: '' }, { ...snap, company: 42 }, { ...snap, founder: null },
    { ...snap, industry: 'crypto' }, { ...snap, valuation: 'lots' }, { ...snap, valuation: NaN }, { ...snap, valuation: Infinity }, { ...snap, valuation: -5 }, { ...snap, week: -1 }, { ...snap, week: 1e9 },
    { ...snap, stage: 0 }, { ...snap, stage: 8 }, { ...snap, mrr: {} }, { ...snap, netWorth: [] }]) {
    assert.equal(sanitizePublic(garbage), null, JSON.stringify(garbage)?.slice(0, 80));
  }
  // Odd but harmless fields are repaired or dropped, never passed through.
  const odd = sanitizePublic({ ...snap, company: `  ${'x'.repeat(500)}  `, color: 'javascript:alert(1)', shape: 'dodecahedron', glyph: '<b>', ending: 'nope', lab: 250, headline: 'h'.repeat(5000), sandbox: 'yes', extra: { evil: true }, __proto__: { hacked: true } });
  assert.ok(odd.company.length <= 60);
  assert.match(odd.color, /^#[0-9a-f]{6}$/);
  assert.notEqual(odd.shape, 'dodecahedron');
  assert.equal(odd.ending, null);
  assert.ok(odd.lab === null || odd.lab <= 100);
  assert.ok(odd.headline.length <= 300);
  assert.equal(odd.sandbox, false);
  assert.equal('extra' in odd, false);
  assert.equal(odd.hacked, undefined);

  // Peers from the wire reach the state only through the sanitiser, as a short list of { id, name, biz }.
  must(s, { type: 'city/peers', peers: [{ id: 'p1', name: 'Ada', biz: { ...snap, company: 'Peer Co' } }, { id: 'p2', name: 'Bo', biz: { company: 7 } }, 'junk', null] });
  assert.ok(s.peers.length >= 1 && s.peers.length <= 2);
  assert.equal(s.peers[0].biz.company, 'Peer Co');
  assert.equal(JSON.parse(serialize(s)).peers.length, 0, 'peers are not saved');
  assertJsonClean(s);
});

test('a faulty system does not stop the week, unless strict mode is on', () => {
  const s = atStage(3, 41);
  run(s, 2);
  drainOutbox(s);
  const broken = deserialize(serialize(s));
  broken.company.market.channels = null; // a state no system expects
  config.strict = true;
  assert.throws(() => tick(deserialize(serialize(broken)), {}));
  try {
    config.strict = false;
    const week = broken.week;
    assert.equal(tick(broken, {}).ok, true);
    assert.equal(broken.week, week + 1, 'the week still passes');
    const faults = broken.log.filter((entry) => entry.fault);
    assert.ok(faults.length >= 1 && faults.every((f) => /^[a-z]+\.[a-zA-Z]+$/.test(f.fault) && typeof f.msg === 'string'));
    const toasts = broken.outbox.filter((o) => o.kind === 'toast' && o.tone === 'bad');
    assert.ok(toasts.length >= 1, 'the fault is reported');
    drainOutbox(broken);
    tick(broken, {});
    const again = broken.outbox.filter((o) => o.kind === 'toast' && toasts.some((t) => t.text === o.text));
    assert.equal(again.length, 0, 'the same fault is reported once');
  } finally {
    config.strict = true;
  }
});
