// Calendar, stage gates, caps and every fixed id of the simulation. Numbers that
// tune one system live in that system's TUNING export (or in data/*.js), not
// here. This file imports nothing.

/** Version of the save format. Bump it and add a migration in state.js when the state shape changes. */
export const SAVE_VERSION = 1;

// ------------------------------------------------------------ calendar ---

/** Real seconds one game week lasts at 1× speed. */
export const WEEK_SECONDS = 15;
export const WEEKS_PER_MONTH = 4;
export const WEEKS_PER_QUARTER = 12;
export const WEEKS_PER_YEAR = 48;
export const TOTAL_YEARS = 10;
/** The race ends here at the latest: week 480 is the ten-year mark. */
export const TOTAL_WEEKS = TOTAL_YEARS * WEEKS_PER_YEAR;
/** The engine asks the client to autosave every this many weeks. */
export const SAVE_EVERY_WEEKS = 4;

/** The house (Uncle Ray's Garage) in game coordinates: metres east/north, as in src/driving/network.js. */
export const HOME = [-15, -2.5];

// ------------------------------------------------------------ fixed ids ---

export const MODES = ['create', 'play', 'ended'];
/** Founder stats, each 1..10. */
export const STATS = ['vision', 'hustle', 'charisma', 'tech', 'grit'];
/** Departments (anonymous headcount) and the skill keys of named people. */
export const ROLES = ['eng', 'design', 'sales', 'marketing', 'ops', 'research'];
export const INDUSTRIES = ['consumer', 'saas', 'fintech', 'hardware', 'bio', 'climate', 'ai'];
export const PRICING_MODELS = ['free', 'freemium', 'subscription', 'usage', 'enterprise', 'onetime'];
export const CHANNELS = ['billboards', 'social', 'influencers', 'sales', 'partnerships', 'popups'];
export const RIVALS = ['chase', 'okafor', 'rex', 'kovac', 'omnicorp'];
/** In the order the A.2 rule tests them (first match wins). */
export const DISTRICTS = ['crestview', 'oakline', 'paloverde', 'sandridge', 'somarket', 'spire', 'mission', 'garage'];
export const REP_TRACKS = ['industry', 'employer', 'public'];
export const CONFLICT_TYPES = ['priceWar', 'talentPoach', 'featureRace', 'prBattle', 'investorLockout', 'partnershipBlock', 'hostileAcquisition', 'patentFight'];
export const ENDINGS = ['golden', 'gilded', 'open', 'second', 'walkaway', 'bankrupt', 'ousted'];
export const ECONOMY_PHASES = ['boom', 'bubble', 'crash', 'recovery'];
export const ROUNDS = ['none', 'preseed', 'seed', 'A', 'B', 'C', 'growth', 'public'];
/**
 * The duel kinds the foundation ships (move deck and presentation). `duel.kinds()` is the live
 * list: a system adds a kind by exporting `duelKinds = { press: { … } }` (see types.js).
 */
export const DUEL_KINDS = ['pitch', 'negotiate', 'recruit', 'court', 'board', 'demo'];
/** How long a duel runs, by what is at stake (G.7): rounds per length. */
export const DUEL_LENGTHS = { quick: 3, standard: 4, boss: 6 };
export const GRADES = ['fail', 'pass', 'strong', 'legendary'];
export const TRADEOFFS = ['speed', 'balanced', 'quality'];
export const BUILD_KINDS = ['mvp', 'feature', 'polish', 'bugfix', 'product2'];
export const LAUNCH_VENUES = ['social', 'hackathon', 'keynote'];
/** Where a news item comes from. Display names of the press outlet and the social app are in data/brands.js. */
export const NEWS_SOURCES = ['press', 'social', 'nova', 'system'];
export const TONES = ['good', 'bad', 'warn', 'info', 'neutral'];
export const MODAL_TYPES = ['event', 'story', 'stage', 'board', 'offer', 'ending', 'burnout', 'insolvency', 'result', 'quarter'];
export const OUTBOX_KINDS = ['toast', 'news', 'modal', 'modalClosed', 'duel', 'sound', 'celebrate', 'world', 'mission', 'save'];
/** Sound cue ids an outbox `sound` item may carry (the audio module decides what each sounds like). */
export const SOUNDS = [
  'click', 'open', 'close', 'toast', 'good', 'bad', 'cash-in', 'cash-out', 'week', 'news', 'hire', 'launch',
  'stage-up', 'duel-hit', 'duel-miss', 'duel-win', 'duel-lose', 'alarm', 'level-up', 'ending',
];
export const VENUE_TYPES = [
  'home', 'hq', 'cafe', 'cowork', 'vc', 'angel', 'accelerator', 'bank', 'exchange', 'law', 'corporate',
  'university', 'lab', 'factory', 'datacenter', 'port', 'media', 'arena', 'court', 'cityhall', 'rival',
  'megacorp', 'landmark', 'shop', 'leisure', 'site', 'convention',
];
/**
 * Where a home activity happens inside the house. Every activity offered at `home` has one.
 * (`car` and `door` are spots of the client only: they ask for a ride.)
 */
