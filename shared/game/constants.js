// Calendar, stage gates, caps and every fixed id of the simulation. Numbers that
// tune one system live in that system's TUNING export, not here.

/** Version of the save format. Bump it and add a migration in state.js when the state shape changes. */
export const SAVE_VERSION = 1;

// ------------------------------------------------------------ calendar ---

/** Real seconds one game week lasts at 1× speed. */
export const WEEK_SECONDS = 24;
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
export const DUEL_KINDS = ['pitch', 'negotiate', 'recruit', 'court', 'board', 'demo'];
export const GRADES = ['fail', 'pass', 'strong', 'legendary'];
export const TRADEOFFS = ['speed', 'balanced', 'quality'];
export const BUILD_KINDS = ['mvp', 'feature', 'polish', 'bugfix', 'product2'];
export const LAUNCH_VENUES = ['chirper', 'hackathon', 'keynote'];
export const NEWS_SOURCES = ['techcrunchy', 'chirper', 'nova', 'system'];
export const TONES = ['good', 'bad', 'warn', 'info', 'neutral'];
export const MODAL_TYPES = ['event', 'story', 'stage', 'board', 'offer', 'ending', 'burnout', 'insolvency', 'result'];
export const OUTBOX_KINDS = ['toast', 'news', 'modal', 'modalClosed', 'duel', 'sound', 'celebrate', 'world', 'mission', 'save', 'p2p'];
export const VENUE_TYPES = [
  'home', 'hq', 'cafe', 'cowork', 'vc', 'angel', 'accelerator', 'bank', 'exchange', 'law', 'corporate',
  'university', 'lab', 'factory', 'datacenter', 'port', 'media', 'arena', 'court', 'cityhall', 'rival',
  'megacorp', 'landmark', 'shop', 'leisure', 'site',
];
/** Where a home activity happens inside the house (E.2). */
export const HOME_SPOTS = ['desk', 'board', 'bed', 'gym', 'kitchen', 'car', 'door', 'ray', 'sam', 'nova'];
export const LAB_POLICIES = ['audits', 'transparency', 'stagedRelease'];
export const LAB_FINAL_CHOICES = ['finish', 'pause', 'open', 'walkaway'];
export const RESCUE_OPTIONS = ['ray', 'bridge', 'personal', 'layoffs', 'sell'];
export const SCRUTINY_RESPONSES = ['fix', 'fine', 'apologise', 'layLow'];
export const CULTURE = {
  remote: ['remote', 'hybrid', 'office'],
  hours: ['chill', 'normal', 'crunch'],
  equity: ['stingy', 'standard', 'generous'],
  mission: ['money', 'product', 'world'],
};
export const P2P_KINDS = ['invest-offer', 'invest-accept', 'invest-decline'];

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
  customers: 100, // stage 2: paying customers
  raised: 2_000_000, // stage 3: total raised …
  mrr: 50_000, // … or monthly recurring revenue
  pmf: 70, // stage 4
  unicorn: 1_000_000_000, // stage 5: valuation
  titan: 10_000_000_000, // stage 6: valuation (or an IPO)
};

/**
 * The seven company stages. `hq` is the venue where the lease for that stage is signed,
 * `capacity` the most people that HQ holds (null: no limit), `gate` what must be true before
 * the lease can be signed.
 */
export const STAGES = [
  { stage: 1, id: 'garage', name: 'Garage', hq: 'home', capacity: 3, gate: 'Start of the game', unlocks: ['Build an MVP', 'Sell to friends', 'Co-founder Sam'] },
  { stage: 2, id: 'preseed', name: 'Pre-seed', hq: 'hacker-house', capacity: 8, gate: '100 paying customers', unlocks: ['Angel investors', 'The accelerator', 'First hires'] },
  { stage: 3, id: 'seed', name: 'Seed', hq: 'the-hive', capacity: 20, gate: 'Raise $2M in total or reach $50K MRR', unlocks: ['Marketing channels', 'Pricing tools', 'Team batches', 'Rivals appear'] },
  { stage: 4, id: 'series', name: 'Series A–C', hq: 'somarket-office', capacity: 120, gate: 'Product-market fit of 70', unlocks: ['Sand Ridge Road VCs', 'Executives', 'A second product'] },
  { stage: 5, id: 'unicorn', name: 'Unicorn', hq: 'spire-building', capacity: 600, gate: '$1B valuation', unlocks: ['Acquisitions', 'Lobbying', 'Expansion', 'The Unicorn Tower', 'The IPO'] },
  { stage: 6, id: 'titan', name: 'Titan', hq: 'crestview-campus', capacity: 5000, gate: 'IPO or $10B valuation', unlocks: ['Research labs', 'Megaprojects', 'Big Tech rivalry'] },
  { stage: 7, id: 'singularity', name: 'Singularity contender', hq: 'singularity-site', capacity: null, gate: 'A frontier AI lab, built', unlocks: ['The Race to Singularity'] },
];
export const MAX_STAGE = STAGES.length;

/** The first stage at which a part of the game opens. Read through `selectors.unlocked(state, key)`. */
export const UNLOCKS = {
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
  personalCash: 500,
  salary: 0,
};

/** Cash a sandbox career starts with and is topped up to every week (E.4). */
export const SANDBOX_CASH = 1_000_000_000_000;

/** Capability at which the lab's final choice opens, and the finish line. */
export const LAB = { finalChoiceAt: 90, finish: 100, goldenAlignment: 70 };
