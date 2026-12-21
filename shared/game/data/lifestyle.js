// Founder backgrounds and the things personal money buys (starter set; the
// founder builder owns and deepens this file).

/** Backgrounds offered at creation: each adds to the stat spread and names a small perk. */
export const BACKGROUNDS = [
  { id: 'dropout', name: 'CS dropout', blurb: 'You left with half a degree and a whole idea.', stats: { tech: 2, vision: 1 }, perk: 'Hacking on the product gives a little more.' },
  { id: 'hustler', name: 'Door-to-door seller', blurb: 'You have sold knives, solar panels and once, a door.', stats: { hustle: 2, charisma: 1 }, perk: 'Selling to friends lands more often.' },
  { id: 'designer', name: 'Agency designer', blurb: 'You can make anything look inevitable.', stats: { vision: 2, charisma: 1 }, perk: 'Launches make a bit more noise.' },
  { id: 'bigtech', name: 'Big Tech escapee', blurb: 'Four years of free lunch taught you what not to build.', stats: { tech: 1, grit: 1, vision: 1 }, perk: 'You start with a little more saved.' },
  { id: 'athlete', name: 'Former athlete', blurb: 'You know what a training block is and what losing feels like.', stats: { grit: 2, hustle: 1 }, perk: 'Stress wears off faster.' },
];

/** Homes, cheapest first. `energy` adds to weekly energy recovery, `rent` is personal dollars per week. */
export const HOMES = [
  { id: 'garage-cot', name: "A cot in Ray's garage", price: 0, rent: 0, energy: 0, status: 0, blurb: 'It smells of solder. The price is right.' },
  { id: 'shared-flat', name: 'Room in a shared flat', price: 0, rent: 450, energy: 4, status: 1, blurb: 'Four flatmates, one of whom is "between startups".' },
  { id: 'loft', name: 'SoMarket loft', price: 0, rent: 1900, energy: 8, status: 2, blurb: 'Exposed brick, exposed neighbours.' },
  { id: 'townhouse', name: 'Painted townhouse', price: 2_400_000, rent: 0, energy: 12, status: 4, blurb: 'A pastel Victorian with a bay window and a waiting list for the plumber.' },
  { id: 'mansion', name: 'Mansion in the hills', price: 18_000_000, rent: 0, energy: 16, status: 7, blurb: 'A gate, a view, and rooms you have not found yet.' },
  { id: 'beach-house', name: 'Fog Coast beach house', price: 42_000_000, rent: 0, energy: 20, status: 9, blurb: 'The ocean, the fog, and no reception at all.' },
];

/**
 * Cars, slowest first: `{ id, name, price, paint, topSpeed, accel, autopilot, range, status, blurb }`.
 * `range` is metres per game week (travel time: data/venues.js TRAVEL), `topSpeed` (m/s) and
 * `accel` (m/s²) are for the driving model, `paint` is the body colour. `ownbrand` is the car of
 * the founder's own company: offered only to founders in an industry that makes them.
 */
export const CARS = [
  { id: 'hatchback', name: "Uncle Ray's hatchback", price: 0, paint: '#b9c0c9', topSpeed: 26, accel: 2.4, autopilot: false, range: 1800, status: 0, blurb: 'Two hundred thousand miles and a tape deck.' },
  { id: 'sedan', name: 'Electric sedan', price: 48_000, paint: '#2f6fed', topSpeed: 34, accel: 3.6, autopilot: true, range: 2600, status: 2, blurb: 'Quiet, quick and it parks itself.' },
  { id: 'supercar', name: 'Supercar', price: 380_000, paint: '#e4572e', topSpeed: 46, accel: 5.2, autopilot: true, range: 3600, status: 6, blurb: 'Gull-wing doors. Nowhere to put groceries.' },
  { id: 'ownbrand', name: 'Your own self-driving car', price: 120_000, paint: '#f2a65a', topSpeed: 40, accel: 4.4, autopilot: true, range: 3600, status: 8, blurb: 'Your logo on the hood. It drives better than you do.' },
];

/** Things to collect. Pure status and resale value. */
export const COLLECTIONS = [
  { id: 'watch', name: 'A serious watch', price: 35_000, status: 1, blurb: 'It tells the time and several other people what you are worth.' },
  { id: 'art', name: 'A very large painting', price: 450_000, status: 3, blurb: 'It is about "the feed". You nod.' },
  { id: 'retro-tech', name: 'Rare vintage computers', price: 120_000, status: 2, blurb: 'Beige, heavy, priceless to exactly the right people.' },
];

/** Good causes for philanthropy. */
export const CAUSES = [
  { id: 'schools', name: 'Coding labs for public schools' },
  { id: 'parks', name: 'Redwood Commons restoration' },
  { id: 'research', name: 'Open AI-safety research' },
];

/**
 * Personal activities for `founder/do { what }`. Those with a `spot` (one of HOME_SPOTS) are also
 * offered in the house at that spot; several activities may share a spot.
 * `energy` is what it costs (negative: it restores), `stress` the change in stress.
 */
export const ACTIVITIES = [
  { id: 'sleep', name: 'Sleep in', spot: 'bed', energy: -35, stress: -8, blurb: 'Eight whole hours. Unheard of.' },
  { id: 'gym', name: 'Work out', spot: 'gym', energy: 10, stress: -14, blurb: 'Lift something heavier than your inbox.' },
  { id: 'eat', name: 'Cook a real meal', spot: 'kitchen', energy: -12, stress: -4, blurb: 'Not from a packet, for once.' },
  { id: 'hack', name: 'Hack on the product', spot: 'desk', energy: 15, stress: 3, blurb: 'Headphones on. Ship something.' },
  { id: 'sell', name: 'Sell to friends', spot: 'desk', energy: 8, stress: 4, blurb: 'Knock, smile, demo, repeat.' },
  { id: 'dinner', name: 'Dinner with Uncle Ray', spot: 'ray', energy: -15, stress: -10, blurb: 'He grills. You listen. Somehow it helps.' },
  { id: 'hangout', name: 'Hang out with Sam', spot: 'sam', energy: -8, stress: -9, blurb: 'Video games and zero roadmap talk. Mostly.' },
  { id: 'drive', name: 'Take a scenic drive', spot: null, energy: -5, stress: -7, blurb: 'Windows down along the Bayfront.' },
];

const find = (list) => (id) => (typeof id === 'string' ? list.find((item) => item.id === id) : undefined);
export const background = find(BACKGROUNDS);
export const home = find(HOMES);
export const car = find(CARS);
export const collection = find(COLLECTIONS);
export const activity = find(ACTIVITIES);
