// Every place the founder can go. `at` is an exact junction of the drivable
// street network (src/driving/network.js), in metres east/north of the house;
// the 3D city and the travel system are built from this list, and a test
// checks every coordinate against the network (test/venues.test.js). Ids are
// final. This file also holds the numbers of getting around (TRAVEL).

import { HOME } from '../constants.js';
import { BRANDS } from './brands.js';

/**
 * @typedef {object} Venue
 * @property {string} id final id, used in saves and by every module
 * @property {string} name what the player sees
 * @property {import('../types.js').VenueType} type decides the generic activities and the look of the venue screen
 * @property {import('../types.js').DistrictId} district
 * @property {[number, number]} at junction of the street network, metres east/north of the house
 * @property {string} blurb one or two lines of flavour for the venue screen
 * @property {number} [hq] the stage whose lease is signed here (see STAGES in constants.js)
 * @property {true} [home] the house: the only venue you walk around in
 * @property {true} [night] only open at night (`env.night`)
 * @property {number} [minStage] the venue has nothing to offer before this stage (the convention centre)
 * @property {import('../types.js').RivalId} [rival] the rival whose headquarters this is
 */

/** @type {Venue[]} */
export const VENUES = [
  // ------------------------------------------------- The Garage Belt ---
  { id: 'home', name: "Uncle Ray's Garage", type: 'home', district: 'garage', at: HOME, hq: 1, home: true,
    blurb: 'A workbench, a space heater and a whiteboard that still has Ray\u2019s old circuit on it. Rent: taking out the bins.' },
  { id: 'beacon-tower', name: 'Beacon Tower', type: 'landmark', district: 'garage', at: [-104, 220],
    blurb: 'The white tower on the hill. From the top the whole bay looks like a market map.' },
  { id: 'dots-diner', name: "Dot's All-Day Diner", type: 'cafe', district: 'garage', at: [-123, -101],
    blurb: 'Bottomless coffee, sticky menus and neighbours who will try anything once if you ask nicely.' },
  { id: 'ramen-bar', name: 'Ramen Profitable', type: 'leisure', district: 'garage', at: [-38, -194],
    blurb: 'Eight stools, one pot, and a wall of polaroids of founders who paid with equity. (They no longer accept equity.)' },
  { id: 'gym', name: 'Burnout Barbell Club', type: 'leisure', district: 'garage', at: [214, 57],
    blurb: 'No mirrors, no smoothies, no wifi. The only place in the city where nobody pitches you.' },
  { id: 'car-dealer', name: 'Second Gear Motors', type: 'shop', district: 'garage', at: [454, -116],
    blurb: 'Pre-loved hatchbacks up front, things with gull-wing doors in the back for when the round closes.' },

  // ------------------------------------------------------ Mission Row ---
  { id: 'hacker-house', name: 'The Hacker House', type: 'hq', district: 'mission', at: [-423, -148], hq: 2,
    blurb: 'Eight desks, eleven founders, one bathroom schedule. The lease comes with a beanbag and a mural of a rocket.' },
  { id: 'founders-green', name: "Founders' Green", type: 'landmark', district: 'mission', at: [-350, -31],
    blurb: 'The square where half the city\u2019s companies were named on a napkin. Good for thinking, better for eavesdropping.' },
  { id: 'mission-cafe', name: 'Bean There, Pivoted That', type: 'cafe', district: 'mission', at: [-209, -9],
    blurb: 'Every table is a meeting. The barista has passed on three unicorns and will tell you about each one.' },
  { id: 'angel-loft', name: 'The Angel Loft', type: 'angel', district: 'mission', at: [-527, 154],
    blurb: 'A converted print shop where people who got lucky once write small cheques to people who might.' },
  { id: 'mission-cowork', name: 'Desk Jockey Co-working', type: 'cowork', district: 'mission', at: [-445, -364],
    blurb: 'Hot desks, cold brew and a notice board of meetups. Somebody here is always hiring; somebody is always quitting.' },
  { id: 'accelerator', name: 'Liftoff Yard', type: 'accelerator', district: 'mission', at: [-639, -76],
    blurb: 'Twelve weeks, a little money and a lot of advice, ending on stage at the Demo Dome. Applications are always "closing soon".' },

  // ---------------------------------------------------------- SoMarket ---
  { id: 'standup-works', name: BRANDS.cowork.name, type: 'cowork', district: 'somarket', at: [104, -1105], hq: 3,
    blurb: 'Twenty desks under exposed pipes, a gong for closed deals, and neighbours who will copy your pricing page by Friday.' },
  { id: 'somarket-office', name: 'One SoMarket Plaza', type: 'hq', district: 'somarket', at: [294, -1435], hq: 4,
    blurb: 'A whole floor on SoMarket Avenue with your logo in the lobby. Room for 120 people and one very loud espresso machine.' },
  { id: 'demo-dome', name: 'The Demo Dome', type: 'arena', district: 'somarket', at: [629, -1650],
    blurb: 'The arena for keynotes, demo days and launches. Two thousand seats, one clicker, no second takes.' },
  { id: 'newsroom', name: `${BRANDS.press.name} Newsroom`, type: 'media', district: 'somarket', at: [493, -1514],
    blurb: `Where launches become headlines and headlines become screenshots on ${BRANDS.social.name}. They love a scoop and adore a scandal.` },
  { id: 'convention-center', name: 'Bayside Expo Hall', type: 'convention', district: 'somarket', at: [962, -1593], minStage: 4,
    blurb: 'Trade shows, user conferences and a carpet that has seen every lanyard in the industry. Booths are for companies with something to announce.' },
  { id: 'somarket-cafe', name: 'Burn Rate Coffee', type: 'cafe', district: 'somarket', at: [137, -1312],
    blurb: 'Nine-dollar pour-overs and the best-connected queue in the city. Half the term sheets in town started at the pastry case.' },
  { id: 'unicorn-tower', name: 'The Unicorn Tower', type: 'landmark', district: 'somarket', at: [689, -1319],
    blurb: 'The supertall that stands empty, waiting. Its top floor opens only for the richest founder in the city.' },
  { id: 'chase-hq', name: 'Blitzly HQ', type: 'rival', district: 'somarket', at: [-121, -1460], rival: 'chase',
    blurb: 'Chase Sterling\u2019s headquarters: a slide in the lobby, a neon "Day One" sign and a press wall bigger than the product team.' },
  { id: 'kovac-hq', name: 'CopyKat Studios', type: 'rival', district: 'somarket', at: [980, -1301], rival: 'kovac',
    blurb: 'The Kovac Twins\u2019 app factory. Forty-one products on the lobby screen; thirty-nine of them look familiar.' },

  // ---------------------------------------------------- Spire District ---
  { id: 'the-spire', name: 'The Spire', type: 'landmark', district: 'spire', at: [192, -731],
    blurb: 'The needle that gave the district its name. Old money looks down from it and pretends not to check your valuation.' },
  { id: 'exchange', name: 'San Venturo Stock Exchange', type: 'exchange', district: 'spire', at: [376, -953],
    blurb: 'Home of The Bell. Ring it once and your company belongs to everyone with a brokerage app.' },
  { id: 'bank', name: 'First Bay Trust', type: 'bank', district: 'spire', at: [232, -977],
    blurb: 'Loans, credit lines and a banker who has seen your burn rate and would like a word.' },
  { id: 'law-firm', name: 'Sue, Settle & Howe LLP', type: 'law', district: 'spire', at: [416, -541],
    blurb: 'Patents, term sheets and cease-and-desist letters, drafted by the hour and argued by the comma.' },
  { id: 'corp-conglomerate', name: 'Amalgamated Everything, Inc.', type: 'corporate', district: 'spire', at: [583, -920],
    blurb: 'Forty floors of procurement. They buy software the way glaciers move: slowly, and then it reshapes the landscape.' },
  { id: 'corp-insurance', name: 'Bay Mutual Assurance', type: 'corporate', district: 'spire', at: [86, -1000],
    blurb: 'A hundred-year-old insurer with a "digital transformation" budget and a committee for every decision.' },
  { id: 'spire-building', name: 'Pinnacle House', type: 'hq', district: 'spire', at: [447, -737], hq: 5,
    blurb: 'A whole building with your name over the door, between the banks and the lawyers. Unicorns live here.' },
  { id: 'rooftop-bar', name: 'Altitude Sickness', type: 'leisure', district: 'spire', at: [279, -357], night: true,
    blurb: 'A rooftop bar that only wakes after dark. Rare investors, loose talk about rivals, and a guest list you are barely on.' },

  // --------------------------------------------------- Sand Ridge Road ---
  { id: 'hale-capital', name: 'Hale Capital', type: 'vc', district: 'sandridge', at: [-767, -1136],
    blurb: 'Victoria Hale\u2019s firm. No logo on the door, a waiting list for the waiting room, and the best coffee you will ever be nervous over.' },
  { id: 'podcast-capital', name: 'Podcast Capital', type: 'vc', district: 'sandridge', at: [-477, -1089],
    blurb: 'Every partner has a show. Every answer is a quote from it. Bring metrics and a microphone-friendly origin story.' },
  { id: 'seed-fund', name: 'First Cheque Club', type: 'vc', district: 'sandridge', at: [-365, -866],
    blurb: 'Seed investors at the near end of the Road, proud to be "first money in" and prouder to remind you of it later.' },
  { id: 'growth-fund', name: 'Tidal Growth Partners', type: 'vc', district: 'sandridge', at: [-878, -1368],
    blurb: 'Late-stage money that arrives by the hundred million, with a spreadsheet for every promise you make.' },
  { id: 'sovereign-fund', name: 'Northwind Sovereign Fund', type: 'vc', district: 'sandridge', at: [-1201, -1206],
    blurb: 'A quiet office that manages the savings of an entire country. They think in decades and wire in billions.' },
  { id: 'city-hall', name: 'San Venturo City Hall', type: 'cityhall', district: 'sandridge', at: [-1280, -1645],
    blurb: 'Permits, hearings and the regulators\u2019 office. The dome is gold; the patience inside is not.' },
  { id: 'court', name: 'Bay County Courthouse', type: 'court', district: 'sandridge', at: [-990, -1599],
    blurb: 'Where patent fights and subpoenas end up. Wear a tie, bring prior art.' },

  // -------------------------------------------------------- Palo Verde ---
  { id: 'university', name: 'Palo Verde University', type: 'university', district: 'paloverde', at: [-1056, -248],
    blurb: 'Sandstone arches, career fairs and research labs. The best engineers in the bay are here, deciding who to ignore.' },
  { id: 'the-switchbacks', name: 'The Switchbacks', type: 'landmark', district: 'paloverde', at: [-1107, 61],
    blurb: 'Eight hairpins of brick and hydrangeas. Tourists film it; founders use it to test their brakes and their nerve.' },
  { id: 'okafor-lab', name: 'Meridian Labs', type: 'rival', district: 'paloverde', at: [-1330, -401], rival: 'okafor',
    blurb: 'Dr. Mei Lin Okafor\u2019s lab: whiteboards floor to ceiling, a safety team with veto power and a hiring bar you can see from orbit.' },
  { id: 'research-institute', name: 'The Gradient Institute', type: 'lab', district: 'paloverde', at: [-879, -433],
    blurb: 'An independent AI research house. Seminars on Thursdays, researchers who can be tempted, and a reading group that never ends.' },
  { id: 'faculty-club', name: 'The Faculty Club', type: 'angel', district: 'paloverde', at: [-978, 188],
    blurb: 'Professors with patents and founders with exits, investing over lukewarm sherry. Smart money, long memory.' },
  { id: 'gallery', name: 'Gallery of Modern Exits', type: 'shop', district: 'paloverde', at: [-1268, 142],
    blurb: 'Art, watches and rare tech for people whose shares have vested. Every piece comes with a story to tell at dinner.' },
  { id: 'realtor', name: 'Hilltop & Humble Realty', type: 'shop', district: 'paloverde', at: [-1008, -561],
    blurb: 'From a room in a shared flat to a mansion in the hills, and a beach house on the Fog Coast for the truly liquid.' },

  // --------------------------------------------- Crestview Campus Zone ---
  { id: 'omnicorp', name: 'Omnicorp Campus', type: 'megacorp', district: 'crestview', at: [-1653, -240], rival: 'omnicorp',
    blurb: 'A ring-shaped campus with its own weather. Slow, enormous, and interested in everything you are doing.' },
  { id: 'crestview-campus', name: 'Crestline Campus', type: 'hq', district: 'crestview', at: [-1570, -758], hq: 6,
    blurb: 'Your own campus among the giants: shuttle buses, a cafeteria with a sushi chef, room for five thousand people.' },
  { id: 'rex-hq', name: 'Hollander Holdings', type: 'rival', district: 'crestview', at: [-1636, -1275], rival: 'rex',
    blurb: 'Rex "The Shark" Hollander\u2019s tower. The aquarium in the lobby is not a metaphor. The offer on the table might be.' },
  { id: 'golden-span-view', name: 'Golden Span Viewpoint', type: 'landmark', district: 'crestview', at: [-1624, 507],
    blurb: 'The best view of the Golden Span in the city: red steel, fog underneath, and a bench for big decisions.' },
  { id: 'partner-plaza', name: 'Crestview Partner Plaza', type: 'corporate', district: 'crestview', at: [-1523, -1052],
    blurb: 'Where Big Tech meets "the ecosystem": partnership teams, distribution deals and badges that open only some doors.' },

  // -------------------------------------------- Oakline Docks & East Bay ---
  { id: 'sea-lion-pier', name: 'Sea Lion Pier', type: 'landmark', district: 'oakline', at: [-322, 717],
    blurb: 'Barking sea lions, sourdough and tourists: the most honest focus group in San Venturo Bay.' },
  { id: 'ferry-hall', name: 'Ferry Hall', type: 'landmark', district: 'oakline', at: [938, -796],
    blurb: 'The old clock tower at the foot of SoMarket Avenue. Farmers\u2019 market on Saturdays, commuters every day, customers everywhere.' },
  { id: 'singularity-site', name: 'Singularity Labs Site', type: 'site', district: 'oakline', at: [-920, 812], hq: 7,
    blurb: 'A fenced-off stretch of waterfront with a hum behind it. Something very large is going to be built here. Possibly by you.' },
  { id: 'factory', name: 'Oakline Fabrication Yard', type: 'factory', district: 'oakline', at: [-1190, 579],
    blurb: 'Assembly lines for rent by the month. If your product has screws in it, it will pass through here.' },
  { id: 'biolab', name: 'Petri & Partners Bio Labs', type: 'lab', district: 'oakline', at: [-577, 463],
    blurb: 'Shared wet labs and clean rooms. Bring your own pipettes; the centrifuge has a waiting list.' },
  { id: 'datacenter', name: 'The Cold Aisle', type: 'datacenter', district: 'oakline', at: [-23, 558],
    blurb: 'Racks, chillers and the city\u2019s whole supply of GPUs behind one badge reader. Everyone wants more than there is.' },
  { id: 'port', name: 'Port of Oakline', type: 'port', district: 'oakline', at: [681, -268],
    blurb: 'Containers in, containers out. Warehouses, delivery fleets and the people who know where your shipment really is.' },
];

