// One small test per system (and the duel): the simple bodies do what their contract says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, tick, drainOutbox, selectors, serialize, SYSTEMS, CHANNELS, ROLES, STATS as STAT_IDS, DUEL_KINDS, CAPS, LAB, UNLOCKS } from '../index.js';
import { VENUES, venue } from '../data/venues.js';
import { EVENTS } from '../data/events.js';
import { newCompany, atStage, must, refused, run, assertJsonClean } from './helpers.js';

/** Build and launch the first product the way a player would. */
function launched(seed = 5) {
  const s = newCompany(seed);
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  for (let i = 0; i < 40 && !s.company.product.built; i++) {
    while (s.founder.energy >= 20 && !s.company.product.built) must(s, { type: 'founder/do', what: 'hack' });
    tick(s, {});
  }
  assert.equal(s.company.product.built, true, 'the MVP gets built');
  must(s, { type: 'product/launch', venue: 'chirper' });
  return s;
}

test('the registry holds the fourteen systems in tick order, each with the module shape', () => {
  assert.deepEqual(SYSTEMS.map((sys) => sys.id), ['economy', 'founder', 'product', 'market', 'team', 'finance', 'funding', 'rivals', 'scrutiny', 'lab', 'events', 'story', 'news', 'venues']);
  const seen = new Map();
  for (const sys of SYSTEMS) {
    assert.equal(typeof sys.TUNING, 'object', `${sys.id}.TUNING`);
    for (const hook of ['init', 'onCompanyCreated', 'tick', 'onHappenings', 'migrate', 'checkCreate', 'carry']) {
      if (sys[hook] != null) assert.equal(typeof sys[hook], 'function', `${sys.id}.${hook}`);
    }
    for (const table of ['actions', 'duelHandlers', 'choiceHandlers']) {
      for (const [key, fn] of Object.entries(sys[table] ?? {})) {
        assert.equal(typeof fn, 'function', `${sys.id}.${table}.${key}`);
        assert.ok(!seen.has(`${table}:${key}`), `${key} is registered twice (${seen.get(`${table}:${key}`)} and ${sys.id})`);
        seen.set(`${table}:${key}`, sys.id);
      }
    }
    for (const activity of sys.venueActivities ?? []) {
      assert.match(activity.id, /^[a-z]+\/[A-Za-z]+$/, `${sys.id} activity id`);
      for (const fn of ['where', 'describe', 'run']) assert.equal(typeof activity[fn], 'function', `${activity.id}.${fn}`);
      assert.ok(!seen.has(`activity:${activity.id}`), `${activity.id} is registered twice`);
      seen.set(`activity:${activity.id}`, sys.id);
    }
  }
});

test('economy: the cycle belongs to the city seed, not to the player', () => {
  const a = createGame({ seed: 1, citySeed: 77 });
  const b = createGame({ seed: 2, citySeed: 77 });
  const c = createGame({ seed: 1, citySeed: 78 });
  for (const s of [a, b, c]) must(s, { type: 'create/company', industry: 'saas', name: 'Eco Co', tagline: '', background: 'dropout', stats: { vision: 3, hustle: 3, charisma: 3, tech: 3, grit: 3 } });
  must(a, { type: 'product/startBuild', kind: 'mvp' }); // the player acts in one city only
  const phases = new Set();
  for (let i = 0; i < 200; i++) {
    for (const s of [a, b, c]) tick(s, {});
    assert.equal(a.economy.phase, b.economy.phase, `week ${i}`);
    phases.add(a.economy.phase);
  }
  assert.deepEqual(a.economy, b.economy);
  assert.notDeepEqual(a.economy, c.economy);
  assert.ok(phases.size >= 3, `the cycle turns: ${[...phases]}`);
  const view = selectors.economy(a);
  assert.ok(view.name && view.blurb && view.weeksLeft >= 0 && view.index > 0);
});

