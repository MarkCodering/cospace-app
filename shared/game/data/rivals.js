// The five rivals and the eight competitive moves (concept doc, "Competition
// and rivals"). Rival ids are final; the numbers and lines are a starter set
// owned by the rivals builder.

/**
 * @typedef {object} RivalDef
 * @property {import('../types.js').RivalId} id
 * @property {string} name the company
 * @property {string} founder who runs it
 * @property {'hype'|'tech'|'acquirer'|'growth'|'megacorp'} archetype
 * @property {string} color
 * @property {string} venue headquarters (venue id)
 * @property {string} blurb
 * @property {number} appearStage the player's stage at which this rival enters the game
 * @property {number} valuation valuation when it appears, dollars
 * @property {number} growth weekly valuation growth while active (fraction, before the economy)
 * @property {number} share fraction of the player's market this rival holds when it appears
 * @property {{ fromWeek: number, rate: number, alignment: number } | null} lab frontier lab:
 *   the week it opens, capability points per week, and how careful it is (0..100)
 * @property {Object<string, number>} moves conflict type → weight (how the rival likes to attack)
 * @property {number} aggression 0..1 chance per quarter to start a move when it can
 * @property {string[]} lines things this rival says (news, modals)
 */

/** @type {RivalDef[]} */
export const RIVALS = [
  {
    id: 'chase',
    name: 'Blitzly',
    founder: 'Chase Sterling',
    archetype: 'hype',
    color: '#ff5d8f',
    venue: 'chase-hq',
    blurb: 'A charming serial founder with endless VC backing. He wins through hype and fundraising.',
    appearStage: 3,
    valuation: 30_000_000,
    growth: 0.022,
    share: 0.1,
    lab: { fromWeek: 300, rate: 0.5, alignment: 35 },
    moves: { prBattle: 3, investorLockout: 3, priceWar: 2, featureRace: 1 },
    aggression: 0.5,
    lines: ['"We are not a company. We are a movement."', '"I raised a round on the way here."', '"Second place is just first place with worse PR."'],
  },
  {
    id: 'okafor',
    name: 'Meridian Labs',
    founder: 'Dr. Mei Lin Okafor',
    archetype: 'tech',
    color: '#58c4dd',
    venue: 'okafor-lab',
    blurb: 'A brilliant AI researcher who left Big Tech. She wins through technology and talent.',
    appearStage: 4,
    valuation: 250_000_000,
    growth: 0.02,
    share: 0.08,
    lab: { fromWeek: 200, rate: 0.36, alignment: 82 },
    moves: { featureRace: 3, talentPoach: 3, patentFight: 1 },
    aggression: 0.35,
    lines: ['"Ship it when it is right, not when it is loud."', '"Your architecture is brave. I mean that as a diagnosis."', '"We should talk about safety before one of us regrets it."'],
  },
  {
    id: 'rex',
    name: 'Hollander Holdings',
    founder: 'Rex "The Shark" Hollander',
    archetype: 'acquirer',
    color: '#e0a030',
    venue: 'rex-hq',
    blurb: 'A billionaire acquirer who buys or copies anything that works.',
    appearStage: 4,
    valuation: 4_000_000_000,
    growth: 0.012,
    share: 0.06,
    lab: null,
    moves: { hostileAcquisition: 4, featureRace: 2, partnershipBlock: 2, patentFight: 1 },
    aggression: 0.4,
    lines: ['"Everything is for sale. You just have not heard the number."', '"I do not build. I collect."', '"Name your price. Then halve it."'],
  },
  {
    id: 'kovac',
    name: 'CopyKat Studios',
    founder: 'The Kovac Twins',
    archetype: 'growth',
    color: '#9be15d',
    venue: 'kovac-hq',
    blurb: 'Relentless growth hackers who launch dozens of cheap copycat apps.',
    appearStage: 3,
    valuation: 12_000_000,
    growth: 0.024,
    share: 0.12,
    lab: null,
    moves: { priceWar: 4, featureRace: 3, prBattle: 1 },
    aggression: 0.6,
    lines: ['"We shipped your roadmap last night."', '"Same thing, half the price, twice the notifications."', '"One of us never sleeps. We will not say which."'],
  },
  {
    id: 'omnicorp',
    name: 'Omnicorp',
    founder: 'The Omnicorp Board',
    archetype: 'megacorp',
    color: '#8d99ae',
    venue: 'omnicorp',
    blurb: 'The Big Tech megacorp in the Crestview Campus Zone: slow but huge, and the final boss of the market.',
    appearStage: 5,
    valuation: 900_000_000_000,
    growth: 0.004,
    share: 0.2,
    lab: { fromWeek: 180, rate: 0.345, alignment: 30 },
    moves: { talentPoach: 3, patentFight: 3, partnershipBlock: 3, hostileAcquisition: 1 },
    aggression: 0.45,
    lines: ['"Omnicorp welcomes competition in every market it has not entered yet."', '"Our lawyers have lawyers."', '"We noticed you. That is rarely good news."'],
  },
];

