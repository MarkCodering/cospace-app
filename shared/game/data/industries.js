// The seven industries (concept doc, "Industries"). Ids and segment ids are
// final; the numbers are a first pass and belong to the product/market builder.

/**
 * @typedef {object} Segment
 * @property {string} id final id, unique inside the industry
 * @property {string} name
 * @property {string} blurb
 * @property {number} share fraction of the industry's customers in this segment (the three sum to 1)
 * @property {number} priceTolerance 0.5 (bargain hunters) .. 2 (pay anything): scales the price that still "fits"
 * @property {Object<string, number>} desires hidden weights 0..1 per feature id: what this segment wants
 */

/**
 * @typedef {object} Industry
 * @property {import('../types.js').IndustryId} id
 * @property {string} name
 * @property {string} playStyle one line from the concept doc
 * @property {string[]} examples example products
 * @property {number} tam customers in the whole reachable world (scaled down by stage, see market TUNING)
 * @property {Object<string, number>} arpu monthly revenue per paying customer, by pricing model id
 * @property {string} pricing the pricing model a new company starts with
 * @property {number} virality 0..1: how much customers bring other customers
 * @property {number} salesCycle 0..1: how much growth needs sales people and deals instead of buzz
 * @property {number} capex 0..1: how much physical operations (factories, labs, fleets) the business needs
 * @property {number} regulation scrutiny multiplier (1 = normal, 2 = heavily regulated)
 * @property {number} rdWeeks build-time multiplier (1 = normal, 2 = everything takes twice as long)
 * @property {number} margin gross margin, fraction 0..1
 * @property {Segment[]} segments exactly three
 * @property {{ prefixes: string[], suffixes: string[], problems: string[], solutions: string[] }} nameParts for the idea generator
 * @property {string} color accent colour
 * @property {{ input: 'data'|'developers'|'capital'|'robots'|'science'|'power'|'compute', label: string, bonus: number }} aiLink
 *   what this business feeds the frontier lab in the endgame (`bonus`: capability points per week at full scale)
 */