test('founder: energy is the weekly budget, rest gives it back, the week refills it', () => {
  const s = newCompany();
  refused(s, { type: 'founder/do', what: 'hack' }); // nothing to hack on yet
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  const energy = s.founder.energy;
  const done = s.company.product.queue[0].done;
  must(s, { type: 'founder/do', what: 'hack' });
  assert.equal(s.founder.energy, energy - 20);
  assert.ok(s.company.product.queue[0].done > done, 'hacking moves the build');
  while (s.founder.energy >= 20) must(s, { type: 'founder/do', what: 'hack' });
  refused(s, { type: 'founder/do', what: 'hack' });
  must(s, { type: 'founder/do', what: 'sleep' });
  assert.ok(s.founder.energy > 0);
  const tired = s.founder.energy;
  tick(s, {});
  assert.ok(s.founder.energy > tired, 'a new week brings energy back');
  assert.ok(s.founder.energy <= selectors.energy(s).max);
  for (const stat of STAT_IDS) assert.ok(s.founder.stats[stat] >= 1 && s.founder.stats[stat] <= 10);
  assert.ok(selectors.netWorth(s) >= s.founder.cash);
});

test('product: the queue builds the MVP, the launch opens the market', () => {
  const s = newCompany();
  refused(s, { type: 'product/launch', venue: 'chirper' });
  const start = must(s, { type: 'product/startBuild', kind: 'mvp' });
  assert.ok(start.need > 0);
  refused(s, { type: 'product/startBuild', kind: 'mvp' });
  run(s, 60);
  assert.equal(s.company.product.built, true, 'even with no hacking the MVP ships eventually');
  assert.ok(s.company.product.quality > 0);
  must(s, { type: 'product/launch', venue: 'chirper' });
  assert.equal(s.company.product.launched, true);
  const features = selectors.features(s);
  assert.ok(features.length >= 6 && features.every((f) => f.id && f.name && typeof f.points === 'number'));
  const next = features.find((f) => f.available);
  must(s, { type: 'product/startBuild', kind: 'feature', feature: next.id });
  const item = s.company.product.queue[0];
  must(s, { type: 'product/cancelBuild', id: item.id });
  assert.equal(s.company.product.queue.length, 0);
  must(s, { type: 'product/setTradeoff', tradeoff: 'speed' });
  assert.ok(selectors.pmf(s) >= 0 && selectors.pmf(s) <= 100);
  assert.ok(selectors.buildPointsPerWeek(s) > 0);
});

test('market: selling brings customers, customers bring revenue, price is checked', () => {
  const s = launched();
  assert.equal(selectors.mrr(s), 0);
  for (let w = 0; w < 6; w++) {
    while (s.founder.energy >= 20) if (!act(s, { type: 'founder/do', what: 'sell' }).ok) break;
    tick(s, {});
  }
  assert.ok(s.company.market.customers > 0, 'door to door works');
  assert.ok(selectors.mrr(s) > 0);
  assert.equal(selectors.arr(s), selectors.mrr(s) * 12);
  assert.ok(selectors.revenuePerWeek(s) > 0);
  refused(s, { type: 'market/setChannel', channel: 'social', level: 1 }); // channels open at Seed
  const big = atStage(3);
  const price = big.company.market.price;
  must(big, { type: 'market/setPrice', price: Math.round(price * 1.2) });
  assert.equal(big.company.market.price, Math.round(price * 1.2));
  for (const channel of CHANNELS) assert.ok(big.company.market.channels[channel], channel);
  const spend = must(big, { type: 'market/setChannel', channel: 'social', level: 2 }).spendPerWeek;
  assert.ok(spend > 0);
  assert.equal(selectors.costs(big).marketing, spend);
  const before = big.company.market.customers;
  run(big, 8);
  assert.ok(big.company.market.customers > before, 'marketing brings customers');
  assert.ok(big.company.market.history.length > 0);
});

test('team: hiring adds people and payroll, layoffs take them away', () => {
  const garage = newCompany();
  refused(garage, { type: 'team/hireBatch', role: 'eng', count: 2 });
  const s = atStage(3);
  const size = selectors.teamSize(s);
  const payroll = selectors.payrollPerWeek(s);
  must(s, { type: 'team/hireBatch', role: 'eng', count: 3 });
  assert.equal(selectors.teamSize(s), size + 3);
  assert.ok(selectors.payrollPerWeek(s) > payroll);
  assert.ok(selectors.teamSize(s) <= selectors.hqCapacity(s));
  refused(s, { type: 'team/hireBatch', role: 'eng', count: 500 }); // the office is only so big
  must(s, { type: 'team/jobBoard', role: 'design' });
  assert.ok(s.company.team.candidates.length >= 1);
  const candidate = s.company.team.candidates[0];
  must(s, { type: 'team/hire', id: candidate.id });
  assert.ok(s.company.team.key.some((p) => p.id === candidate.id));
  must(s, { type: 'team/setCulture', hours: 'crunch' });
  const morale = s.company.team.morale;
  must(s, { type: 'team/layoff', fraction: 0.5 });
  assert.ok(selectors.teamSize(s) < size + 4);
  assert.ok(s.company.team.morale < morale, 'layoffs hurt');
  for (const role of ROLES) assert.ok(s.company.team.headcount[role] >= 0);
});

