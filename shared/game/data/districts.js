// The eight districts of San Venturo Bay on the drivable grid (spec A.2).
// Game coordinates are metres east (x) and north (y) of the house.

/**
 * @typedef {object} District
 * @property {string} id
 * @property {string} name
 * @property {string} short a two-or-three word name for tight places
 * @property {'very low'|'low'|'medium'|'medium-high'|'high'|'very high'} rentLevel
 * @property {number} rent rent multiplier applied to an HQ's base rent (1 = medium)
 * @property {number} salary salary multiplier for people hired here (1 = average)
 * @property {string} offers what the district is for, one line
 * @property {string} blurb flavour text
 * @property {string} color accent colour for the map
 * @property {(p: [number, number]) => boolean} test the A.2 region rule
 */

/** In the order the rule is tested: the first district whose `test` matches wins. @type {District[]} */
export const DISTRICTS = [
  {
    id: 'crestview',
    name: 'Crestview Campus Zone',
    short: 'Crestview',
    rentLevel: 'very high',
    rent: 2.4,
    salary: 1.25,
    offers: 'The Omnicorp campus, Big Tech rivals, acquirers and partners',
    blurb: 'Glass campuses with free lunch, free laundry and nowhere to be at 5 pm.',
    color: '#7d8cff',
    test: ([x]) => x < -1380,
  },
  {
    id: 'oakline',
    name: 'Oakline Docks & East Bay',
    short: 'Oakline',
    rentLevel: 'medium',
    rent: 1,
    salary: 0.95,
    offers: 'Factories, warehouses, logistics, hardware and bio labs, power, the Singularity Labs Site',
    blurb: 'Cranes, cold rooms and forklifts. Where atoms get made while SoMarket ships pixels.',
    color: '#5fb39a',
    test: ([x, y]) => y > 330 || (x > 560 && y > -900),
  },
  {
    id: 'paloverde',
    name: 'Palo Verde',
    short: 'Palo Verde',
    rentLevel: 'high',
    rent: 1.7,
    salary: 1.15,
    offers: 'The university, researchers, AI labs and angel investors',
    blurb: 'Bicycles, eucalyptus and people who say "it is early" about everything.',
    color: '#b5c96a',
    test: ([x, y]) => x < -780 && y > -640,
  },
  {
    id: 'sandridge',
    name: 'Sand Ridge Road',
    short: 'Sand Ridge',
    rentLevel: 'high',
    rent: 1.8,
    salary: 1.2,
    offers: 'Venture capital firms: where big rounds are won and lost',
    blurb: 'Low buildings, tall cheques. Everybody is "super excited" and nobody says no out loud.',
    color: '#e0b060',
    test: ([x, y]) => x < -260 && y < -640,
  },
  {
    id: 'somarket',
    name: 'SoMarket',
    short: 'SoMarket',
    rentLevel: 'medium-high',
    rent: 1.35,
    salary: 1.1,
    offers: 'Startup offices, the Demo Dome, tech media and the most talent',
    blurb: 'Every third door is a startup; every second one used to be.',
    color: '#f08a5d',
    test: ([x, y]) => y < -1080 && x > -260,
  },
  {
    id: 'spire',
    name: 'Spire District',
    short: 'Spire',
    rentLevel: 'very high',
    rent: 2.2,
    salary: 1.2,
    offers: 'Banks, the exchange, law firms and corporate customers',
    blurb: 'Marble lobbies and people who bill in six-minute blocks.',
    color: '#c9a36b',
    test: ([x, y]) => x > 0 && y < -330,
  },
  {
    id: 'mission',
    name: 'Mission Row',
    short: 'Mission Row',
    rentLevel: 'low',
    rent: 0.6,
    salary: 0.9,
    offers: 'Hacker houses, co-working, cafés and early adopters',
    blurb: 'Murals, oat milk and six people sharing one wifi password.',
    color: '#e56b8a',
    test: ([x]) => x < -180,
  },
  {
    id: 'garage',
    name: 'The Garage Belt',
    short: 'Garage Belt',
    rentLevel: 'very low',
    rent: 0.2,
    salary: 0.85,
    offers: "Uncle Ray's garage and cheap space: where every run starts",
    blurb: 'Quiet streets, cheap rent and a garage door that sticks.',
    color: '#9aa7b3',
    test: () => true,
  },
];

const BY_ID = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));

/** The district with this id (undefined for an unknown id). */
export function district(id) {
  return BY_ID[id];
}

/** The id of the district that holds the point `[x, y]` (metres east/north of the house). */
export function districtAt(p) {
  for (const d of DISTRICTS) if (d.test(p)) return d.id;
  return 'garage';
}

/**
 * Getaways beyond the drivable city (reached from the phone, never driven to).
 * `weeks` away and `cost` in personal dollars; the founder system owns what they give.
 */
export const OUTER_AREAS = [
  { id: 'fogcoast', name: 'Fog Coast', blurb: 'Beach houses, retreat centres and parties you hear about afterwards.', weeks: 1, cost: 3000 },
  { id: 'vineyard', name: 'Vineyard Valley', blurb: 'Wine country, where billionaires network between tastings.', weeks: 1, cost: 8000 },
  { id: 'tahoe', name: 'Tahoe Ridge', blurb: 'Ski cabins and off-sites that officially never happened.', weeks: 2, cost: 15000 },
];
