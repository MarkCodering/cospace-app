import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNetwork, HOME as NETWORK_HOME } from '../../../src/driving/network.js';
import * as C from '../constants.js';
import { VENUES, venue, hqVenue, rivalVenue } from '../data/venues.js';
import { DISTRICTS, districtAt, district } from '../data/districts.js';
import { displayStreet } from '../data/streets.js';
import { INDUSTRIES, industry } from '../data/industries.js';
import { featuresFor } from '../data/features.js';
import { PRICING, CHANNELS } from '../data/channels.js';
import { RIVALS, CONFLICTS } from '../data/rivals.js';
import { INVESTORS } from '../data/investors.js';
import { CHARACTERS, makePerson, makeSam } from '../data/people.js';
import { EVENTS } from '../data/events.js';
import { MISSIONS } from '../data/missions.js';
import { ENDINGS } from '../data/endings.js';
import { makeRng } from '../rng.js';

const network = makeNetwork();

test('every venue sits on a junction of the drivable network, in the district it claims', () => {
  assert.ok(VENUES.length >= 40 && VENUES.length <= 55, `${VENUES.length} venues`);
  assert.equal(new Set(VENUES.map((v) => v.id)).size, VENUES.length, 'venue ids are unique');
  for (const v of VENUES) {
    const node = network.nodes.get(v.at.join());
    assert.ok(node, `${v.id} at ${v.at} is not a node of the street network`);
    assert.ok(node.out.length > 0 && node.in.length > 0, `${v.id} cannot be driven to and from`);
    if (!v.home) assert.equal(node.junction, true, `${v.id} is not at a junction`);
    assert.equal(districtAt(v.at), v.district, `${v.id} is in ${districtAt(v.at)}, not ${v.district}`);
    assert.ok(C.VENUE_TYPES.includes(v.type), `${v.id} has unknown type ${v.type}`);
    assert.ok(v.name && v.blurb, `${v.id} needs a name and a blurb`);
    assert.equal(venue(v.id), v);
  }
});

test('the house is the home venue and every district has four to eight venues, well apart', () => {
  const home = venue('home');
  assert.deepEqual(home.at, NETWORK_HOME);
  assert.deepEqual(C.HOME, NETWORK_HOME);
  assert.equal(home.type, 'home');
  assert.equal(home.home, true);
  for (const d of DISTRICTS) {
    const here = VENUES.filter((v) => v.district === d.id);
    assert.ok(here.length >= 4 && here.length <= 8, `${d.id} has ${here.length} venues`);
    for (const a of here) for (const b of here) {
      if (a.id < b.id) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) >= 115, `${a.id} and ${b.id} are too close`);
    }
  }
  for (const type of C.VENUE_TYPES) assert.ok(VENUES.some((v) => v.type === type), `no venue of type ${type}`);
});

test('each stage has its headquarters venue, and the early ones are close to the house', () => {
  for (const s of C.STAGES) {
    const hq = hqVenue(s.stage);
    assert.ok(hq, `stage ${s.stage} has no HQ venue`);
    assert.equal(hq.id, s.hq);
  }
  const far = (id) => Math.hypot(venue(id).at[0] - C.HOME[0], venue(id).at[1] - C.HOME[1]);
  assert.ok(far('hacker-house') < 600);
  assert.ok(far('the-hive') < 1200);
  assert.equal(venue('hacker-house').district, 'mission');
  assert.equal(venue('the-hive').district, 'somarket');
  assert.equal(venue('singularity-site').type, 'site');
  for (const r of RIVALS) assert.ok(rivalVenue(r.id), `${r.id} has no headquarters`);
});

test('districts follow the rule of the spec and street names are the fictional ones', () => {
  assert.deepEqual(DISTRICTS.map((d) => d.id), C.DISTRICTS);
  assert.equal(districtAt([-1500, 0]), 'crestview');
  assert.equal(districtAt([0, 400]), 'oakline');
  assert.equal(districtAt([700, -500]), 'oakline');
  assert.equal(districtAt([-900, 0]), 'paloverde');
  assert.equal(districtAt([-600, -800]), 'sandridge');
  assert.equal(districtAt([100, -1200]), 'somarket');
  assert.equal(districtAt([200, -600]), 'spire');
  assert.equal(districtAt([-300, 0]), 'mission');
  assert.equal(districtAt(C.HOME), 'garage');
  assert.equal(district('spire').rentLevel, 'very high');
  // Every junction of the network falls in exactly one known district.
  for (const node of network.nodes.values()) assert.ok(C.DISTRICTS.includes(districtAt(node.p)));
  assert.equal(displayStreet('Market St'), 'SoMarket Ave');
  assert.equal(displayStreet('CoSpace Drive'), "Ray's Drive");
  assert.equal(displayStreet('Via Bufano'), 'Via Ray');
  assert.equal(displayStreet('Kearny St'), 'Kearny St');
  const names = new Set(network.links.map((l) => l.name));
  for (const real of ['Market St', 'Telegraph Hill Blvd', 'The Embarcadero', 'Lombard St', 'California St', 'Columbus Ave', 'Van Ness Ave', 'CoSpace Drive',
    'Dashiell Hammett St', 'Ambrose Bierce St', 'Frank Norris St', 'Via Ferlinghetti', 'Via Bufano', 'Al Scoma Way']) {
    assert.ok(names.has(real), `${real} is not in the dataset`);
    assert.notEqual(displayStreet(real), real);
  }
});

