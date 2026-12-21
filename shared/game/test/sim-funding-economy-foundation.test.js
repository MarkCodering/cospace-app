// Funding and the economy, as the foundation leaves them. Owner: sim-funding-economy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick, selectors, systems, GUIDANCE, WEEKS_PER_QUARTER } from '../index.js';
import { atStage, must, refused, run, goDo, answer, finishDuel, STATS } from './helpers.js';

test('economy: the cycle belongs to the city seed, not to the player', () => {
  const a = createGame({ seed: 1, citySeed: 77 });
  const b = createGame({ seed: 2, citySeed: 77 });
  const c = createGame({ seed: 1, citySeed: 78 });
  for (const s of [a, b, c]) must(s, { type: 'create/company', industry: 'saas', name: 'Eco Co', tagline: '', background: 'dropout', stats: STATS });
  must(a, { type: 'product/startBuild', kind: 'mvp' }); // the player acts in one city only
  const phases = new Set();
  for (let i = 0; i < 200; i++) {
    for (const s of [a, b, c]) tick(s);
    assert.equal(a.economy.phase, b.economy.phase, `week ${i}`);
    phases.add(a.economy.phase);
  }
  assert.deepEqual(a.economy, b.economy);
  assert.notDeepEqual(a.economy, c.economy);
  assert.ok(phases.size >= 3, `the cycle turns: ${[...phases]}`);
  const view = selectors.economy(a);
  assert.ok(view.name && view.blurb && view.weeksLeft >= 0 && view.index > 0);
});

test('funding: the cap table sums to one, investors are met before they are pitched', () => {
  const s = atStage(4);
  const cap = s.company.cap;
  const total = cap.founder + cap.cofounder + cap.employees + cap.investors.reduce((a, i) => a + i.pct, 0);
  assert.ok(Math.abs(total - 1) < 1e-6, `cap table sums to ${total}`);
  assert.equal(selectors.founderStake(s), cap.founder);
  assert.equal(selectors.stakeValue(s), Math.round(selectors.valuation(s) * cap.founder));
  const investors = selectors.investors(s);
  assert.ok(investors.length >= 8);
  for (const inv of investors) {
    assert.ok(inv.id && inv.name && inv.venue && typeof inv.canMeet === 'boolean' && typeof inv.canPitch === 'boolean');
    assert.equal(inv.tastes, undefined, 'tastes are hidden until learned');
    assert.equal(typeof inv.known, 'object');
  }
  assert.equal(selectors.boardControl(s).seats, s.company.board.seats.length);
  assert.equal(typeof selectors.fundingView(s), 'object');

  // Coffee, then a pitch: the pitch is a duel, and winning it puts a term sheet in the inbox.
  const target = investors.find((inv) => inv.canMeet && !inv.met);
  const at = { ...s, location: { ...s.location, at: target.venue } };
  const coffee = selectors.activitiesAt(at, target.venue, {}).find((a) => a.id === 'funding/coffee');
  assert.ok(coffee, 'coffee is offered where investors are');
  const who = coffee.options.find((o) => o.enabled);
  const met = goDo(s, target.venue, 'funding/coffee', { option: who.id });
  assert.equal(met.ok, true, met.error);
  assert.equal(selectors.investors(s).find((inv) => inv.id === who.id).met, true);
});

test('funding: a won pitch leaves a term sheet that can be taken, and the round moves', () => {
  const s = atStage(3, 12);
  const raised = s.company.raisedTotal;
  let sheet = null;
  for (let week = 0; week < 60 && !sheet; week++) {
    for (const inv of selectors.investors(s)) {
      if (state(s) !== 'free') break;
      if (inv.canMeet && !inv.met) goDo(s, inv.venue, 'funding/coffee', { option: inv.id });
      else if (inv.canPitch) {
        const pitch = goDo(s, inv.venue, 'funding/pitch', { option: inv.id });
        if (pitch.ok && s.duel) {
          must(s, { type: 'debug/set', path: 'duel.conviction', value: 95 });
          finishDuel(s);
        }
      }
    }
    sheet = s.events.pending.find((m) => m.handler === 'funding/termSheet') ?? null;
    if (!sheet) {
      for (const m of [...s.events.pending]) if (m.blocking) answer(s, m.id);
      must(s, { type: 'debug/energy' });
      tick(s);
    }
  }
  assert.ok(sheet, 'a pitch was won within a year');
  assert.equal(sheet.blocking, false, 'a term sheet waits in the inbox');
  assert.ok(sheet.expiresWeek > s.week);
  assert.ok(s.offers.length >= 1);
  answer(s, sheet.id, 'accept');
  assert.ok(s.company.raisedTotal > raised, 'the money arrives');
  assert.ok(selectors.founderStake(s) < 1);
  run(s, 2);
});

function state(s) {
  return s.duel ? 'duel' : s.mode !== 'play' ? 'over' : 'free';
}

test('funding: quarters carry a goal and a guidance, set with one action and graded at the end', () => {
  const s = atStage(5, 14);
  assert.ok(s.company.quarter.goal && s.company.quarter.start, 'a quarter is in progress');
  refused(s, { type: 'board/setGoal', goal: 'no-such-goal' });
  while (s.week % WEEKS_PER_QUARTER !== 1) tick(s); // the first week of a quarter has just run
  const q = s.company.quarter;
  assert.ok(Array.isArray(q.goals) && q.goals.length === 3, 'three goals are offered');
  assert.ok(GUIDANCE.includes(q.guidance));
  const card = s.events.pending.find((m) => m.handler === 'funding/quarterGoal');
  assert.ok(card && card.blocking === false && card.expiresWeek > s.week, 'the goals arrive as an inbox card');
  refused(s, { type: 'board/setGoal', guidance: 'moonshot' });
  must(s, { type: 'board/setGoal', goal: q.goals[1].id, guidance: GUIDANCE[0] });
  assert.equal(s.company.quarter.goal.id, q.goals[1].id);
  assert.equal(s.company.quarter.guidance, GUIDANCE[0]);
  const index = q.index;
  run(s, 14);
  assert.ok(s.company.quarter.index > index, 'the next quarter opens');
  assert.ok(s.company.quarter.history.length >= 1, 'the last quarter was graded');
  assert.equal(typeof systems.funding.changeConfidence, 'function');
});
