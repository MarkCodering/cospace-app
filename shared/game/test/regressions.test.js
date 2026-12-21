// One test per bug the foundation review found and fixed. The label in each name is the
// reviewer's finding (A = system builders, B = client builders, C = tester).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../index.js';
import { play } from '../bot.js';
import { newCompany, atStage, must, refused, run, goDo, answer, assertJsonClean, STATS } from './helpers.js';

const { selectors, systems, config, act, tick, drainOutbox, kit } = sim;

test('A8/C7: a handler that throws leaves no trace, and does not escape outside strict mode', () => {
  const s = atStage(3);
  must(s, { type: 'debug/set', path: 'company.market.channels', value: null }); // a state no handler expects
  const before = JSON.stringify(s);
  assert.throws(() => act(s, { type: 'market/setChannel', channel: sim.CHANNELS[0], level: 1 }));
  assert.equal(JSON.stringify(s), before, 'strict: thrown, and rolled back');
  try {
    config.strict = false;
    const result = act(s, { type: 'market/setChannel', channel: sim.CHANNELS[0], level: 1 });
    assert.equal(result.ok, false);
    assert.ok(result.error.length > 3 && typeof result.fault === 'string');
    assert.equal(s.log.at(-1).fault, 'act.market/setChannel', 'the fault is logged');
    assert.equal(JSON.stringify({ ...s, log: [] }), JSON.stringify({ ...JSON.parse(before), log: [] }), 'nothing else changed');
    // Values JSON cannot carry are refused, not thrown on.
    for (const odd of [Symbol('x'), 10n, Object.create(null), () => 1]) {
      const r = act(s, { type: 'market/setPrice', price: odd });
      assert.equal(r.ok, false);
    }
  } finally {
    config.strict = true;
  }
});

test('A10: a happening is an envelope { type, week, data }; payload fields cannot overwrite it', () => {
  const s = atStage(2);
  const item = kit.happen(s, 'founder.did', { type: 'sneaky', week: -5, what: 'test' });
  assert.equal(item.type, 'founder.did');
  assert.equal(item.week, s.week);
  assert.deepEqual(item.data, { type: 'sneaky', week: -5, what: 'test' });
  assert.throws(() => kit.happen(s, 'made.up', {}), /not registered/);
  tick(s);
  assert.equal(s.happenings.length, 0, 'delivered and cleared by the end of the tick');
});

test('B1: travel/arrive takes { venue, by }, charges the ride and says what is wrong with a bad payload', () => {
  const s = atStage(3);
  assert.match(refused(s, { type: 'travel/arrive', to: 'bank' }).error, /venue/i);
  assert.match(refused(s, { type: 'travel/arrive', venue: 'bank', by: 'rocket' }).error, /drive|ride|way/i);
  const fare = selectors.cabFare(s, 'home', 'bank');
  assert.ok(fare > 0);
  const personal = s.founder.cash;
  const rides = selectors.rides(s, 'bank');
  assert.ok(rides.some((r) => r.by === 'drive') && rides.every((r) => typeof r.enabled === 'boolean' && typeof r.label === 'string'));
  if (rides.find((r) => r.by === 'cab')?.enabled) {
    must(s, { type: 'travel/arrive', venue: 'bank', by: 'cab' });
    assert.equal(s.founder.cash, personal - fare, 'the cab is paid from personal cash');
    assert.equal(s.location.at, 'bank');
  }
});

test('B2/C17: decisions stay pending until answered; information does not; an expired card says it closed', () => {
  const s = atStage(3);
  drainOutbox(s);
  kit.show(s, { type: 'result', title: 'FYI', body: 'Nothing to decide.' });
  const info = s.outbox.find((o) => o.kind === 'modal').modal;
  assert.equal(info.pending, false);
  assert.equal(s.events.pending.some((m) => m.id === info.id), false);
  assert.match(refused(s, { type: 'event/choose', id: info.id, choice: 'ok' }).error, /no longer|not waiting|decision/i);
  must(s, { type: 'debug/event', id: sim.data.events.EVENTS[0].id });
  const card = s.events.pending.at(-1);
  assert.equal(card.pending, true);
  must(s, { type: 'debug/set', path: `events.pending.${s.events.pending.length - 1}.blocking`, value: false });
  must(s, { type: 'debug/set', path: `events.pending.${s.events.pending.length - 1}.expiresWeek`, value: s.week + 1 });
  drainOutbox(s);
  run(s, 3);
  assert.equal(s.events.pending.some((m) => m.id === card.id), false, 'the card expired');
  assert.ok(drainOutbox(s).some((o) => o.kind === 'modalClosed' && o.id === card.id), 'and the interface was told');
});