export const HOME_SPOTS = ['desk', 'board', 'bed', 'gym', 'kitchen', 'ray', 'sam', 'nova'];
/** What kind of thing an activity is (the venue screen groups by it; `meet`, `deal` and `recruit` can have a phone-call version). */
export const ACTIVITY_GROUPS = ['work', 'meet', 'deal', 'recruit', 'rest', 'life', 'company', 'civic', 'story'];
/** How the founder gets somewhere (`travel/arrive { venue, by }`). `walk` and `return` only lead home. */
export const TRAVEL_MODES = ['drive', 'auto', 'cab', 'rail', 'skip', 'walk', 'return'];
/** Phone apps, in the order they unlock (`selectors.appsUnlocked(state)`). */
export const APPS = ['boardroom', 'missions', 'product', 'money', 'citymap', 'inbox', 'settings', 'team', 'nova', 'life', 'growth', 'rivals', 'news', 'richlist', 'ops', 'corp', 'lab'];
/** Headline numbers a system can explain with `kit.note` (read back with `selectors.explain`). */
export const METRICS = ['customers', 'churn', 'pmf', 'valuation', 'morale', 'burn', 'boardConfidence', 'capability', 'alignment', 'hype', 'stress'];
/** The bot's policies (`bot.play(state, { policy })`). */
export const POLICIES = ['competent', 'passive', 'reckless', 'bootstrap'];
/** Quarterly guidance (`board/setGoal { goal, guidance }`). */
export const GUIDANCE = ['sandbag', 'realistic', 'stretch'];
/** Facility kinds of the operations system (`ops/open { kind, venue, mode }`). */
export const FACILITY_KINDS = ['office', 'factory', 'warehouse', 'depot', 'biolab', 'power', 'datacenter', 'popup'];
export const FACILITY_MODES = ['rent', 'buy'];
export const LAB_POLICIES = ['audits', 'transparency', 'stagedRelease'];
export const LAB_FINAL_CHOICES = ['finish', 'pause', 'open', 'walkaway'];
export const RESCUE_OPTIONS = ['ray', 'bridge', 'personal', 'layoffs', 'sell'];
export const SCRUTINY_RESPONSES = ['fix', 'fine', 'apologise', 'layLow'];
/** Culture settings and their options (`team/setCulture`); the first option of each is NOT the default: see team.js. */
export const CULTURE = {
  remote: ['remote', 'hybrid', 'office'],
  hours: ['chill', 'normal', 'crunch'],
  equity: ['stingy', 'standard', 'generous'],
  mission: ['money', 'product', 'world'],
  vesting: ['none', 'standard', 'cliff'],
};

/** Scrutiny meter levels: `min` is the lowest meter value (0..100) of the level. */
export const SCRUTINY_LEVELS = [
  { level: 0, id: 'clean', name: 'Clean', min: 0 },
  { level: 1, id: 'noticed', name: 'Noticed', min: 15 },
  { level: 2, id: 'review', name: 'Under review', min: 35 },
  { level: 3, id: 'investigated', name: 'Investigated', min: 55 },
  { level: 4, id: 'subpoenaed', name: 'Subpoenaed', min: 72 },
  { level: 5, id: 'crackdown', name: 'Crackdown', min: 88 },
];

/** Numbers behind the stage gates of B.5. */
export const GATES = {
  customers: 100, // stage 2: paying customers …
  freeUsers: 1000, // … or active free users (free and freemium pricing)
  pilots: 5, // … or signed pilots / pre-orders (enterprise and one-time pricing; hardware, bio, climate)
  raised: 2_000_000, // stage 3: total raised …
  mrr: 50_000, // … or monthly recurring revenue
  pmf: 70, // stage 4
  unicorn: 1_000_000_000, // stage 5: valuation …
  unicornArr: 100_000_000, // … or yearly recurring revenue
  titan: 10_000_000_000, // stage 6: valuation (or an IPO)
  ipoArr: 150_000_000, // the exchange lists companies with this much yearly revenue …
  ipoQuarters: 4, // … and this many quarters of history
};