const BY_ID = new Map(VENUES.map((v) => [v.id, v]));

/** The venue with this id (undefined for an unknown id, or for anything that is not a string). */
export function venue(id) {
  return typeof id === 'string' ? BY_ID.get(id) : undefined;
}

/** All venues of one type. */
export function venuesOfType(type) {
  return VENUES.filter((v) => v.type === type);
}

/** All venues in one district. */
export function venuesIn(districtId) {
  return VENUES.filter((v) => v.district === districtId);
}

/** The venue where the lease for `stage` is signed. */
export function hqVenue(stage) {
  return VENUES.find((v) => v.hq === stage);
}

/** The headquarters of a rival. */
export function rivalVenue(rivalId) {
  return VENUES.find((v) => v.rival === rivalId);
}

/** Straight-line metres between two venues (or venue ids); 0 when either is unknown. */
export function venueDistance(a, b) {
  const p = (typeof a === 'string' ? venue(a) : a)?.at;
  const q = (typeof b === 'string' ? venue(b) : b)?.at;
  if (!p || !q) return 0;
  return Math.hypot(q[0] - p[0], q[1] - p[1]);
}

/** The venue of `type` nearest to venue `from` (id or venue); undefined when there is none. */
export function nearestOfType(type, from = 'home') {
  let best;
  for (const v of VENUES) if (v.type === type && (!best || venueDistance(from, v) < venueDistance(from, best))) best = v;
  return best;
}

/**
 * Getting around (G.1). A trip costs game time by distance, never by how long the drive took:
 * weeks = straight-line metres × `detour` / range, where range is metres per game week (the
 * founder's own car has its own: data/lifestyle.js CARS). Fares come out of personal cash.
 */
export const TRAVEL = {
  detour: 1.7,
  range: { cab: 2600, rail: 1200, walk: 1200 },
  fare: { base: 15, perKm: 10, perStage: 0.15, rail: 3 },
  /** Stress taken off by driving yourself, per trip. */
  driveRelief: 2,
  labels: {
    drive: 'Drive',
    auto: 'Let the car drive',
    cab: `Take an ${BRANDS.robotaxi.name}`,
    rail: `Take ${BRANDS.transit.name}`,
    skip: 'Skip the ride',
    walk: 'Walk home',
    return: 'Back home',
  },
};