test('B4: the duel shows what a move is worth and remembers the last exchange as an object', () => {
  const s = atStage(3);
  must(s, { type: 'debug/duel', kind: 'pitch' });
  for (const move of s.duel.hand) {
    assert.ok(move.id && move.label && move.risk, JSON.stringify(move));
    if (move.id !== 'words') assert.ok(Number.isFinite(move.gain) || Number.isFinite(move.odds) || Number.isFinite(move.expected), `${move.id} has no number to show`);
  }
  assert.equal(s.duel.last, null);
  const move = s.duel.hand.find((m) => m.id !== 'words');
  const result = must(s, { type: 'duel/move', move: move.id });
  assert.equal(typeof result.delta, 'number');
  if (s.duel) {
    assert.equal(s.duel.last.move, move.id);
    assert.equal(typeof s.duel.last.delta, 'number');
  }
});

test('B5/C14: the Rich List is there from week 0 and follows the peers list, which is cleaned on the way in', () => {
  const s = newCompany();
  assert.ok(s.richList.length > 5, 'week 0 has a list');
  assert.ok(selectors.richList(s).some((row) => row.kind === 'you' && row.rank >= 1));
  const biz = selectors.publicSnapshot(atStage(6, 3));
  must(s, { type: 'city/peers', peers: [{ id: 'p1', name: 'Ada', biz }, { id: 'p1', name: 'Ada again', biz }, { id: '', name: 'Nobody', biz }, { id: 'you', name: 'Imposter', biz: { ...biz, sandbox: true } }] });
  assert.equal(s.peers.length, 1, 'duplicates, empty ids and sandbox games are dropped');
  assert.ok(s.richList.some((row) => row.id === 'peer:p1' && row.kind === 'peer'), 'the peer is on the list at once');
  assert.equal(selectors.rank(s) >= 1, true);
});

test('B6: an activity that needs an option says so, and a disabled option says why', () => {
  const s = atStage(4);
  const shop = selectors.activitiesAt({ ...s, location: { ...s.location, at: 'car-dealer' } }, 'car-dealer', {}).find((a) => a.id === 'life/shop');
  assert.equal(shop.needsOption, true);
  for (const o of shop.options) assert.ok(o.enabled || (typeof o.reason === 'string' && o.reason.length > 3), `${o.id} is disabled without a reason`);
  assert.equal(goDo(s, 'car-dealer', 'life/shop').ok, false, 'no option, no purchase');
  const lab = atStage(7);
  const compute = selectors.activitiesAt({ ...lab, location: { ...lab.location, at: 'datacenter' } }, 'datacenter', {}).find((a) => a.id === 'lab/compute');
  if (compute) for (const o of compute.options ?? []) assert.ok(o.enabled || o.reason, `${o.id} is disabled without a reason`);
});

test('B9/C11: lab/setBudget checks both numbers before writing either; a refused build takes no id', () => {
  const s = atStage(7);
  const lab = { ...s.company.lab };
  refused(s, { type: 'lab/setBudget', budgetPerWeek: 5_000_000, safetyShare: 7 });
  refused(s, { type: 'lab/setBudget', budgetPerWeek: -1, safetyShare: 0.5 });
  assert.equal(s.company.lab.budgetPerWeek, lab.budgetPerWeek);
  const seq = s.seq;
  refused(s, { type: 'product/startBuild', kind: 'teleporter' });
  refused(s, { type: 'product/startBuild', kind: 'feature', feature: 'no-such-feature' });
  assert.equal(s.seq, seq);
});

test('B11: sounds are sent, and a career that ends mid-conversation closes the duel', () => {
  const s = atStage(3);
  drainOutbox(s);
  must(s, { type: 'debug/duel', kind: 'pitch' });
  must(s, { type: 'debug/ending', id: 'bankrupt' });
  const out = drainOutbox(s);
  assert.equal(s.duel, null);
  assert.ok(out.some((o) => o.kind === 'duel' && o.phase === 'end'), 'the duel screen is told to close');
  assert.ok(out.some((o) => o.kind === 'sound' && o.id === 'ending'));
  assert.throws(() => kit.sound(s, 'kazoo'), /not a sound/);
});