/**
 * The seven company stages. `hq` is the venue where the lease for that stage is signed,
 * `capacity` the most people that HQ holds (null: no limit), `gate` what must be true before
 * the lease can be signed.
 */
export const STAGES = [
  { stage: 1, id: 'garage', name: 'Garage', hq: 'home', capacity: 3, gate: 'Start of the game', unlocks: ['Build an MVP', 'Sell to friends', 'Co-founder Sam'] },
  { stage: 2, id: 'preseed', name: 'Pre-seed', hq: 'hacker-house', capacity: 8, gate: '100 paying customers (or 1,000 free users, or 5 signed pilots)', unlocks: ['Angel investors', 'The accelerator', 'First hires'] },
  { stage: 3, id: 'seed', name: 'Seed', hq: 'standup-works', capacity: 20, gate: 'Raise $2M in total or reach $50K MRR', unlocks: ['Marketing channels', 'Pricing tools', 'Team batches', 'Rivals appear'] },
  { stage: 4, id: 'series', name: 'Series A–C', hq: 'somarket-office', capacity: 120, gate: 'Product-market fit of 70', unlocks: ['Sand Ridge Road VCs', 'Executives', 'A second product'] },
  { stage: 5, id: 'unicorn', name: 'Unicorn', hq: 'spire-building', capacity: 600, gate: '$1B valuation or $100M of yearly revenue', unlocks: ['Acquisitions', 'Lobbying', 'Expansion', 'The Unicorn Tower', 'The IPO'] },
  { stage: 6, id: 'titan', name: 'Titan', hq: 'crestview-campus', capacity: 5000, gate: 'IPO or $10B valuation', unlocks: ['Research labs', 'Megaprojects', 'Big Tech rivalry'] },
  { stage: 7, id: 'singularity', name: 'Singularity contender', hq: 'singularity-site', capacity: null, gate: 'A frontier AI lab, built', unlocks: ['The Race to Singularity'] },
];
export const MAX_STAGE = STAGES.length;

/** The first stage at which a part of the game opens. Read through `selectors.unlocked(state, key)`. */
export const UNLOCKS = {
  calls: 3, // phone versions of meet, deal and recruit activities (G.4)
  delegate: 4, // an executive can take quick and standard duels
  ops: 2, // facilities
  corp: 5, // acquisitions, regions, lobbying
  hires: 2,
  angels: 2,
  accelerator: 2,
  jobBoard: 2,
  channels: 3,
  pricing: 3,
  batchHiring: 3,
  rivals: 3,
  seedFunds: 2,
  vcs: 4,
  executives: 4,
  secondProduct: 4,
  growthFunds: 5,
  acquisitions: 5,
  lobbying: 5,
  ipo: 5,
  sovereign: 6,
  lab: 6,
  race: 7,
};

/** The five story acts and the stage each one starts at. */
export const ACTS = [
  { act: 1, title: 'The Garage', fromStage: 1 },
  { act: 2, title: 'Hustle', fromStage: 3 },
  { act: 3, title: 'Blitzscale', fromStage: 4 },
  { act: 4, title: 'Unicorn', fromStage: 5 },
  { act: 5, title: 'Race to Singularity', fromStage: 7 },
];

/** Hard caps on the lists kept in the state, enforced by the engine after every tick. */
export const CAPS = {
  news: 60,
  log: 200,
  history: 96,
  pending: 8,
  causes: 12,
  memory: 12,
  candidates: 10,
  offers: 8,
  located: 6,
  richList: 12,
  peers: 32,
  angels: 24,
  facilities: 16,
  quarters: 8,
  timeline: 40,
  netWorthSamples: 20,
};

/** Company creation: the stat spread the player hands out before the background bonus. */
export const CREATE = {
  statPoints: 15,
  statMin: 1,
  statMax: 6,
  nameMax: 28,
  taglineMax: 60,
  logoShapes: ['circle', 'square', 'hex', 'shield', 'diamond', 'blob'],
};

/** What the founder owns on day one (the concept: "$2,000, a used laptop and a big idea"). */
export const START = {
  companyCash: 2000,
  personalCash: 2000,
  salary: 0,
};

/** What the creation form uses when a field is left out (also what `debug/start` founds). */
export const DEFAULTS = {
  founder: { name: 'Alex Rivera', color: '#f2a65a' },
  industry: 'saas',
  background: 'dropout',
};

/** Cash a sandbox career starts with and is topped up to every week (E.4). */
export const SANDBOX_CASH = 1_000_000_000_000;

/** Capability at which the lab's final choice opens, and the finish line. */
export const LAB = { finalChoiceAt: 90, finish: 100, goldenAlignment: 70 };
