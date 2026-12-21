// Product and market, as the foundation leaves them: simple bodies that do what the contract says.
// Owner of these systems: sim-product-market (who replaces this file's expectations as the rules grow).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tick, selectors, systems, CHANNELS, UNLOCKS } from '../index.js';
import { newCompany, atStage, must, refused, run, goDo, activityAt } from './helpers.js';

/** Build and launch the first product the way a player would: at the desk at home. */
function launched(seed = 5) {
  const s = newCompany(seed);
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  for (let i = 0; i < 40 && !s.company.product.built; i++) {
    while (s.founder.energy >= 35 && !s.company.product.built) assert.equal(goDo(s, 'home', 'founder/hack').ok, true);
    tick(s);
  }
  assert.equal(s.company.product.built, true, 'the MVP gets built');
  must(s, { type: 'product/launch', venue: 'social' });
  return s;
}

test('product: the queue builds the MVP, the launch opens the market', () => {
  const s = newCompany();
  refused(s, { type: 'product/launch', venue: 'social' });
  assert.equal(activityAt(s, 'home', 'founder/hack').enabled, false, 'nothing to hack on yet');
  const start = must(s, { type: 'product/startBuild', kind: 'mvp' });
  assert.ok(start.need > 0);
  refused(s, { type: 'product/startBuild', kind: 'mvp' });
  const done = s.company.product.queue[0].done;
  const energy = s.founder.energy;
  const hack = activityAt(s, 'home', 'founder/hack');
  assert.equal(goDo(s, 'home', 'founder/hack').ok, true);
  assert.equal(s.founder.energy, energy - hack.cost.energy, 'the label cost is charged once');
  assert.ok(s.company.product.queue[0].done > done, 'hacking moves the build');
  run(s, 60);
  assert.equal(s.company.product.built, true, 'even with no more hacking the MVP ships eventually');
  assert.ok(s.company.product.quality > 0);
  must(s, { type: 'product/launch', venue: 'social' });
  assert.equal(s.company.product.launched, true);
  const features = selectors.features(s);
  assert.ok(features.length >= 6 && features.every((f) => f.id && f.name && typeof f.points === 'number'));
  const next = features.find((f) => f.available);
  must(s, { type: 'product/startBuild', kind: 'feature', feature: next.id });
  must(s, { type: 'product/cancelBuild', id: s.company.product.queue[0].id });
  assert.equal(s.company.product.queue.length, 0);
  must(s, { type: 'product/setTradeoff', tradeoff: 'speed' });
  assert.ok(selectors.pmf(s) >= 0 && selectors.pmf(s) <= 100);
  assert.ok(selectors.buildPointsPerWeek(s) > 0);
  const view = selectors.productView(s);
  assert.equal(typeof view, 'object');
  const parts = systems.product.pmfParts(s);
  assert.ok(parts.length >= 3 && parts.every((part) => part.id && part.label && Number.isFinite(part.value)), 'product-market fit is explained by its parts');
});

test('market: selling brings customers, customers bring revenue, price is checked', () => {
  const s = launched();
  assert.equal(selectors.mrr(s), 0);
  for (let w = 0; w < 8; w++) {
    while (s.founder.energy >= 28) if (!goDo(s, 'home', 'founder/sell').ok) break;
    tick(s);
  }
  assert.ok(s.company.market.customers > 0, 'door to door works');
  assert.equal(systems.market.payingCustomers(s) + systems.market.activeFreeUsers(s) > 0, true);
  assert.ok(selectors.mrr(s) > 0);
  assert.equal(selectors.arr(s), selectors.mrr(s) * 12);
  assert.ok(selectors.revenuePerWeek(s) > 0);
  assert.ok(selectors.explain(s, 'customers').length <= 4);
  refused(s, { type: 'market/setChannel', channel: CHANNELS[0], level: 1 }); // channels open later
  const big = atStage(UNLOCKS.channels);
  const price = big.company.market.price;
  must(big, { type: 'market/setPrice', price: Math.round(price * 1.2) });
  assert.equal(big.company.market.price, Math.round(price * 1.2));
  must(big, { type: 'market/setPrice', price });
  for (const channel of CHANNELS) assert.ok(big.company.market.channels[channel], channel);
  const leads = selectors.funnel(big).leadsPerWeek;
  const spend = must(big, { type: 'market/setChannel', channel: CHANNELS[0], level: 2 }).spendPerWeek;
  assert.ok(spend > 0);
  assert.equal(selectors.costs(big).marketing, spend);
  const before = big.company.market.customers;
  run(big, 8);
  assert.ok(selectors.funnel(big).leadsPerWeek > leads, 'marketing brings leads');
  assert.ok(big.company.market.customers > before, 'and leads become customers');
  assert.ok(big.company.market.history.length > 0);
  const funnel = selectors.funnel(big);
  assert.equal(typeof funnel, 'object');
});

test('the first gate can be passed three ways and stays passed once reached', () => {
  const s = launched(7);
  assert.equal(selectors.stageProgress(s).ready, false);
  must(s, { type: 'debug/set', path: 'company.market.customers', value: 150 });
  tick(s);
  assert.equal(selectors.stageProgress(s).ready, true);
  // Churn below the line afterwards does not take the lease away again.
  must(s, { type: 'debug/set', path: 'company.market.customers', value: 20 });
  tick(s);
  const gate = selectors.stageProgress(s);
  assert.equal(gate.ready, true, 'a gate that was reached stays reached');
  assert.equal(typeof gate.reachedWeek, 'number');
});