test('B12/C10/C13: names are cleaned where they enter: no markup, no invisible or reversing characters, no megabytes', () => {
  const evil = '\u202Eevil\u200B<b>Co</b>\u0007';
  const s = sim.createGame({ seed: 3, founder: { name: evil } });
  assert.ok(!/[\u202E\u200B<>\u0007]/.test(s.founder.name));
  must(s, { type: 'create/company', industry: 'saas', name: `  Acme ${evil}  `, tagline: 'x', background: 'dropout', stats: STATS });
  assert.ok(!/[\u202E\u200B<>\u0007]/.test(s.company.name));
  refused(sim.createGame({ seed: 4 }), { type: 'create/company', industry: 'saas', name: '\u200B\u200B', stats: STATS });
  must(sim.createGame({ seed: 4 }), { type: 'create/company', industry: 'saas', name: '🚀'.repeat(15), stats: STATS }); // 15 characters, not 30
  const emoji = sim.createGame({ seed: 4 });
  must(emoji, { type: 'create/company', industry: 'saas', name: '🚀 Rocket', stats: STATS });
  assert.equal(emoji.company.logo.glyph, '🚀', 'the glyph is a whole character');
  const snap = selectors.publicSnapshot(s);
  assert.deepEqual(sim.sanitizePublic(snap), snap, 'the game\'s own snapshot passes its own door unchanged');
  const started = process.hrtime.bigint();
  const big = sim.sanitizePublic({ ...snap, company: 'x'.repeat(5_000_000), headline: '\u202E'.repeat(5_000_000) });
  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 250, 'a huge field is cut before it is processed');
  assert.ok(big === null || big.company.length <= sim.PUBLIC_LIMITS.company);
  assert.equal(sim.cleanText('a\u202Eb\u200Dc'), 'abc');
});

test('C1: ids that are properties of every object are not ids', () => {
  for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    const s = atStage(4);
    for (const action of [
      { type: 'travel/arrive', venue: key, by: 'drive' },
      { type: 'travel/arrive', venue: 'bank', by: key },
      { type: 'market/setChannel', channel: key, level: 1 },
      { type: 'market/setPricing', pricing: key },
      { type: 'board/setGoal', guidance: key },
      { type: 'board/setGoal', goal: key },
      { type: 'team/hireBatch', role: key, count: 1 },
      { type: 'team/setCulture', hours: key },
      { type: 'rival/startMove', rival: key, move: key },
      { type: 'scrutiny/respond', option: key },
      { type: 'life/buy', id: key },
      { type: 'life/getaway', id: key },
      { type: 'ops/open', kind: key, venue: key, mode: key },
      { type: 'corp/lobby', issue: key },
      { type: 'corp/expand', region: key },
      { type: 'lab/setPolicy', policy: key, on: true },
      { type: 'venue/do', venue: key, activity: key },
      { type: 'venue/do', venue: 'home', activity: key },
      { type: 'event/choose', id: key, choice: key },
      { type: 'debug/event', id: key },
      { type: 'debug/ending', id: key },
      { type: 'debug/set', path: `company.${key}.x`, value: 1 },
      { type: 'debug/set', path: '__proto__.polluted', value: 1 },
      { type: key },
    ]) refused(s, action);
    assert.equal(sim.data.venues.venue(key), undefined);
    assert.throws(() => sim.effects.check(s, { [key]: 1 }), /Unknown condition/);
    assert.throws(() => sim.effects.applyEffects(s, [{ [key]: 1 }]), /Unknown effect/);
  }
  assert.equal({}.polluted, undefined);
});

test('C4: the pause at the end of the race is a real cost: limited, and not twice at once', () => {
  const s = atStage(7);
  must(s, { type: 'debug/set', path: 'company.lab.capability', value: 89.9 });
  must(s, { type: 'debug/set', path: 'company.lab.alignment', value: 30 });
  must(s, { type: 'debug/cash', amount: 50_000_000_000 });
  for (let i = 0; i < 8 && !s.events.pending.some((m) => m.handler === 'lab/final'); i++) tick(s);
  must(s, { type: 'lab/finalChoice', choice: 'pause' });
  const alignment = s.company.lab.alignment;
  refused(s, { type: 'lab/finalChoice', choice: 'pause' }); // already paused
  assert.equal(s.company.lab.alignment, alignment);
  let pauses = 1;
  for (let i = 0; i < 200 && s.mode === 'play' && pauses < 10; i++) {
    tick(s);
    for (const m of [...s.events.pending]) if (m.blocking && m.handler !== 'lab/final') answer(s, m.id);
    if (act(s, { type: 'lab/finalChoice', choice: 'pause' }).ok) pauses += 1;
  }
  assert.ok(pauses <= systems.lab.TUNING.pause.max, `${pauses} pauses`);
});