test('the fixed ids in the data match the constants', () => {
  assert.deepEqual(INDUSTRIES.map((i) => i.id), C.INDUSTRIES);
  assert.deepEqual(RIVALS.map((r) => r.id), C.RIVALS);
  assert.deepEqual(PRICING.map((p) => p.id), C.PRICING_MODELS);
  assert.deepEqual(CHANNELS.map((c) => c.id), C.CHANNELS);
  assert.deepEqual(CONFLICTS.map((c) => c.type), C.CONFLICT_TYPES);
  assert.deepEqual(ENDINGS.map((e) => e.id), C.ENDINGS);
  assert.deepEqual(Object.keys(CHARACTERS), ['sam', 'victoria', 'ray', 'nova']);
  for (const ind of INDUSTRIES) {
    assert.equal(ind.segments.length, 3, ind.id);
    assert.ok(Math.abs(ind.segments.reduce((s, seg) => s + seg.share, 0) - 1) < 1e-9, `${ind.id} segment shares`);
    const features = new Set(featuresFor(ind.id).map((f) => f.id));
    for (const seg of ind.segments) for (const f of Object.keys(seg.desires)) assert.ok(features.has(f), `${ind.id}/${seg.id} wants unknown feature ${f}`);
    for (const p of C.PRICING_MODELS) assert.ok(ind.arpu[p] >= 0, `${ind.id} has no ARPU for ${p}`);
    assert.equal(industry(ind.id), ind);
  }
  for (const f of featuresFor('saas')) for (const r of f.requires) assert.ok(featuresFor('saas').some((x) => x.id === r));
});

test('investors, rivals, events and missions point at things that exist', () => {
  assert.ok(INVESTORS.length >= 8);
  const tiers = new Set(INVESTORS.map((i) => i.tier));
  for (const tier of ['angel', 'accelerator', 'seed', 'vc', 'growth', 'sovereign']) assert.ok(tiers.has(tier), `no ${tier} investor`);
  for (const inv of INVESTORS) {
    assert.ok(venue(inv.venue), `${inv.id} meets at unknown venue ${inv.venue}`);
    assert.ok(inv.cheque[0] <= inv.cheque[1]);
    for (const r of inv.rounds) assert.ok(C.ROUNDS.includes(r));
  }
  for (const r of RIVALS) {
    assert.equal(venue(r.venue).rival, r.id);
    for (const type of Object.keys(r.moves)) assert.ok(C.CONFLICT_TYPES.includes(type), `${r.id} uses unknown move ${type}`);
  }
  for (const e of EVENTS) {
    assert.ok(e.choices.length >= 2 && e.choices.length <= 3, `${e.id} needs two or three choices`);
    if (e.located?.venue) assert.ok(venue(e.located.venue), `${e.id} is located at unknown venue`);
  }
  const missions = new Set(MISSIONS.map((m) => m.id));
  for (const m of MISSIONS) {
    for (const before of m.after ?? []) assert.ok(missions.has(before), `${m.id} comes after unknown mission ${before}`);
    for (const o of m.objectives) if (o.venue) assert.ok(venue(o.venue), `${m.id}/${o.id} points at unknown venue ${o.venue}`);
    assert.ok(m.act >= 1 && m.act <= 5);
  }
});

test('people are generated the same way from the same seed and stay plain data', () => {
  const a = makePerson(makeRng(5), { id: 'p1', role: 'eng', skill: 7 });
  const b = makePerson(makeRng(5), { id: 'p1', role: 'eng', skill: 7 });
  assert.deepEqual(a, b);
  assert.equal(a.skills.eng, 7);
  assert.ok(a.salary > 0 && a.equity > 0 && a.name.includes(' '));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.equal(makeSam(3).name, 'Sam Park');
});