/** @type {Industry[]} */
export const INDUSTRIES = [
  {
    id: 'consumer',
    name: 'Consumer apps',
    playStyle: 'Fast, viral, hit-driven',
    examples: ['social app', 'dating app', 'food delivery'],
    tam: 40_000_000,
    arpu: { free: 0.4, freemium: 3, subscription: 9, usage: 6, enterprise: 14, onetime: 5 },
    pricing: 'freemium',
    virality: 0.9,
    salesCycle: 0.1,
    capex: 0.05,
    regulation: 1,
    rdWeeks: 0.8,
    margin: 0.8,
    segments: [
      { id: 'students', name: 'Students', blurb: 'Broke, loud and first to everything.', share: 0.35, priceTolerance: 0.6, desires: { sharing: 1, mobile: 0.9, onboarding: 0.6, assistant: 0.4 } },
      { id: 'parents', name: 'Busy parents', blurb: 'No time, real budgets, zero patience for bugs.', share: 0.4, priceTolerance: 1.1, desires: { onboarding: 1, payments: 0.8, mobile: 0.7, security: 0.5 } },
      { id: 'creators', name: 'Creators', blurb: 'They bring an audience and want the numbers to prove it.', share: 0.25, priceTolerance: 1.3, desires: { analytics: 1, sharing: 0.8, integrations: 0.6, automation: 0.5 } },
    ],
    nameParts: {
      prefixes: ['Snack', 'Vibe', 'Pup', 'Nap', 'Bestie', 'Brunch', 'Loop', 'Zest'],
      suffixes: ['ly', 'r', 'ify', 'Pal', 'Club', 'Hub', 'gram', 'Dash'],
      problems: ['nobody knows what to have for dinner', 'dog walkers\u2019 dogs have no one to walk them', 'group chats never agree on a plan', 'houseplants die of loneliness'],
      solutions: ['an app with a feed', 'on-demand delivery', 'a subscription box', 'a swipe-based marketplace'],
    },
    color: '#ff7a59',
    aiLink: { input: 'data', label: 'Behaviour data for training', bonus: 0.12 },
  },
  {
    id: 'saas',
    name: 'SaaS & dev tools',
    playStyle: 'Steady, sales-led',
    examples: ['CRM', 'code editor', 'analytics'],
    tam: 1_500_000,
    arpu: { free: 4, freemium: 60, subscription: 280, usage: 220, enterprise: 900, onetime: 120 },
    pricing: 'subscription',
    virality: 0.35,
    salesCycle: 0.6,
    capex: 0.05,
    regulation: 0.9,
    rdWeeks: 1,
    margin: 0.82,
    segments: [
      { id: 'startups', name: 'Startups', blurb: 'They sign up at 2 am and churn when the runway does.', share: 0.4, priceTolerance: 0.7, desires: { onboarding: 1, integrations: 0.8, automation: 0.6, assistant: 0.5 } },
      { id: 'midmarket', name: 'Mid-market teams', blurb: 'Fifty seats, one champion, a procurement form.', share: 0.35, priceTolerance: 1.1, desires: { analytics: 1, integrations: 0.9, payments: 0.5, mobile: 0.4 } },
      { id: 'enterprise', name: 'Enterprises', blurb: 'Eighteen-month sales cycles and a security questionnaire the size of a novel.', share: 0.25, priceTolerance: 1.8, desires: { security: 1, analytics: 0.7, integrations: 0.7, automation: 0.6 } },
    ],
    nameParts: {
      prefixes: ['Sync', 'Stack', 'Flow', 'Dash', 'Pipe', 'Grid', 'Merge', 'Ticket'],
      suffixes: ['ly', 'Base', 'Desk', 'Ops', 'HQ', '.io', 'Cloud', 'Loop'],
      problems: ['meetings about meetings have no agenda', 'nobody reads the dashboard', 'the spreadsheet is the database', 'standups run forty minutes'],
      solutions: ['a dashboard for dashboards', 'an AI that files the tickets', 'a plugin for the plugin', 'one more collaboration tool'],
    },
    color: '#5b8def',
    aiLink: { input: 'developers', label: 'Developer adoption for AI agents', bonus: 0.12 },
  },
  {
    id: 'fintech',
    name: 'Fintech',
    playStyle: 'Regulated, high trust',
    examples: ['neobank', 'payments', 'trading app'],
    tam: 15_000_000,
    arpu: { free: 1, freemium: 6, subscription: 18, usage: 26, enterprise: 60, onetime: 10 },
    pricing: 'usage',
    virality: 0.45,
    salesCycle: 0.4,
    capex: 0.1,
    regulation: 2,
    rdWeeks: 1.2,
    margin: 0.6,
    segments: [
      { id: 'freelancers', name: 'Freelancers', blurb: 'Seven income streams, one shoebox of receipts.', share: 0.4, priceTolerance: 0.8, desires: { payments: 1, mobile: 0.8, automation: 0.7, onboarding: 0.5 } },
      { id: 'smallbiz', name: 'Small businesses', blurb: 'They want to get paid on time and never talk to a bank again.', share: 0.4, priceTolerance: 1.2, desires: { payments: 1, integrations: 0.8, analytics: 0.7, security: 0.6 } },
      { id: 'traders', name: 'Day traders', blurb: 'Fast fingers, strong opinions, a second monitor.', share: 0.2, priceTolerance: 1.5, desires: { analytics: 1, mobile: 0.9, assistant: 0.6, sharing: 0.4 } },
    ],
    nameParts: {
      prefixes: ['Penny', 'Mint', 'Ledger', 'Coin', 'Vault', 'Tab', 'Yield', 'Split'],
      suffixes: ['ly', 'Pay', 'Bank', 'Wise', 'Stack', 'Up', 'Jar', 'Flow'],
      problems: ['splitting the bill ends friendships', 'invoices get paid "next week" forever', 'nobody understands their own fees', 'piggy banks have no API'],
      solutions: ['a card with a personality', 'instant payouts', 'round-ups into something sensible', 'a budgeting app that nags'],
    },
    color: '#39b98a',
    aiLink: { input: 'capital', label: 'Capital to fund compute', bonus: 0.1 },
  },
  {
    id: 'hardware',
    name: 'Hardware & robotics',
    playStyle: 'Slow, capital-heavy',
    examples: ['drones', 'home robots', 'wearables'],
    tam: 8_000_000,
    arpu: { free: 0, freemium: 8, subscription: 35, usage: 30, enterprise: 180, onetime: 45 },
    pricing: 'onetime',
    virality: 0.4,
    salesCycle: 0.5,
    capex: 0.9,
    regulation: 1.2,
    rdWeeks: 1.6,
    margin: 0.38,
    segments: [
      { id: 'hobbyists', name: 'Hobbyists', blurb: 'They will forgive anything except a closed ecosystem.', share: 0.3, priceTolerance: 0.9, desires: { integrations: 1, sharing: 0.7, analytics: 0.6, onboarding: 0.4 } },
      { id: 'households', name: 'Households', blurb: 'It has to work out of the box and survive the dog.', share: 0.45, priceTolerance: 1.1, desires: { onboarding: 1, mobile: 0.8, security: 0.6, assistant: 0.6 } },
      { id: 'industrial', name: 'Industrial buyers', blurb: 'Pilot programmes, safety audits and purchase orders with nine signatures.', share: 0.25, priceTolerance: 1.9, desires: { automation: 1, security: 0.8, analytics: 0.7, integrations: 0.5 } },
    ],
    nameParts: {
      prefixes: ['Robo', 'Volt', 'Gizmo', 'Servo', 'Drone', 'Bolt', 'Whirr', 'Atom'],
      suffixes: ['Bot', 'Works', 'Mate', 'Labs', 'One', 'X', 'Buddy', 'Kit'],
      problems: ['folding laundry is still manual', 'the toaster is not on the internet', 'drones cannot bring soup', 'socks vanish between washer and drawer'],
      solutions: ['a robot with a friendly face', 'a wearable that buzzes', 'a drone fleet', 'a smart version of a dumb object'],
    },
    color: '#f2b441',
    aiLink: { input: 'robots', label: 'Embodied AI and robot fleets', bonus: 0.12 },
  },
  {
    id: 'bio',
    name: 'Biotech & health',
    playStyle: 'Long R&D, big payoffs',
    examples: ['diagnostics', 'longevity clinic'],
    tam: 600_000,
    arpu: { free: 0, freemium: 40, subscription: 420, usage: 380, enterprise: 2400, onetime: 300 },
    pricing: 'subscription',
    virality: 0.25,
    salesCycle: 0.7,
    capex: 0.7,
    regulation: 2.2,
    rdWeeks: 2,
    margin: 0.65,
    segments: [
      { id: 'patients', name: 'Patients', blurb: 'They have read everything online and trust none of it.', share: 0.4, priceTolerance: 0.9, desires: { onboarding: 1, mobile: 0.7, assistant: 0.7, security: 0.7 } },
      { id: 'clinics', name: 'Clinics', blurb: 'Overbooked, underfunded, allergic to new logins.', share: 0.4, priceTolerance: 1.2, desires: { integrations: 1, automation: 0.8, security: 0.8, analytics: 0.5 } },
      { id: 'pharma', name: 'Pharma partners', blurb: 'Deep pockets, deeper diligence.', share: 0.2, priceTolerance: 2, desires: { analytics: 1, security: 0.9, automation: 0.6, integrations: 0.6 } },
    ],
    nameParts: {
      prefixes: ['Gene', 'Vita', 'Cell', 'Helix', 'Nutri', 'Zen', 'Pulse', 'Bio'],
      suffixes: ['Dx', 'Life', 'Well', 'Labs', 'Sense', 'Gen', 'Cure', 'Scan'],
      problems: ['nobody knows why they are tired', 'lab results arrive by fax', 'vitamins are a guessing game', 'ageing is still happening'],
      solutions: ['an at-home test kit', 'a longevity subscription', 'an AI that reads the scan', 'a patch that monitors everything'],
    },
    color: '#c47be0',
    aiLink: { input: 'science', label: 'Scientific discovery agents', bonus: 0.12 },
  },
  {
    id: 'climate',
    name: 'Climate & energy',
    playStyle: 'Infrastructure-heavy',
    examples: ['solar', 'batteries', 'fusion startup'],
    tam: 1_200_000,
    arpu: { free: 0, freemium: 20, subscription: 240, usage: 300, enterprise: 1500, onetime: 200 },
    pricing: 'usage',
    virality: 0.3,
    salesCycle: 0.7,
    capex: 1,
    regulation: 1.4,
    rdWeeks: 1.7,
    margin: 0.42,
    segments: [
      { id: 'homeowners', name: 'Homeowners', blurb: 'They want lower bills and something to show the neighbours.', share: 0.45, priceTolerance: 1, desires: { onboarding: 1, payments: 0.8, mobile: 0.7, sharing: 0.5 } },
      { id: 'utilities', name: 'Utilities', blurb: 'Regulated monopolies that move at the speed of a rate case.', share: 0.3, priceTolerance: 1.8, desires: { integrations: 1, analytics: 0.9, security: 0.7, automation: 0.6 } },
      { id: 'cities', name: 'City governments', blurb: 'Big ambitions, public tenders, ribbon cuttings.', share: 0.25, priceTolerance: 1.6, desires: { analytics: 1, automation: 0.7, security: 0.6, payments: 0.5 } },
    ],
    nameParts: {
      prefixes: ['Sun', 'Volt', 'Carbon', 'Leaf', 'Tide', 'Watt', 'Breeze', 'Terra'],
      suffixes: ['Grid', 'Cell', 'Works', 'Loop', 'Zero', 'Farm', 'Store', 'Rise'],
      problems: ['the sun sets every single day', 'batteries are bored at noon', 'rooftops are just sitting there', 'the grid has feelings about August'],
      solutions: ['solar as a subscription', 'a battery the size of a fridge', 'a marketplace for spare electrons', 'a reactor in a shipping container'],
    },
    color: '#4fc0c0',
    aiLink: { input: 'power', label: 'Power for data centres', bonus: 0.12 },
  },
  {
    id: 'ai',
    name: 'AI & compute',
    playStyle: 'Expensive, winner-take-all',
    examples: ['model lab', 'chips', 'cloud GPUs'],
    tam: 3_000_000,
    arpu: { free: 2, freemium: 30, subscription: 160, usage: 210, enterprise: 1100, onetime: 90 },
    pricing: 'usage',
    virality: 0.6,
    salesCycle: 0.4,
    capex: 0.6,
    regulation: 1.5,
    rdWeeks: 1.3,
    margin: 0.5,
    segments: [
      { id: 'developers', name: 'Developers', blurb: 'They read the docs, find the limits and post the benchmark.', share: 0.4, priceTolerance: 0.8, desires: { integrations: 1, analytics: 0.7, onboarding: 0.7, automation: 0.6 } },
      { id: 'businesses', name: 'Businesses', blurb: 'They were told to "have an AI strategy" by Thursday.', share: 0.4, priceTolerance: 1.4, desires: { assistant: 1, security: 0.8, integrations: 0.7, analytics: 0.5 } },
      { id: 'governments', name: 'Governments', blurb: 'Slow, careful, and holding the biggest contracts in the bay.', share: 0.2, priceTolerance: 2, desires: { security: 1, automation: 0.7, analytics: 0.7, assistant: 0.5 } },
    ],
    nameParts: {
      prefixes: ['Neuro', 'Tensor', 'Quanta', 'Synth', 'Logi', 'Cortex', 'Vector', 'Prompt'],
      suffixes: ['Mind', '.ai', 'Sage', 'Core', 'Forge', 'Scale', 'Brain', 'Labs'],
      problems: ['autocomplete does not finish your sentences aggressively enough', 'GPUs sit idle between hype cycles', 'chatbots are too polite to close a sale', 'nobody can find the right prompt'],
      solutions: ['a model that explains itself', 'GPUs by the minute', 'an agent that attends the meeting for you', 'a chip shaped like a croissant'],
    },
    color: '#8f7bf0',
    aiLink: { input: 'compute', label: 'The Singularity race itself', bonus: 0.16 },
  },
];

const BY_ID = Object.fromEntries(INDUSTRIES.map((i) => [i.id, i]));

/** The industry with this id (undefined for an unknown id). */
export function industry(id) {
  return BY_ID[id];
}

/** A segment of an industry by id; the first segment when the id is unknown. */
export function segment(industryId, segmentId) {
  const ind = BY_ID[industryId];
  return ind?.segments.find((s) => s.id === segmentId) ?? ind?.segments[0];
}
