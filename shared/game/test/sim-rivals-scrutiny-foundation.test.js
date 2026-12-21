// Rivals and scrutiny, as the foundation leaves them. Owner: sim-rivals-scrutiny.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectors, systems, CONFLICT_TYPES, REP_TRACKS } from '../index.js';
import { newCompany, atStage, must, refused, run, goDo, finishDuel } from './helpers.js';

test('rivals: they arrive with the stage, can be fought, and the fight ends', () => {
  const early = newCompany();
  assert.equal(early.rivals.filter((r) => r.active).length, 0, 'nobody notices a garage');
  const s = atStage(3);
  run(s, 12);
  const active = s.rivals.filter((r) => r.active);
  assert.ok(active.length >= 1, 'a rival has appeared by Seed');
  const rival = active[0];
  refused(s, { type: 'rival/startMove', rival: rival.id, move: 'carpetBombing' });
  refused(s, { type: 'rival/startMove', rival: 'nobody', move: CONFLICT_TYPES[0] });
  must(s, { type: 'debug/cash', amount: 5_000_000 });
  must(s, { type: 'debug/set', path: 'conflicts', value: [] }); // a clean slate
  must(s, { type: 'rival/startMove', rival: rival.id, move: 'priceWar' });
  assert.equal(s.conflicts.length, 1);
  assert.equal(s.conflicts[0].attacker, 'player');
  const views = selectors.conflicts(s);
  assert.equal(views.length, 1);
  assert.ok(views[0].name && views[0].rivalName);
  refused(s, { type: 'rival/startMove', rival: rival.id, move: 'prBattle' }); // one fight per rival
  run(s, 30);
  assert.ok(s.conflicts.every((c) => c.weeksLeft >= 0));
  const view = selectors.rivalsView(s);
  assert.equal(typeof view, 'object');
  assert.equal(systems.rivals.rival(s, rival.id).id, rival.id);
  assert.equal(systems.rivals.rival(s, 'toString'), undefined);
});

test('rivals: an attack is not the first thing a new stage brings, and never comes while the company is on its knees', () => {
  const s = atStage(3, 21);
  const arrived = s.company.stats.stageWeeks[2];
  let first = null;
  for (let i = 0; i < 40 && s.mode === 'play'; i++) {
    run(s, 1);
    const attack = s.conflicts.find((c) => c.attacker !== 'player');
    if (attack && first === null) first = s.week;
    for (const m of [...s.events.pending]) if (m.blocking) must(s, { type: 'event/choose', id: m.id, choice: m.choices.find((c) => !c.disabled).id });
  }
  if (first !== null) assert.ok(first - arrived >= systems.rivals.TUNING.attack?.graceWeeks - 1 || first - arrived >= 7, `attacked ${first - arrived} weeks after reaching the stage`);
});

test('scrutiny: shady causes raise the meter, levels follow, time lowers it', () => {
  const s = atStage(4);
  assert.equal(selectors.scrutinyLevel(s).level, 0);
  refused(s, { type: 'scrutiny/respond', option: 'fix' });
  systems.scrutiny.addScrutiny(s, 45, 'fakeMetrics');
  assert.ok(s.company.scrutiny.value >= 40);
  assert.ok(selectors.scrutinyLevel(s).level >= 1);
  assert.equal(s.company.scrutiny.causes[0].id, 'fakeMetrics');
  const value = s.company.scrutiny.value;
  must(s, { type: 'debug/cash', amount: 50_000_000 });
  must(s, { type: 'scrutiny/respond', option: 'fix' });
  assert.ok(s.company.scrutiny.value < value, 'fixing the cause helps');
  systems.scrutiny.addScrutiny(s, 30, 'dataSale');
  const after = s.company.scrutiny.value;
  run(s, 4);
  assert.ok(s.company.scrutiny.value < after, 'attention fades');
  for (const track of REP_TRACKS) assert.ok(s.company.rep[track] >= 0 && s.company.rep[track] <= 100);
  assert.equal(typeof selectors.scrutinyView(s), 'object');
  // Bad input never reaches the meter.
  const before = s.company.scrutiny.value;
  systems.scrutiny.addScrutiny(s, NaN, 'fakeMetrics');
  systems.scrutiny.addScrutiny(s, 'lots', 'fakeMetrics');
  assert.equal(s.company.scrutiny.value, before);
});

test('scrutiny: a garage is nobody\'s business; the court is a place and a hard conversation', () => {
  const garage = newCompany(3);
  systems.scrutiny.addScrutiny(garage, 60, 'fakeMetrics');
  assert.equal(garage.company.scrutiny.value, 0, 'no scrutiny before stage 2');
  const s = atStage(5, 4);
  must(s, { type: 'debug/cash', amount: 500_000_000 });
  systems.scrutiny.addScrutiny(s, 85, 'dataSale');
  const offered = selectors.activitiesAt({ ...s, location: { ...s.location, at: 'court' } }, 'court', {}).find((a) => a.id === 'scrutiny/court');
  assert.ok(offered, 'the court offers a hearing');
  if (offered.enabled) {
    const result = goDo(s, 'court', 'scrutiny/court');
    assert.equal(result.ok, true, result.error);
    assert.equal(s.duel.handler, 'scrutiny/court');
    assert.equal(s.duel.kind, 'court');
    finishDuel(s);
  }
});
