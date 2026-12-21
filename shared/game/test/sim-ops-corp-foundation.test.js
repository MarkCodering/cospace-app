// Operations and corporate moves, as the foundation leaves them (placeholders with a working
// minimum). Owner: sim-ops-corp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectors, systems, FACILITY_KINDS, UNLOCKS } from '../index.js';
import { atStage, must, refused, run } from './helpers.js';

test('ops: a facility is opened at a place that takes it, costs rent or money, and can be closed', () => {
  const early = atStage(1);
  assert.equal(selectors.unlocked(early, 'ops'), false);
  const s = atStage(4, 6, 'hardware');
  must(s, { type: 'debug/cash', amount: 50_000_000 });
  const view = selectors.ops(s);
  assert.deepEqual(view.kinds.map((k) => k.id).sort(), [...FACILITY_KINDS].sort());
  const kind = view.kinds.find((k) => k.venues.length > 0 && k.capacity > 0);
  refused(s, { type: 'ops/open', kind: 'moonbase', venue: kind.venues[0] });
  refused(s, { type: 'ops/open', kind: kind.id, venue: 'no-such-place' });
  refused(s, { type: 'ops/open', kind: kind.id, venue: kind.venues[0], mode: 'steal' });
  const rent = selectors.costs(s).rent;
  const capacity = selectors.opsCapacity(s);
  const had = s.company.ops.facilities.length;
  const opened = must(s, { type: 'ops/open', kind: kind.id, venue: kind.venues[0], mode: 'rent' });
  assert.ok(opened.rentPerWeek > 0);
  assert.equal(s.company.ops.facilities.length, had + 1);
  assert.ok(selectors.costs(s).rent > rent, 'the rent is part of the weekly books');
  assert.ok(selectors.opsCapacity(s) >= capacity);
  run(s, 4);
  must(s, { type: 'ops/close', id: opened.facility });
  assert.equal(s.company.ops.facilities.length, had);
  refused(s, { type: 'ops/close', id: opened.facility });
  assert.equal(typeof systems.ops.capacity(s), 'number');
});

test('corp: the late game buys companies, rules and regions', () => {
  const early = atStage(UNLOCKS.corp - 1);
  refused(early, { type: 'corp/expand', region: 'europe' });
  const s = atStage(6, 8);
  must(s, { type: 'debug/cash', amount: 5_000_000_000 });
  const view = selectors.corp(s);
  assert.equal(view.open, true);
  const region = view.regions.find((r) => r.enabled);
  must(s, { type: 'corp/expand', region: region.id });
  assert.ok(s.company.corp.regions.includes(region.id));
  refused(s, { type: 'corp/expand', region: region.id });
  refused(s, { type: 'corp/expand', region: 'atlantis' });
  systems.scrutiny.addScrutiny(s, 40, 'dataSale');
  const scrutiny = s.company.scrutiny.value;
  const cash = s.company.cash;
  const issue = view.issues.find((i) => i.enabled);
  must(s, { type: 'corp/lobby', issue: issue.id });
  assert.ok(s.company.scrutiny.value < scrutiny, 'lobbying takes the heat off');
  assert.ok(s.company.cash < cash, 'and it is not free');
  assert.equal(selectors.corp(s).issues.find((i) => i.id === issue.id).enabled, false, 'not twice in a row');
  refused(s, { type: 'corp/lobby', issue: 'toString' });
  refused(s, { type: 'corp/acquire', target: 'nobody' });
  refused(s, { type: 'legal/filePatent', feature: 'no-such-feature' });
  assert.ok(systems.corp.tamBonus(s) >= 0 && systems.corp.opexShare(s) >= 0);
  run(s, 14);
  const target = selectors.corp(s).targets.find((t) => t.enabled);
  if (target) {
    const customers = s.company.market.customers;
    must(s, { type: 'corp/acquire', target: target.id });
    assert.ok(s.company.market.customers > customers);
  }
});
