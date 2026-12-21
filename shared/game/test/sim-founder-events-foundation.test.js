// The founder, the event deck and the news, as the foundation leaves them. Owner: sim-founder-events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tick, selectors, systems, data, happeningTypes, STATS as STAT_IDS, CAPS, NEWS_SOURCES } from '../index.js';
import { newCompany, atStage, must, refused, run, goDo, activityAt, answer } from './helpers.js';

test('founder: energy is the weekly budget, rest gives it back and ends the week', () => {
  const s = newCompany();
  must(s, { type: 'product/startBuild', kind: 'mvp' });
  const hack = activityAt(s, 'home', 'founder/hack');
  assert.equal(hack.spot, 'desk');
  const energy = s.founder.energy;
  assert.equal(goDo(s, 'home', 'founder/hack').ok, true);
  assert.equal(s.founder.energy, energy - hack.cost.energy);
  while (s.founder.energy >= hack.cost.energy + 5 && s.company.product.queue.length) assert.equal(goDo(s, 'home', 'founder/hack').ok, true);
  if (!s.company.product.queue.length) must(s, { type: 'product/startBuild', kind: 'polish' });
  // Out of energy is not a wall: pushing through costs stress instead.
  const stress = s.founder.stress;
  const pushed = goDo(s, 'home', 'founder/hack');
  if (pushed.ok) assert.ok(s.founder.stress > stress, 'pushing through costs stress');
  const week = s.week;
  assert.equal(goDo(s, 'home', 'founder/sleep').ok, true);
  assert.equal(s.week, week + 1, 'sleeping ends the week');
  assert.ok(s.founder.energy > 0);
  assert.ok(s.founder.energy <= selectors.energy(s).max);
  for (const stat of STAT_IDS) assert.ok(s.founder.stats[stat] >= 1 && s.founder.stats[stat] <= 10);
  assert.ok(selectors.netWorth(s) >= s.founder.cash);
  const view = selectors.founderView(s);
  assert.equal(view.energy, s.founder.energy);
  assert.ok(selectors.lifestyleCatalog(s).homes.length > 0);
});

test('founder: personal money buys things, backs other founders, and is never the company\'s', () => {
  const s = atStage(4);
  must(s, { type: 'debug/cash', amount: 5_000_000, personal: true });
  const companyCash = s.company.cash;
  const car = data.lifestyle.CARS.find((c) => c.price > 0 && c.id !== s.founder.car && c.id !== 'ownbrand');
  must(s, { type: 'life/buy', id: car.id });
  assert.equal(s.founder.car, car.id);
  assert.equal(s.company.cash, companyCash, 'the company did not pay for it');
  refused(s, { type: 'life/buy', id: 'the-moon' });
  refused(s, { type: 'life/donate', amount: -5 });
  must(s, { type: 'life/donate', amount: 10_000 });
  assert.ok(s.founder.philanthropy >= 10_000);
  // Angel cheques: a local startup, or another founder in the city (one-sided: nothing is sent to them).
  must(s, { type: 'life/angel', amount: 25_000, name: 'Tiny Bet Co' });
  assert.equal(s.founder.angel.length, 1);
  refused(s, { type: 'life/angel', peer: 'p-nobody', amount: 25_000 });
  must(s, { type: 'city/peers', peers: [{ id: 'p1', name: 'Ada', biz: selectors.publicSnapshot(atStage(3, 77)) }] });
  must(s, { type: 'life/angel', peer: 'p1', amount: 25_000 });
  assert.equal(s.founder.angel.length, 2);
  run(s, 30);
  assert.ok(s.founder.angel.length <= CAPS.angels);
});

test('events: a card is drawn from the deck, answered once, and its effects land', () => {
  const s = atStage(3);
  const def = data.events.EVENTS.find((e) => e.id === 'elevator-pitch');
  must(s, { type: 'debug/cash', amount: 20_000, personal: true });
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
  let blocking = 0;
  for (let i = 0; i < 60 && s.mode === 'play'; i++) {
    tick(s);
    for (const m of [...s.events.pending]) {
      if (!m.blocking) continue;
      blocking += m.type === 'event' ? 1 : 0;
      answer(s, m.id);
    }
  }
  assert.ok(Object.keys(s.events.seen).length >= 3, 'events happen over a year');
  assert.ok(s.events.pending.length <= CAPS.pending);
  assert.ok(blocking <= 20, 'the deck does not hold the clock every other week');
  assert.ok(systems.events.deck().length >= data.events.EVENTS.length);
  assert.equal(Array.isArray(selectors.locatedEvents(s)), true);
});

test('news: what happens makes headlines, newest first, complete sentences, capped', () => {
  const s = atStage(4);
  for (let i = 0; i < 80 && s.mode === 'play'; i++) {
    tick(s);
    for (const m of [...s.events.pending]) if (m.blocking) answer(s, m.id);
  }
  assert.ok(s.news.length >= 10);
  assert.ok(s.news.length <= CAPS.news);
  for (let i = 1; i < s.news.length; i++) assert.ok(s.news[i - 1].week >= s.news[i].week, 'newest first');
  for (const item of s.news) {
    assert.ok(item.id && NEWS_SOURCES.includes(item.source) && typeof item.week === 'number', JSON.stringify(item));
    assert.ok(item.text.length > 8 && !/[{}]|undefined|NaN|\[object/.test(item.text), item.text);
  }
  const feed = selectors.newsFeed(s);
  assert.ok(feed.length > 0 && feed.every((n) => typeof n.sourceName === 'string' && n.sourceName.length > 1), 'the feed names its sources by brand');
  // Every headline template belongs to a happening that exists.
  for (const type of Object.keys(data.news.HEADLINES)) assert.ok(happeningTypes().has(type), `headline for the unknown happening "${type}"`);
});
