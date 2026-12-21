// Team and finance, as the foundation leaves them. Owner: sim-team-finance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tick, selectors, systems, ROLES, data } from '../index.js';
import { newCompany, atStage, must, refused, run, goDo, answer } from './helpers.js';

test('team: hiring adds people and payroll, layoffs take them away', () => {
  const garage = newCompany();
  refused(garage, { type: 'team/hireBatch', role: 'eng', count: 2 });
  const s = atStage(3);
  must(s, { type: 'debug/cash', amount: 5_000_000 });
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
  const view = selectors.teamView(s);
  assert.equal(typeof view, 'object');
  assert.equal(systems.team.execFor(s, 'sales') === null || typeof systems.team.execFor(s, 'sales') === 'object', true);
});

test('finance: the weekly books add up, and running dry starts the countdown', () => {
  const s = atStage(3);
  const costs = selectors.costs(s);
  assert.deepEqual(Object.keys(costs).sort(), ['cogs', 'compute', 'marketing', 'other', 'payroll', 'rent', 'salary']);
  assert.equal(selectors.burnPerWeek(s), Object.values(costs).reduce((a, b) => a + b, 0));
  assert.equal(selectors.netPerWeek(s), selectors.revenuePerWeek(s) - selectors.burnPerWeek(s));
  const cash = s.company.cash;
  const net = selectors.netPerWeek(s);
  tick(s);
  assert.ok(Math.abs(s.company.cash - (cash + net)) <= Math.abs(net) * 0.25 + 500, `a week moves cash by about the net (${s.company.cash - cash} vs ${net})`);
  const row = s.company.fin.history.at(-1);
  assert.deepEqual(Object.keys(row).sort(), ['cash', 'costs', 'net', 'revenue', 'valuation', 'week']);
  assert.equal(selectors.canAfford(s, s.company.cash + 1), false);
  assert.equal(selectors.canAfford(s, 1), true);
  must(s, { type: 'finance/setSalary', salary: 52_000 });
  assert.equal(selectors.costs(s).salary, 1083);
  const view = selectors.moneyView(s);
  assert.equal(typeof view, 'object');

  const gate = selectors.stageProgress(s);
  assert.equal(gate.stage, 4);
  assert.ok(gate.progress >= 0 && gate.progress <= 1 && gate.text && data.venues.venue(gate.venue));
  assert.ok(gate.rent > 0 && gate.capacity > 0 && Array.isArray(gate.unlocks));

  must(s, { type: 'debug/cash', amount: -(s.company.cash + 100_000) });
  assert.equal(selectors.runwayWeeks(s), 0);
  tick(s);
  assert.ok(s.company.fin.insolvency, 'insolvent');
  const modal = s.events.pending.find((m) => m.handler === 'finance/rescue');
  assert.ok(modal && modal.type === 'insolvency' && modal.choices.some((c) => c.id === 'bridge' && !c.disabled));
  assert.ok(selectors.alerts(s).length > 0, 'the HUD is warned');
  assert.ok(selectors.rescueOptions(s).length >= 2);
  answer(s, modal.id, 'bridge');
  assert.ok(s.company.cash >= 0);
  assert.equal(s.company.fin.insolvency, null);
  assert.equal(s.events.pending.some((m) => m.handler === 'finance/rescue'), false);
});

test('finance: the lease is signed at the next office once the gate is passed, with a rent-free start', () => {
  const s = atStage(2);
  const gate = selectors.stageProgress(s);
  assert.equal(goDo(s, gate.venue, 'finance/lease').ok, false, 'not before the gate');
  must(s, { type: 'debug/set', path: 'company.market.mrr', value: 0 });
  must(s, { type: 'debug/set', path: 'company.raisedTotal', value: 2_500_000 });
  must(s, { type: 'debug/cash', amount: 2_000_000 });
  tick(s);
  assert.equal(selectors.stageProgress(s).ready, true);
  const result = goDo(s, gate.venue, 'finance/lease');
  assert.equal(result.ok, true, result.error);
  assert.equal(s.company.stage, 3);
  assert.equal(s.company.hq, gate.venue);
  assert.ok(s.company.fin.rentFreeUntil > s.week, 'the first weeks are rent-free instead of a deposit');
  assert.equal(s.company.stats.stageWeeks[2], s.week);
});

test('finance: money can be moved from the company to the founder at the bank', () => {
  const s = atStage(4);
  const personal = s.founder.cash;
  const view = selectors.activitiesAt({ ...s, location: { ...s.location, at: 'bank' } }, 'bank', {}).find((a) => a.id === 'finance/wire');
  assert.ok(view, 'the bank offers a wire');
  const option = view.options.find((o) => o.enabled);
  if (option) {
    const result = goDo(s, 'bank', 'finance/wire', { option: option.id });
    assert.equal(result.ok, true, result.error);
    assert.notEqual(s.founder.cash, personal);
  }
  run(s, 2);
});