const BY_ID = Object.fromEntries(RIVALS.map((r) => [r.id, r]));

/** The definition of a rival (undefined for an unknown id). */
export function rivalDef(id) {
  return BY_ID[id];
}

/**
 * @typedef {object} ConflictDef
 * @property {import('../types.js').ConflictType} type
 * @property {string} name
 * @property {string} blurb what it does
 * @property {number} weeks how long it lasts when nobody ends it
 * @property {number} cost what it costs the player to start it, in weeks of their own burn
 * @property {{ id: string, label: string, hint: string, costWeeks: number, odds: number }[]} counters the concept's
 *   counters: `costWeeks` is cash in weeks of burn, `odds` the chance (0..1) that the counter ends the conflict in the player's favour
 */

/** @type {ConflictDef[]} */
export const CONFLICTS = [
  { type: 'priceWar', name: 'Price war', blurb: 'Undercut prices to steal customers; burns cash on both sides.', weeks: 10, cost: 3,
    counters: [
      { id: 'outlast', label: 'Out-last them', hint: 'Match the price and wait. Needs runway.', costWeeks: 3, odds: 0.6 },
      { id: 'upmarket', label: 'Move upmarket', hint: 'Let them have the bargain hunters.', costWeeks: 1, odds: 0.5 },
    ] },
  { type: 'talentPoach', name: 'Talent poach', blurb: 'Lure key people away with salary, equity or mission.', weeks: 6, cost: 2,
    counters: [
      { id: 'bonuses', label: 'Retention bonuses', hint: 'Pay people to stay.', costWeeks: 2, odds: 0.7 },
      { id: 'culture', label: 'Rally the culture', hint: 'An all-hands and an honest speech.', costWeeks: 0, odds: 0.45 },
    ] },
  { type: 'featureRace', name: 'Feature race', blurb: 'Copy a hit feature fast.', weeks: 8, cost: 2,
    counters: [
      { id: 'ship', label: 'Out-ship them', hint: 'All hands on the roadmap.', costWeeks: 1, odds: 0.55 },
      { id: 'patent', label: 'File patents', hint: 'Lawyers, diagrams, a moat.', costWeeks: 2, odds: 0.6 },
    ] },
  { type: 'prBattle', name: 'PR battle', blurb: 'Win the news cycle with a launch timed against theirs.', weeks: 5, cost: 1,
    counters: [
      { id: 'community', label: 'Rally your community', hint: 'Loyal users make better headlines.', costWeeks: 0, odds: 0.5 },
      { id: 'crisis', label: 'Hire crisis PR', hint: 'Professionals with calm voices.', costWeeks: 2, odds: 0.7 },
    ] },
  { type: 'investorLockout', name: 'Investor lock-out', blurb: 'Convince top VCs to back only one side.', weeks: 12, cost: 2,
    counters: [
      { id: 'revenue', label: 'Fund it from revenue', hint: 'Prove you do not need them.', costWeeks: 0, odds: 0.4 },
      { id: 'angels', label: 'Work the angels', hint: 'Smaller cheques, friendlier faces.', costWeeks: 1, odds: 0.6 },
    ] },
  { type: 'partnershipBlock', name: 'Partnership block', blurb: 'Sign an exclusive deal with a key supplier or distributor.', weeks: 10, cost: 3,
    counters: [
      { id: 'ownSupply', label: 'Build your own supply chain', hint: 'Slow and expensive; nobody can block it again.', costWeeks: 4, odds: 0.75 },
      { id: 'newPartner', label: 'Find a new partner', hint: 'Somebody else wants in.', costWeeks: 1, odds: 0.5 },
    ] },
  { type: 'hostileAcquisition', name: 'Hostile acquisition', blurb: 'Buy out investors\u2019 shares or the whole company.', weeks: 8, cost: 6,
    counters: [
      { id: 'control', label: 'Invoke founder control', hint: 'Works if your terms allow it.', costWeeks: 0, odds: 0.5 },
      { id: 'board', label: 'Rally a loyal board', hint: 'Call every director, twice.', costWeeks: 1, odds: 0.6 },
    ] },
  { type: 'patentFight', name: 'Patent fight', blurb: 'Sue or counter-sue over intellectual property.', weeks: 12, cost: 3,
    counters: [
      { id: 'priorArt', label: 'Find prior art', hint: 'Someone did it in 1998. Prove it.', costWeeks: 1, odds: 0.55 },
      { id: 'settle', label: 'Settle', hint: 'Pay, cross-license and move on.', costWeeks: 3, odds: 0.95 },
    ] },
];

const CONFLICT_BY_TYPE = Object.fromEntries(CONFLICTS.map((c) => [c.type, c]));

/** The definition of a conflict type (undefined when unknown). */
export function conflictDef(type) {
  return CONFLICT_BY_TYPE[type];
}
