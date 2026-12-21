// Named investors (starter set; ids and venues are final, the funding builder
// adds more and deepens them). Each is tied to the venue where you meet them.

/**
 * @typedef {object} InvestorDef
 * @property {string} id
 * @property {string} name the person across the table
 * @property {string} firm
 * @property {'angel'|'accelerator'|'seed'|'vc'|'growth'|'sovereign'} tier
 * @property {string} venue venue id where coffee and pitches happen
 * @property {[number, number]} cheque smallest and largest investment, dollars
 * @property {number} minStage company stage from which they take a meeting
 * @property {import('../types.js').RoundId[]} rounds the rounds they join
 * @property {{ growth: number, revenue: number, pmf: number, hype: number, team: number, vision: number }} tastes
 *   weights 0..2 used by the pitch duel and to judge the company
 * @property {string[]} industries industry ids they especially like (empty: no preference)
 * @property {number} toughness 1..10
 * @property {number} patience duel rounds they sit through (4..6)
 * @property {boolean} boardSeat asks for a board seat when they lead
 * @property {string} quirk how they talk
 * @property {string} blurb
 */

/** @type {InvestorDef[]} */
export const INVESTORS = [
  { id: 'bea', name: 'Auntie Bea Okonkwo', firm: 'The Angel Loft', tier: 'angel', venue: 'angel-loft', cheque: [25_000, 120_000], minStage: 2, rounds: ['preseed'],
    tastes: { growth: 0.6, revenue: 0.4, pmf: 0.8, hype: 0.5, team: 1.6, vision: 1.4 }, industries: [], toughness: 2, patience: 6, boardSeat: false,
    quirk: 'Calls everyone "dear" and remembers your mother\u2019s name.', blurb: 'Sold a bakery chain, now funds people she would trust with her keys.' },
  { id: 'dex', name: 'Dex Marlowe', firm: 'The Angel Loft', tier: 'angel', venue: 'angel-loft', cheque: [50_000, 250_000], minStage: 2, rounds: ['preseed', 'seed'],
    tastes: { growth: 1.4, revenue: 0.6, pmf: 1, hype: 1.2, team: 0.8, vision: 1 }, industries: ['consumer', 'saas'], toughness: 4, patience: 5, boardSeat: false,
    quirk: 'Starts every sentence with "When I exited…"', blurb: 'Two exits, one crater. Likes charts that go up and founders who do not sleep.' },
  { id: 'imani', name: 'Prof. Imani Castellanos', firm: 'The Faculty Club', tier: 'angel', venue: 'faculty-club', cheque: [100_000, 400_000], minStage: 2, rounds: ['preseed', 'seed'],
    tastes: { growth: 0.5, revenue: 0.5, pmf: 0.9, hype: 0.2, team: 1.2, vision: 1.5 }, industries: ['ai', 'bio', 'climate', 'hardware'], toughness: 5, patience: 6, boardSeat: false,
    quirk: 'Grades your pitch out loud.', blurb: 'Holds forty patents and one grudge against hand-waving.' },
  { id: 'celeste', name: 'Celeste Varga', firm: 'Private office', tier: 'angel', venue: 'rooftop-bar', cheque: [250_000, 1_000_000], minStage: 2, rounds: ['preseed', 'seed', 'A'],
    tastes: { growth: 1, revenue: 0.5, pmf: 0.6, hype: 1.6, team: 0.8, vision: 1.3 }, industries: [], toughness: 5, patience: 4, boardSeat: false,
    quirk: 'Only takes meetings after dark and never sits down.', blurb: 'Nobody knows where the money came from. Everybody takes the cheque.' },
  { id: 'liftoff', name: 'Gus Whitlock', firm: 'Liftoff Yard', tier: 'accelerator', venue: 'accelerator', cheque: [150_000, 150_000], minStage: 2, rounds: ['preseed'],
    tastes: { growth: 1.2, revenue: 0.6, pmf: 1.1, hype: 0.8, team: 1.3, vision: 1 }, industries: [], toughness: 3, patience: 5, boardSeat: false,
    quirk: 'Speaks in batch numbers: "Very winter-nineteen energy."', blurb: 'Runs the accelerator. Twelve weeks, a standard deal and a demo day at the Dome.' },
  { id: 'priya', name: 'Priya Raman', firm: 'First Cheque Club', tier: 'seed', venue: 'seed-fund', cheque: [1_000_000, 3_500_000], minStage: 2, rounds: ['seed'],
    tastes: { growth: 1.3, revenue: 0.8, pmf: 1.4, hype: 0.7, team: 1.1, vision: 0.9 }, industries: [], toughness: 5, patience: 5, boardSeat: true,
    quirk: 'Asks "and then what?" until you run out of answers.', blurb: 'First institutional money in. Wants proof somebody would miss you if you vanished.' },
  { id: 'brock', name: 'Brock Tanner', firm: 'Podcast Capital', tier: 'vc', venue: 'podcast-capital', cheque: [6_000_000, 45_000_000], minStage: 4, rounds: ['A', 'B'],
    tastes: { growth: 1.6, revenue: 1, pmf: 1, hype: 1.4, team: 0.7, vision: 1.1 }, industries: ['consumer', 'fintech', 'ai'], toughness: 6, patience: 5, boardSeat: true,
    quirk: 'Answers only in quotes from his own podcast.', blurb: '"As I said on episode 212: the best time to invest was yesterday. The second best is after diligence."' },
  { id: 'hale', name: 'Victoria Hale', firm: 'Hale Capital', tier: 'vc', venue: 'hale-capital', cheque: [10_000_000, 120_000_000], minStage: 4, rounds: ['A', 'B', 'C'],
    tastes: { growth: 1.3, revenue: 1.3, pmf: 1.2, hype: 0.5, team: 1.2, vision: 1.4 }, industries: [], toughness: 8, patience: 5, boardSeat: true,
    quirk: 'Never raises her voice and never forgets a number.', blurb: 'The legend of Sand Ridge Road. A mentor to founders she believes in, for as long as she believes.' },
  { id: 'marguerite', name: 'Marguerite Voss', firm: 'Tidal Growth Partners', tier: 'growth', venue: 'growth-fund', cheque: [120_000_000, 900_000_000], minStage: 5, rounds: ['C', 'growth'],
    tastes: { growth: 1.2, revenue: 1.8, pmf: 0.8, hype: 0.3, team: 0.9, vision: 0.6 }, industries: [], toughness: 7, patience: 4, boardSeat: true,
    quirk: 'Brings her own spreadsheet of your numbers.', blurb: 'Late-stage money that expects a path to the Bell and a seat near the door.' },
  { id: 'henrik', name: 'Henrik Aaland', firm: 'Northwind Sovereign Fund', tier: 'sovereign', venue: 'sovereign-fund', cheque: [1_000_000_000, 12_000_000_000], minStage: 6, rounds: ['growth', 'public'],
    tastes: { growth: 0.8, revenue: 1.5, pmf: 0.6, hype: 0.2, team: 1, vision: 1.6 }, industries: ['ai', 'climate'], toughness: 8, patience: 6, boardSeat: false,
    quirk: 'Thinks in decades; long silences are him doing arithmetic.', blurb: 'Invests a country\u2019s savings. Wants to know what the world looks like if you win.' },
];

const BY_ID = Object.fromEntries(INVESTORS.map((i) => [i.id, i]));

/** The definition of an investor (undefined for an unknown id). */
export function investorDef(id) {
  return BY_ID[id];
}

/** Investors who meet at a venue. */
export function investorsAt(venueId) {
  return INVESTORS.filter((i) => i.venue === venueId);
}

/** Round names in order, with the label shown to the player. */
export const ROUND_LABELS = { none: 'Bootstrapped', preseed: 'Pre-seed', seed: 'Seed', A: 'Series A', B: 'Series B', C: 'Series C', growth: 'Growth round', public: 'Public' };
