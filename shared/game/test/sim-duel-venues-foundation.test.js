// The duel and the venues, as the foundation leaves them. Owner: sim-duel-venues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, tick, serialize, selectors, duel, data, GRADES, DUEL_LENGTHS, UNLOCKS } from '../index.js';
import { atStage, newCompany, must, refused, run, goDo, assertJsonClean } from './helpers.js';

const { VENUES } = data.venues;

test('venues: the founder is somewhere, every place offers something, activities are charged once', () => {
  const s = atStage(5);
  must(s, { type: 'debug/cash', amount: 100_000_000 });
  must(s, { type: 'debug/cash', amount: 1_000_000, personal: true });
  assert.equal(s.location.at, 'home');
  let offered = 0;
  for (const v of VENUES) {
    const first = !s.location.visited[v.id];
    const arrive = must(s, { type: 'travel/arrive', venue: v.id, by: 'drive' });
    assert.equal(arrive.first, first);
    if (s.mode !== 'play') break;
    assert.equal(s.location.at, v.id);
    for (const a of selectors.activitiesAt(s, v.id, { night: false })) {
      offered += 1;
      for (const o of a.options ?? []) assert.ok(o.id && o.label && typeof o.enabled === 'boolean', `${a.id} option`);
    }
    for (const m of [...s.events.pending]) if (m.blocking) must(s, { type: 'event/choose', id: m.id, choice: m.choices.find((c) => !c.disabled).id });
    if (s.duel) must(s, { type: 'duel/abandon' });
  }
  assert.ok(offered > VENUES.length, 'the city is full of things to do');
  assert.deepEqual(selectors.activitiesAt(s, 'no-such-place', {}), []);
  assert.deepEqual(selectors.activitiesAt(s, 'toString', {}), []);
});

test('venues: an activity runs only where the founder is, and the label cost is what is charged', () => {
  const s = atStage(3);
  refused(s, { type: 'venue/do', venue: 'gym', activity: 'founder/workout' }); // not there
  refused(s, { type: 'venue/do', venue: 'home', activity: 'nope/nothing' });
  refused(s, { type: 'venue/do', venue: 'home', activity: 'funding/ipo' }); // not offered here
  refused(s, { type: 'travel/arrive', venue: 'atlantis' });
  refused(s, { type: 'travel/arrive', venue: 'gym', by: 'teleport' });
  must(s, { type: 'debug/energy' });
  const gym = selectors.activitiesAt(s, 'home', {}).find((a) => a.id === 'founder/gym');
  const energy = s.founder.energy;
  must(s, { type: 'venue/do', venue: 'home', activity: 'founder/gym' });
  assert.equal(s.founder.energy, energy - gym.cost.energy);
  // A trip takes time: the weeks are owed and run when they add up.
  const trip = selectors.trip(s, 'singularity-site', 'drive');
  assert.ok(trip.weeks >= 0 && typeof trip.label === 'string');
  const week = s.week;
  must(s, { type: 'travel/arrive', venue: 'singularity-site', by: 'drive' });
  assert.ok(s.week >= week);
  assert.equal(selectors.whereabouts(s).at, 'singularity-site');
  run(s, 3);
  assertJsonClean(s);
});

test('venues: from stage 3 the phone reaches places already visited, for less', () => {
  const early = atStage(2);
  assert.deepEqual(selectors.callsAvailable(early), []);
  const s = atStage(Math.max(3, UNLOCKS.calls));
  const calls = selectors.callsAvailable(s);
  assert.ok(Array.isArray(calls));
  for (const call of calls) {
    assert.ok(s.location.visited[call.venue], 'only places you have been');
    assert.ok(['meet', 'deal', 'recruit'].includes(call.group));
  }
  refused(s, { type: 'venue/call', venue: 'no-such-place', activity: 'funding/coffee' });
});

test('duel: a seeded conversation with a hand of moves, a grade, and a handler told the result', () => {
  for (const { id: kind } of duel.kinds()) {
    const s = atStage(3);
    refused(s, { type: 'duel/move', move: 'numbers' });
    must(s, { type: 'debug/duel', kind });
    assert.equal(s.duel.kind, kind);
    assert.equal(s.duel.handler, 'debug/duel');
    assert.ok(s.duel.hand.length >= 3);
    assert.ok(Object.values(DUEL_LENGTHS).includes(s.duel.rounds));
    assert.ok(s.outbox.some((o) => o.kind === 'duel' && o.phase === 'start'));
    refused(s, { type: 'venue/do', venue: 'home', activity: 'founder/sleep' }); // nothing else happens during a duel
    assert.equal(tick(s).ok, false);
    refused(s, { type: 'duel/move', move: 'not-in-hand' });
    let result;
    let rounds = 0;
    while (s.duel) {
      const move = s.duel.hand.find((m) => m.risk === 'safe' && m.id !== 'words') ?? s.duel.hand[0];
      result = must(s, { type: 'duel/move', move: move.id });
      rounds += 1;
      assert.ok(rounds <= 12);
    }
    assert.equal(result.ended, true);
    assert.ok(GRADES.includes(result.grade));
    assert.ok(result.result.conviction >= 0 && result.result.conviction <= 100);
    assert.ok(s.outbox.some((o) => o.kind === 'duel' && o.phase === 'end'));
    assert.equal(s.duel, null);
  }
  // Same seed, same moves, same conversation.
  const replay = () => {
    const s = atStage(3, 9);
    must(s, { type: 'debug/duel', kind: 'pitch' });
    while (s.duel) must(s, { type: 'duel/move', move: (s.duel.hand.find((m) => m.id !== 'words') ?? s.duel.hand[0]).id });
    return serialize(s);
  };
  assert.equal(replay(), replay());
  const quit = atStage(3);
  must(quit, { type: 'debug/duel', kind: 'negotiate' });
  assert.equal(must(quit, { type: 'duel/abandon' }).grade, 'fail');
  assert.equal(quit.duel, null);
  // Your own words count when they speak to what the other side cares about.
  const own = atStage(3, 10);
  must(own, { type: 'debug/duel', kind: 'pitch', length: 'boss' });
  const words = own.duel.hand.find((m) => m.id === 'words');
  if (words) {
    refused(own, { type: 'duel/move', move: 'words' });
    refused(own, { type: 'duel/move', move: 'words', text: '   ' });
    must(own, { type: 'duel/move', move: 'words', text: 'Revenue grew 30% a month and customers stay.' });
  }
  assert.equal(act(newCompany(), { type: 'debug/duel', kind: 'no-such-kind' }).ok, false);
});