test('C5: laying off a department cuts that department', () => {
  const s = atStage(4);
  const before = { ...s.company.team.headcount };
  const role = sim.ROLES.find((r) => before[r] >= 4);
  const other = sim.ROLES.filter((r) => r !== role);
  must(s, { type: 'team/layoff', role, count: 3 });
  assert.equal(s.company.team.headcount[role], before[role] - 3);
  for (const r of other) assert.equal(s.company.team.headcount[r], before[r], `${r} was not touched`);
  refused(s, { type: 'team/layoff', role, count: 0 });
  refused(s, { type: 'team/layoff', role: 'wizard', count: 1 });
});

test('C6: a gift split into slices is worth no more than the gift', () => {
  const whole = atStage(5, 9);
  const sliced = atStage(5, 9);
  for (const s of [whole, sliced]) must(s, { type: 'debug/cash', amount: 1_000_000, personal: true });
  const rep = whole.company.rep.public;
  must(whole, { type: 'life/donate', amount: 20_000 });
  for (let i = 0; i < 200; i++) if (!act(sliced, { type: 'life/donate', amount: 100 }).ok) break;
  assert.ok(sliced.company.rep.public - rep <= (whole.company.rep.public - rep) * 1.25 + 0.5, `sliced ${sliced.company.rep.public - rep} vs whole ${whole.company.rep.public - rep}`);
});

test('C8: after the last priced round a company can still raise: an extension, and a growth investor at stage 4', () => {
  assert.ok(sim.data.investors.INVESTORS.find((i) => i.id === 'marguerite').minStage <= 4);
  const s = atStage(4, 6);
  must(s, { type: 'debug/set', path: 'company.round', value: 'C' });
  must(s, { type: 'debug/set', path: 'company.lastRound', value: { name: 'C', postMoney: 300_000_000, week: s.week } });
  const open = () => selectors.investors(s).filter((inv) => inv.minStage <= 4 && inv.round);
  assert.ok(open().some((inv) => inv.round !== 'C'), 'somebody at stage 4 writes the next cheque');
  // And once the last round is old enough, the same round can be extended.
  must(s, { type: 'debug/set', path: 'company.round', value: 'growth' });
  assert.equal(open().length, 0, 'not right after closing it');
  must(s, { type: 'debug/set', path: 'company.lastRound.week', value: s.week - systems.funding.TUNING.pitch.extensionWeeks });
  assert.ok(open().some((inv) => inv.round === 'growth'), 'an extension of the last round');
});

test('C12: no negative zero in the state or in a snapshot', () => {
  const s = atStage(7);
  must(s, { type: 'lab/setBudget', budgetPerWeek: 0, safetyShare: 0 });
  act(s, { type: 'market/setChannel', channel: sim.CHANNELS[0], level: -0.5 });
  act(s, { type: 'finance/setSalary', salary: -0 });
  assertJsonClean(s);
  const snap = sim.sanitizePublic({ ...selectors.publicSnapshot(s), mrr: -0, netWorth: -0.2 });
  if (snap) assert.ok(Object.values(snap).every((v) => !Object.is(v, -0)));
});

test('C15: lists a player can grow by hand have a cap', () => {
  const s = atStage(6, 5, 'hardware');
  must(s, { type: 'debug/cash', amount: 1e11 });
  must(s, { type: 'debug/cash', amount: 1e9, personal: true });
  for (let i = 0; i < 80; i++) act(s, { type: 'life/angel', amount: 1000, name: `Tiny ${i}` });
  assert.ok(s.founder.angel.length <= sim.CAPS.angels);
  const kind = selectors.ops(s).kinds.find((k) => k.venues.length && k.capacity > 0);
  for (let i = 0; i < 80; i++) act(s, { type: 'ops/open', kind: kind.id, venue: kind.venues[i % kind.venues.length], mode: 'rent' });
  assert.ok(s.company.ops.facilities.length <= sim.CAPS.facilities);
  assert.ok(Number.isFinite(selectors.opsCapacity(s)));
  for (let i = 0; i < 60; i++) systems.funding.sellNewShares?.(s, 0.001, `holder-${i}`, `Holder ${i}`);
  assert.ok(s.company.cap.investors.length <= systems.funding.TUNING.maxHolders + 1);
  assertJsonClean(s);
});

