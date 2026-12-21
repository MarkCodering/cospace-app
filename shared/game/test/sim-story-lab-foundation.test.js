// Story and the lab, as the foundation leaves them. Owner: sim-story-lab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectors, systems, data, happeningTypes, APPS, LAB, LAB_POLICIES } from '../index.js';
import { newCompany, atStage, must, refused, run, goDo } from './helpers.js';

test('story: missions follow what the player does, acts follow the stage, Nova has something to say', () => {
  const s = newCompany();
  assert.equal(s.story.act, 1);
  assert.equal(s.story.missions.mvp.state, 'active');
  assert.equal(selectors.objectives(s)[0].id, 'mvp');
  assert.equal(s.story.nova.built, false);
  assert.equal(selectors.novaTip(s), null, 'no Nova before she is built');
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  run(s, 60);
  assert.equal(s.story.missions.mvp.state, 'done');
  assert.ok(selectors.missions(s).filter((m) => m.state === 'active').length >= 1, 'the next mission starts');
  const later = atStage(5);
  run(later, 2);
  assert.ok(later.story.act >= 4, 'the act follows the stage');
  const tip = selectors.novaTip(later);
  assert.ok(tip === null || (typeof tip.text === 'string' && tip.text.length > 5));
  const nova = later.story.nova;
  assert.deepEqual(Object.keys(nova).sort(), ['built', 'candor', 'level', 'warmth']);
  assert.ok(nova.warmth >= -100 && nova.warmth <= 100);
  assert.ok(Array.isArray(selectors.timeline(later)));
  // Missions count happenings that exist.
  for (const mission of data.missions.MISSIONS) {
    for (const objective of mission.objectives ?? []) {
      const type = objective.count?.type;
      if (type) assert.ok(happeningTypes().has(type), `${mission.id} counts the unknown happening "${type}"`);
    }
  }
});

test('story: the phone apps open with the stage, each by its own rule', () => {
  const garage = selectors.appsUnlocked(newCompany());
  const titan = selectors.appsUnlocked(atStage(7));
  for (const app of garage) assert.ok(APPS.includes(app));
  assert.ok(garage.length < titan.length);
  assert.ok(garage.includes('product') && !garage.includes('lab') && !garage.includes('nova'));
  assert.deepEqual([...titan].sort(), [...APPS].sort());
  assert.equal(selectors.objectives(atStage(3)).length >= 0, true);
});

test('lab: it is built at the site, opens the race, and the last ten points are a choice', () => {
  const early = atStage(4);
  assert.equal(goDo(early, 'singularity-site', 'lab/build').ok, false, 'labs are for titans');
  const s = atStage(6);
  assert.equal(selectors.unlocked(s, 'lab'), true);
  assert.equal(Boolean(s.company.lab?.built), false);
  must(s, { type: 'debug/cash', amount: 20_000_000_000 });
  refused(s, { type: 'lab/build' }); // only at the site
  const built = goDo(s, 'singularity-site', 'lab/build');
  assert.equal(built.ok, true, built.error);
  run(s, 40);
  assert.equal(s.company.lab.built, true);
  assert.ok(selectors.stageProgress(s).ready, 'the lab is the gate to the last stage');
  assert.equal(goDo(s, 'singularity-site', 'finance/lease').ok, true);
  assert.equal(s.company.stage, 7);
  assert.equal(selectors.unlocked(s, 'race'), true);
  must(s, { type: 'lab/setBudget', budgetPerWeek: 2_000_000, safetyShare: 0.5 });
  must(s, { type: 'lab/setPolicy', policy: LAB_POLICIES[0], on: true });
  refused(s, { type: 'lab/finalChoice', choice: 'finish' }); // not at 90 yet
  run(s, 30);
  const race = selectors.race(s);
  assert.ok(race.you.capability > 0, 'research moves');
  assert.ok(race.you.alignment >= 0 && race.you.alignment <= 100);
  assert.ok(race.forecast && race.rivals.length >= 1 && race.leader);
  assert.equal(typeof selectors.labView(s), 'object');
  must(s, { type: 'debug/set', path: 'company.lab.capability', value: 89.9 });
  run(s, 6);
  assert.equal(s.company.lab.capability, LAB.finalChoiceAt, 'capability waits at 90 for the decision');
  assert.ok(s.events.pending.some((m) => m.handler === 'lab/final'), 'the final choice is asked');
});

test('lab: rival labs run on their own clock and belong to the lab system', () => {
  const idle = newCompany(8);
  must(idle, { type: 'debug/cash', amount: 10_000_000 });
  run(idle, 300);
  assert.equal(idle.week, 300);
  const race = selectors.race(idle);
  assert.ok(race.rivals.length >= 1, 'rival labs exist by week 300');
  assert.equal(race.you, null);
  assert.equal(race.leader, race.rivals[0].id);
  assert.ok(race.rivals[0].capability > 20 && race.rivals[0].capability < LAB.finish, `leading rival lab at ${race.rivals[0].capability}`);
  const leader = systems.lab.leadingRival(idle);
  assert.equal(leader.id, race.leader);
  const before = systems.lab.rivalLabs(idle).find((r) => r.id === leader.id).capability;
  systems.lab.slowRival(idle, leader.id, 8);
  systems.lab.advanceRival(idle, leader.id, -5);
  assert.ok(systems.lab.rivalLabs(idle).find((r) => r.id === leader.id).capability < before);
});