test('finance: the weekly books add up, and running dry starts the countdown', () => {
  const s = atStage(3);
  const costs = selectors.costs(s);
  assert.deepEqual(Object.keys(costs).sort(), ['cogs', 'compute', 'marketing', 'payroll', 'rent', 'salary']);
  assert.equal(selectors.burnPerWeek(s), Object.values(costs).reduce((a, b) => a + b, 0));
  assert.equal(selectors.netPerWeek(s), selectors.revenuePerWeek(s) - selectors.burnPerWeek(s));
  const cash = s.company.cash;
  const net = selectors.netPerWeek(s);
  tick(s, {});
  assert.ok(Math.abs(s.company.cash - (cash + net)) <= Math.abs(net) * 0.25 + 500, `a week moves cash by about the net (${s.company.cash - cash} vs ${net})`);
  assert.equal(selectors.canAfford(s, s.company.cash + 1), false);
  assert.equal(selectors.canAfford(s, 1), true);
  must(s, { type: 'finance/setSalary', salary: 52_000 });
  assert.equal(selectors.costs(s).salary, 1083);

  const gate = selectors.stageProgress(s);
  assert.equal(gate.stage, 4);
  assert.ok(gate.progress >= 0 && gate.progress <= 1 && gate.text && venue(gate.venue));

  must(s, { type: 'debug/cash', amount: -(s.company.cash + 100_000) });
  assert.equal(selectors.runwayWeeks(s), 0);
  tick(s, {});
  assert.ok(s.company.fin.insolvency, 'insolvent');
  const modal = s.events.pending.find((m) => m.handler === 'finance/rescue');
  assert.ok(modal && modal.choices.some((c) => c.id === 'bridge' && !c.disabled));
  assert.ok(selectors.alerts(s).length > 0, 'the HUD is warned');
  must(s, { type: 'event/choose', id: modal.id, choice: 'bridge' });
  assert.ok(s.company.cash >= 0);
  assert.equal(s.company.fin.insolvency, null);
  assert.equal(s.events.pending.some((m) => m.handler === 'finance/rescue'), false);
});

test('funding: the cap table sums to one, investors must be met first, shares can be sold', () => {
  const s = atStage(4);
  const cap = s.company.cap;
  const total = cap.founder + cap.cofounder + cap.employees + cap.investors.reduce((a, i) => a + i.pct, 0);
  assert.ok(Math.abs(total - 1) < 1e-6, `cap table sums to ${total}`);
  assert.equal(selectors.founderStake(s), cap.founder);
  assert.equal(selectors.stakeValue(s), Math.round(selectors.valuation(s) * cap.founder));
  const investors = selectors.investors(s);
  assert.ok(investors.length >= 8);
  for (const inv of investors) assert.ok(inv.id && inv.name && inv.venue && typeof inv.canMeet === 'boolean' && typeof inv.canPitch === 'boolean');
  const control = selectors.boardControl(s);
  assert.equal(control.seats, s.company.board.seats.length);

  const personal = s.founder.cash;
  refused(s, { type: 'funding/secondary', pct: 0.02 }); // nobody has priced the company yet
  must(s, { type: 'debug/set', path: 'company.lastRound', value: { name: 'A', postMoney: selectors.valuation(s), week: s.week } });
  must(s, { type: 'funding/secondary', pct: 0.02 });
  assert.ok(s.founder.cash > personal, 'a secondary sale pays the founder, not the company');
  assert.ok(selectors.founderStake(s) < cap.founder + 1e-9);
  refused(s, { type: 'funding/secondary', pct: 0.02 }); // not twice in a row

  // Coffee, then a pitch: the pitch is a duel, and winning it puts a term sheet on the table.
  const target = investors.find((inv) => inv.canMeet && !inv.met);
  must(s, { type: 'travel/arrive', to: target.venue });
  const coffee = selectors.activitiesAt(s, target.venue, {}).find((a) => a.id === 'funding/coffee');
  assert.ok(coffee, 'coffee is offered where investors are');
  const who = coffee.options.find((o) => o.enabled);
  must(s, { type: 'venue/do', activity: 'funding/coffee', option: who.id });
  assert.equal(selectors.investors(s).find((inv) => inv.id === who.id).met, true);
});