test('C16/C19/A11: what happens at a place has no back door; removed actions are unknown', () => {
  const s = atStage(6);
  for (const type of ['funding/ipo', 'funding/boardVote', 'lab/build', 'founder/do', 'story/choose', 'hq/move', 'p2p/offer', 'p2p/receive', 'funding/guidance']) {
    assert.ok(!sim.actionTypes().includes(type), `${type} is still an action`);
    assert.match(refused(s, { type }).error, /Nobody knows how/);
  }
  // The activity applies the gates: a burned-out founder cannot break ground on the lab.
  must(s, { type: 'debug/cash', amount: 50_000_000_000 });
  const at = (state) => selectors.activitiesAt({ ...state, location: { ...state.location, at: 'singularity-site' } }, 'singularity-site', {}).find((a) => a.id === 'lab/build');
  assert.equal(at(s).enabled, true);
  must(s, { type: 'debug/set', path: 'founder.burnoutWeeks', value: 3 });
  assert.ok(at(s).enabled === false && /burn/i.test(at(s).reason), at(s).reason);
  assert.equal(goDo(s, 'singularity-site', 'lab/build').ok, false);
});

test('C18: when the clock runs out the ending says what happened', () => {
  // Nobody finished and the player's lab leads: not "second".
  const lead = atStage(7, 3);
  must(lead, { type: 'debug/set', path: 'company.lab.capability', value: 80 });
  must(lead, { type: 'debug/set', path: 'company.lab.alignment', value: 90 });
  for (const r of lead.rivals) if (r.lab) must(lead, { type: 'debug/set', path: `rivals.${lead.rivals.indexOf(r)}.lab.capability`, value: 10 });
  must(lead, { type: 'debug/set', path: 'week', value: sim.TOTAL_WEEKS - 1 });
  must(lead, { type: 'debug/cash', amount: 1e11 });
  for (let i = 0; i < 3 && lead.mode === 'play'; i++) tick(lead);
  assert.equal(lead.mode, 'ended');
  assert.notEqual(lead.ending.id, 'second');
  assert.equal(lead.ending.reason, 'timeUp');
  // Nobody finished and a rival leads: second, but nobody "reached" anything.
  const behind = atStage(4, 3);
  must(behind, { type: 'debug/set', path: 'week', value: sim.TOTAL_WEEKS - 1 });
  for (const r of behind.rivals) if (r.lab) must(behind, { type: 'debug/set', path: `rivals.${behind.rivals.indexOf(r)}.lab.capability`, value: 40 });
  for (let i = 0; i < 3 && behind.mode === 'play'; i++) tick(behind);
  assert.equal(behind.ending.id, 'second');
  assert.ok(!/reached the Singularity first/i.test(behind.ending.text), behind.ending.text);
});

test('C20: debug actions clamp what they are given', () => {
  const s = atStage(5);
  must(s, { type: 'debug/cash', amount: 1e308 });
  assert.ok(s.company.cash <= 2e12);
  must(s, { type: 'debug/cash', amount: 1e308, personal: true });
  assert.ok(s.founder.cash <= 2e12);
  refused(s, { type: 'debug/cash', amount: 'lots' });
  refused(s, { type: 'debug/set', path: 'company.cash', value: Infinity });
  refused(s, { type: 'debug/set', path: 'company.cash', value: undefined });
  assert.ok(sim.sanitizePublic(selectors.publicSnapshot(s)), 'the snapshot still passes the door');
  assertJsonClean(s);
});

test('A14/B13: after the end there are no goals; founding again keeps the calendar, the economy and the rivals', () => {
  const s = atStage(4, 12);
  run(s, 20);
  must(s, { type: 'debug/ending', id: 'walkaway' });
  assert.deepEqual(selectors.objectives(s), []);
  const week = s.week;
  const economy = JSON.stringify(s.economy);
  const rivals = s.rivals.filter((r) => r.active).map((r) => r.id);
  const again = act(s, { type: 'game/foundAgain' });
  if (again.ok) {
    assert.equal(s.mode, 'create');
    assert.equal(s.week, week, 'the calendar goes on');
    assert.equal(JSON.stringify(s.economy), economy);
    assert.deepEqual(s.rivals.filter((r) => r.active).map((r) => r.id), rivals);
    must(s, { type: 'create/company', industry: 'fintech', name: 'Second Act', stats: STATS });
    assert.equal(s.company.foundedWeek, week);
    assert.ok(s.company.stage >= 1);
    const out = play(s, { weeks: 10 });
    assert.ok(out.weeks >= 10 || out.ended);
  } else {
    assert.match(again.error, /./);
  }
});

