// The venues of the simulation against the street network of the 3D city. This test crosses
// shared/ and src/, which is why it lives here and not with the simulation's own tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNetwork, HOME as NETWORK_HOME } from '../src/driving/network.js';
import { HOME, VENUE_TYPES, STAGES, DISTRICTS as DISTRICT_IDS, data } from '../shared/game/index.js';

const { VENUES, venue, nearestOfType, hqVenue } = data.venues;
const { districtAt } = data.districts;
const { displayStreet, STREET_RENAMES, OWN_STREETS } = data.streets;
const network = makeNetwork();
const far = (id) => Math.hypot(venue(id).at[0] - HOME[0], venue(id).at[1] - HOME[1]);

test('every venue sits on a node of the drivable network, in the district it claims', () => {
  assert.equal(new Set(VENUES.map((v) => v.id)).size, VENUES.length, 'venue ids are unique');
  for (const v of VENUES) {
    const node = network.nodes.get(v.at.join());
    assert.ok(node, `${v.id} at ${v.at} is not a node of the street network`);
    assert.ok(node.out.length > 0 && node.in.length > 0, `${v.id} cannot be driven to and from`);
    if (v.id !== 'home') assert.equal(node.junction, true, `${v.id} is not at a junction`);
    assert.equal(districtAt(v.at), v.district, `${v.id} is in ${districtAt(v.at)}, not ${v.district}`);
    assert.ok(VENUE_TYPES.includes(v.type), `${v.id} has unknown type ${v.type}`);
  }
  for (const node of network.nodes.values()) assert.ok(DISTRICT_IDS.includes(districtAt(node.p)), 'every junction is in a district');
});

test('the house is the venue "home"; the tutorial café and the first office are close to it', () => {
  assert.deepEqual(HOME, NETWORK_HOME);
  assert.deepEqual(venue('home').at, NETWORK_HOME);
  assert.equal(venue('home').type, 'home');
  assert.ok(far(nearestOfType('cafe', 'home').id) <= 300, 'the nearest café is within 300 m of the house');
  assert.equal(hqVenue(2).id, STAGES[1].hq);
  assert.ok(far(STAGES[1].hq) <= 700, 'the stage 2 HQ is within 700 m of the house');
});

test('every street of the network has an invented display name', () => {
  const names = new Set(network.links.map((l) => l.name).filter(Boolean));
  assert.ok(names.size > 100, `${names.size} street names`);
  const own = new Set(OWN_STREETS);
  for (const name of names) {
    if (own.has(name)) {
      assert.equal(displayStreet(name), name);
      continue;
    }
    assert.ok(Object.hasOwn(STREET_RENAMES, name), `the street "${name}" has no display name in data/streets.js`);
    assert.notEqual(displayStreet(name), name, `"${name}" is shown raw`);
  }
  const shown = Object.values(STREET_RENAMES);
  assert.equal(new Set(shown).size, shown.length, 'no two streets share a display name');
  assert.equal(displayStreet('Market St'), 'SoMarket Ave');
  assert.equal(displayStreet('California St'), 'Sand Ridge Rd');
  assert.equal(displayStreet("Ray's Drive"), "Ray's Drive");
  assert.ok(!shown.some((n) => /mission/i.test(n)), 'no street is called Mission');
});