test('rivals: they arrive with the stage, fight back, and their labs run on their own clock', () => {
  const s = atStage(3);
  run(s, 12);
  const active = s.rivals.filter((r) => r.active);
  assert.ok(active.length >= 1, 'a rival has appeared by Seed');
  const rival = active[0];
  refused(s, { type: 'rival/startMove', rival: rival.id, move: 'carpetBombing' });
  must(s, { type: 'debug/cash', amount: 5_000_000 });
  for (const c of [...s.conflicts]) must(s, { type: 'debug/set', path: 'conflicts', value: [] }); // a clean slate
  must(s, { type: 'rival/startMove', rival: rival.id, move: 'priceWar' });
  assert.equal(s.conflicts.length, 1);
  assert.equal(s.conflicts[0].attacker, 'player');
  const views = selectors.conflicts(s);
  assert.equal(views.length, 1);
  assert.ok(views[0].name && views[0].rivalName);
  refused(s, { type: 'rival/startMove', rival: rival.id, move: 'prBattle' }); // one fight per rival
  run(s, 30);
  assert.ok(s.conflicts.every((c) => c.weeksLeft >= 0));

  // The race clock: rival labs advance whatever the player does and somebody reaches 100 near the end.
  const idle = newCompany(8);
  must(idle, { type: 'debug/cash', amount: 10_000_000 });
  run(idle, 300);
  assert.equal(idle.week, 300);
  const race = selectors.race(idle);
  assert.ok(race.rivals.length >= 1, 'rival labs exist by week 300');
  assert.equal(race.you, null);
  assert.equal(race.leader, race.rivals[0].id);
  assert.ok(race.rivals[0].capability > 20 && race.rivals[0].capability < LAB.finish, `leading rival lab at ${race.rivals[0].capability}`);
});

test('scrutiny: shady causes raise the meter, levels follow, time lowers it', () => {
  const s = atStage(4);
  assert.equal(selectors.scrutinyLevel(s).id, 'clean');
  refused(s, { type: 'scrutiny/respond', option: 'fix' });
  must(s, { type: 'debug/set', path: 'company.scrutiny.value', value: 0 });
  const sys = SYSTEMS.find((x) => x.id === 'scrutiny');
  sys.addScrutiny(s, 45, 'fakeMetrics');
  assert.ok(s.company.scrutiny.value >= 40);
  assert.ok(selectors.scrutinyLevel(s).level >= 1);
  assert.equal(s.company.scrutiny.causes[0].id, 'fakeMetrics');
  const value = s.company.scrutiny.value;
  must(s, { type: 'debug/cash', amount: 50_000_000 });
  must(s, { type: 'scrutiny/respond', option: 'fix' });
  assert.ok(s.company.scrutiny.value < value, 'fixing the cause helps');
  sys.addScrutiny(s, 30, 'dataSale');
  const after = s.company.scrutiny.value;
  run(s, 4);
  assert.ok(s.company.scrutiny.value < after, 'attention fades');
  for (const track of ['industry', 'employer', 'public']) assert.ok(s.company.rep[track] >= 0 && s.company.rep[track] <= 100);
});