test('G.6: nothing can go badly wrong in the garage: no scrutiny, no bankruptcy before stage 2', () => {
  const s = newCompany(2);
  must(s, { type: 'debug/cash', amount: -5000 });
  run(s, 30);
  assert.equal(s.mode, 'play');
  assert.equal(s.company.fin.insolvency, null);
  assert.ok(s.company.cash >= 0);
  assert.equal(s.company.scrutiny.value, 0);
});

test('B6: what an activity gives back is an object, and an option only has a reason when it is disabled', () => {
  for (const stage of [1, 3, 5, 7]) {
    const s = atStage(stage, stage);
    for (const v of sim.data.venues.VENUES) {
      for (const a of selectors.activitiesAt(s, v.id, { night: true })) {
        if ('gain' in a) assert.equal(typeof a.gain, 'object', `${a.id}.gain`);
        for (const key of Object.keys(a.gain ?? {})) assert.ok(['energy', 'stress', 'text'].includes(key), `${a.id}.gain.${key}`);
        assert.deepEqual(Object.keys(a.cost).sort(), ['cash', 'energy', 'personal'], `${a.id}.cost`);
        for (const o of a.options ?? []) {
          assert.equal(typeof o.enabled, 'boolean', `${a.id}/${o.id}`);
          if (o.enabled) assert.ok(!('reason' in o), `${a.id}/${o.id} is enabled and has a reason`);
          else assert.ok(typeof o.reason === 'string' && o.reason.length > 3, `${a.id}/${o.id} is disabled without a reason`);
        }
      }
    }
  }
  // Without `payload.option`, an activity with options takes the first one that is open (or says it needs one).
  for (const stage of [3, 5]) {
    for (const v of sim.data.venues.VENUES) {
      const probe = atStage(stage, 7);
      for (const a of selectors.activitiesAt(probe, v.id, {})) {
        if (!a.enabled || !a.options) continue;
        const s = atStage(stage, 7);
        must(s, { type: 'debug/set', path: 'location.at', value: v.id });
        const seen = [];
        const real = sim.activities().get(a.id).value;
        sim.SYSTEMS.push({ id: 'zzspy', venueActivities: [{ ...real, id: 'zzspy/x', run: (state, venue, payload) => void seen.push(payload.option) }] });
        sim.resetTables();
        try {
          const result = act(s, { type: 'venue/do', venue: v.id, activity: 'zzspy/x' });
          const first = a.options.find((o) => o.enabled);
          if (a.needsOption || !first) assert.equal(result.ok, false, `${a.id} at ${v.id}`);
          else assert.deepEqual(seen, [first.id], `${a.id} at ${v.id} takes its first open option`);
        } finally {
          sim.SYSTEMS.pop();
          sim.resetTables();
        }
      }
    }
  }
  // A description that does not fit is a programming error under strict mode.
  sim.SYSTEMS.push({ id: 'zzbad', venueActivities: [{ id: 'zzbad/x', group: 'work', where: (state, v) => v.id === 'mission-cafe', describe: () => ({ label: 'X', gain: 'Lots' }), run: () => {} }] });
  sim.resetTables();
  try {
    assert.throws(() => selectors.activitiesAt(atStage(2), 'mission-cafe', {}), /gain/);
  } finally {
    sim.SYSTEMS.pop();
    sim.resetTables();
  }
});

test('B2: an inbox that overflows answers its oldest card with the fallback and says why', () => {
  const s = atStage(3);
  drainOutbox(s);
  const ids = [];
  for (let i = 0; i < sim.CAPS.pending + 2; i++) ids.push(kit.raise(s, { type: 'event', title: `Card ${i}`, body: '', blocking: false, choices: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }).id);
  tick(s);
  const closed = drainOutbox(s).filter((o) => o.kind === 'modalClosed' && ids.includes(o.id));
  assert.ok(closed.length >= 2);
  for (const item of closed) {
    assert.equal(item.reason, 'crowded');
    assert.equal(item.choice, 'b', 'the last choice is the fallback');
  }
  assert.ok(s.events.pending.length <= sim.CAPS.pending);
});