test('lab: it is built at the site, opens the race, and the last ten points are a choice', () => {
  const early = atStage(4);
  must(early, { type: 'travel/arrive', to: 'singularity-site' });
  assert.equal(act(early, { type: 'venue/do', activity: 'lab/build' }).ok, false, 'labs are for titans');
  const s = atStage(6);
  assert.equal(selectors.unlocked(s, 'lab'), true);
  assert.equal(s.company.lab, null);
  must(s, { type: 'debug/cash', amount: 20_000_000_000 });
  must(s, { type: 'travel/arrive', to: 'singularity-site' });
  must(s, { type: 'venue/do', activity: 'lab/build' });
  assert.equal(s.company.lab.built, false);
  run(s, 40);
  assert.equal(s.company.lab.built, true);
  assert.ok(selectors.stageProgress(s).ready, 'the lab is the gate to the last stage');
  must(s, { type: 'venue/do', activity: 'finance/lease' });
  assert.equal(s.company.stage, 7);
  assert.equal(selectors.unlocked(s, 'race'), true);
  const compute = s.company.lab.compute;
  must(s, { type: 'lab/buyCompute', units: 5 });
  assert.equal(s.company.lab.compute, compute + 5);
  must(s, { type: 'lab/setBudget', budgetPerWeek: s.company.lab.compute * 150_000, safetyShare: 0.5 });
  must(s, { type: 'lab/setPolicy', policy: 'audits', on: true });
  refused(s, { type: 'lab/finalChoice', choice: 'finish' }); // not at 90 yet
  run(s, 30);
  const race = selectors.race(s);
  assert.ok(race.you.capability > 0, 'research moves');
  assert.ok(race.you.alignment >= 0 && race.you.alignment <= 100);
  must(s, { type: 'debug/lab', capability: 89.9 });
  run(s, 6);
  assert.equal(s.company.lab.capability, LAB.finalChoiceAt, 'capability waits at 90 for the decision');
  assert.ok(s.events.pending.some((m) => m.handler === 'lab/final'), 'the final choice is asked');
});

test('events: a card is drawn from the deck, answered once, and its effects land', () => {
  const s = atStage(3);
  const def = EVENTS.find((e) => e.id === 'elevator-pitch');
  must(s, { type: 'debug/personal', amount: 20_000 });
  must(s, { type: 'debug/event', id: def.id });
  const modal = s.events.pending.at(-1);
  assert.equal(modal.handler, 'events/choice');
  assert.equal(modal.data.eventId, def.id);
  assert.deepEqual(modal.choices.map((c) => c.id), def.choices.map((c) => c.id));
  refused(s, { type: 'event/choose', id: modal.id, choice: 'no-such-choice' });
  const cash = s.founder.cash;
  must(s, { type: 'event/choose', id: modal.id, choice: 'invest' });
  assert.ok(s.founder.cash < cash, 'the cheque is written');
  assert.equal(s.events.pending.some((m) => m.id === modal.id), false);
  refused(s, { type: 'event/choose', id: modal.id, choice: 'invest' });
  assert.ok(s.events.seen[def.id] >= 1);
  // Left alone, the deck deals by itself and unanswered cards answer themselves.
  run(s, 60);
  assert.ok(Object.keys(s.events.seen).length >= 3, 'events happen over a year');
  assert.ok(s.events.pending.length <= CAPS.pending);
});

test('story: missions follow what the player does, acts follow the stage, Nova has something to say', () => {
  const s = newCompany();
  assert.equal(s.story.act, 1);
  assert.equal(s.story.missions.mvp.state, 'active');
  assert.equal(selectors.objectives(s)[0].id, 'mvp');
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  run(s, 60);
  assert.equal(s.story.missions.mvp.state, 'done');
  assert.ok(selectors.missions(s).filter((m) => m.state === 'active').length >= 1, 'the next mission starts');
  const later = atStage(5);
  run(later, 2);
  assert.ok(later.story.act >= 4, 'the act follows the stage');
  const tip = selectors.novaTip(later);
  assert.ok(tip === null || (typeof tip.text === 'string' && tip.text.length > 5));
  assert.ok(later.story.nova && typeof later.story.nova.warmth === 'number');
});

test('news: what happens makes headlines, newest first, complete sentences, capped', () => {
  const s = atStage(4);
  run(s, 80);
  assert.ok(s.news.length >= 10);
  assert.ok(s.news.length <= CAPS.news);
  for (let i = 1; i < s.news.length; i++) assert.ok(s.news[i - 1].week >= s.news[i].week, 'newest first');
  for (const item of s.news) {
    assert.ok(item.id && item.source && typeof item.week === 'number');
    assert.ok(item.text.length > 8 && !/[{}]|undefined|NaN|\[object/.test(item.text), item.text);
  }
  assert.ok(s.news.some((n) => n.about === 'stage' || /Test Co/.test(n.text)), 'the company is in the news');
});

test('venues: the founder is somewhere, every place offers something, activities are charged once', () => {
  const s = atStage(5);
  must(s, { type: 'debug/cash', amount: 100_000_000 });
  must(s, { type: 'debug/personal', amount: 1_000_000 });
  assert.equal(s.location.at, 'home');
  let offered = 0;
  for (const v of VENUES) {
    const first = !s.location.visited[v.id];
    const arrive = must(s, { type: 'travel/arrive', to: v.id });
    assert.equal(arrive.first, first);
    assert.equal(s.location.at, v.id);
    const list = selectors.activitiesAt(s, v.id, { night: false });
    for (const a of list) {
      offered += 1;
      assert.match(a.id, /^[a-z]+\/[A-Za-z]+$/);
      assert.ok(a.label && typeof a.enabled === 'boolean', `${v.id} ${a.id}`);
      assert.ok(a.cost && a.cost.energy >= 0 && a.cost.cash >= 0, `${a.id} cost`);
      if (!a.enabled) assert.ok(typeof a.reason === 'string' && a.reason.length > 3, `${a.id} at ${v.id} is disabled without a reason`);
      for (const o of a.options ?? []) assert.ok(o.id && o.label && typeof o.enabled === 'boolean', `${a.id} option`);
    }
  }
  assert.ok(offered > VENUES.length, 'the city is full of things to do');
  assert.deepEqual(selectors.activitiesAt(s, 'no-such-place', {}), []);

  // Somewhere else: the activity is refused. Here: it runs and the energy is charged once.
  must(s, { type: 'travel/arrive', to: 'home' });
  refused(s, { type: 'venue/do', activity: 'venues/interview' });
  must(s, { type: 'debug/energy' });
  const gym = selectors.activitiesAt(s, 'home', {}).find((a) => a.id === 'founder/gym');
  const energy = s.founder.energy;
  must(s, { type: 'venue/do', activity: 'founder/gym' });
  assert.equal(s.founder.energy, energy - gym.cost.energy);
  run(s, 3);
  assertJsonClean(s);
});

test('duel: a seeded conversation with a hand of moves, a grade, and a handler told the result', () => {
  for (const kind of DUEL_KINDS) {
    const s = atStage(3);
    refused(s, { type: 'duel/move', move: 'numbers' });
    must(s, { type: 'debug/duel', kind });
    assert.equal(s.duel.kind, kind);
    assert.equal(s.duel.hand.length, 4);
    assert.ok(s.duel.rounds >= 4 && s.duel.rounds <= 6);
    assert.ok(s.outbox.some((o) => o.kind === 'duel' && o.phase === 'start'));
    refused(s, { type: 'founder/do', what: 'sleep' }); // nothing else happens during a duel
    assert.equal(tick(s, {}).ok, false);
    refused(s, { type: 'duel/move', move: 'not-in-hand' });
    let result;
    let rounds = 0;
    while (s.duel) {
      const move = s.duel.hand.find((m) => m.risk === 'safe') ?? s.duel.hand[0];
      result = must(s, { type: 'duel/move', move: move.id });
      rounds += 1;
      assert.ok(rounds <= 6);
    }
    assert.equal(result.ended, true);
    assert.ok(['fail', 'pass', 'strong', 'legendary'].includes(result.grade));
    assert.ok(result.result.conviction >= 0 && result.result.conviction <= 100);
    assert.ok(s.outbox.some((o) => o.kind === 'duel' && o.phase === 'end'));
    assert.equal(s.duel, null);
  }
  // Same seed, same moves, same conversation.
  const replay = () => {
    const s = atStage(3, 9);
    must(s, { type: 'debug/duel', kind: 'pitch' });
    while (s.duel) must(s, { type: 'duel/move', move: s.duel.hand[0].id });
    return serialize(s);
  };
  assert.equal(replay(), replay());
  const quit = atStage(3);
  must(quit, { type: 'debug/duel', kind: 'negotiate' });
  assert.equal(must(quit, { type: 'duel/abandon' }).grade, 'fail');
  assert.equal(quit.duel, null);
});
