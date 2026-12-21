// The mission chain (starter set: the spine of the five acts with the
// concept's named missions; the story builder owns and deepens this file).
// Objectives are data: a `check` condition on the state, or a `count` of
// happenings since the mission started.

/**
 * @typedef {object} ObjectiveDef
 * @property {string} id
 * @property {string} text what the HUD shows
 * @property {import('../types.js').Condition} [check] done as soon as this holds
 * @property {{ type: string, n: number, where?: object }} [count] done after `n` happenings of this type
 *   (optionally only those whose fields equal `where`)
 * @property {string} [venue] where to go for it (the HUD can offer a route)
 */

/**
 * @typedef {object} MissionDef
 * @property {string} id
 * @property {number} act 1..5
 * @property {string} title
 * @property {string} brief one or two lines from the giver
 * @property {'ray'|'sam'|'nova'|'victoria'|'board'|'you'} giver
 * @property {string[]} [after] missions that must be done first
 * @property {import('../types.js').Condition} [when] must hold for the mission to start
 * @property {boolean} [manual] only started by code (`story.startMission`), never by itself
 * @property {ObjectiveDef[]} objectives all must be done
 * @property {number} [deadline] weeks allowed; running out fails the mission
 * @property {import('../types.js').Effect[]} [reward]
 * @property {import('../types.js').Effect[]} [fail]
 */

/** @type {MissionDef[]} */
export const MISSIONS = [
  // ------------------------------------------------------------ Act 1 ---
  { id: 'mvp', act: 1, title: 'Something That Works', giver: 'ray',
    brief: '"Stop describing it and build it. The workbench is yours."',
    objectives: [
      { id: 'start', text: 'Start building your MVP at the desk', check: { any: [{ path: 'company.product.queue.length', gte: 1 }, { has: 'product' }] }, venue: 'home' },
      { id: 'built', text: 'Finish the MVP (hack on it to go faster)', check: { has: 'product' }, venue: 'home' },
    ],
    reward: [{ xp: { tech: 10 } }, { nova: 'built' }, { toast: 'While you were at it, you wired up a little assistant. You call her Nova.' }] },
  { id: 'first-users', act: 1, title: 'Friends and Family', giver: 'ray', after: ['mvp'],
    brief: '"A product nobody uses is a hobby. Go and bother ten people."',
    objectives: [{ id: 'ten', text: 'Get 10 paying customers (sell to friends)', check: { customers: { gte: 10 } } }],
    reward: [{ xp: { hustle: 10 } }, { relationship: { ray: 4 } }] },
  { id: 'sam', act: 1, title: 'The Sam Question', giver: 'you', after: ['mvp'],
    brief: 'Sam has a badge, a salary and free lunch at Omnicorp. You have a garage. Make the case.',
    objectives: [
      { id: 'hang', text: 'Hang out with Sam (twice)', count: { type: 'founder.did', n: 2, where: { what: 'hangout' } }, venue: 'home' },
      { id: 'proof', text: 'Show him 25 customers', check: { customers: { gte: 25 } } },
    ],
    reward: [{ join: 'sam' }, { relationship: { sam: 15 } }, { toast: 'Sam quit his job. "No pressure," he says, carrying a monitor into the garage.' }] },
  { id: 'launch', act: 1, title: 'Hello, World', giver: 'nova', after: ['first-users'],
    brief: '"We are ready-ish. Shall we tell people?"',
    objectives: [{ id: 'launch', text: 'Launch the product', check: { has: 'launched' } }],
    reward: [{ xp: { vision: 8 } }] },
  { id: 'ramen', act: 1, title: 'Ramen Profitable', giver: 'sam', after: ['launch'],
    brief: '"If we make a thousand a month we can at least afford noodles. Rent is due soon."',
    deadline: 30,
    objectives: [{ id: 'mrr', text: 'Reach $1,000 in monthly revenue', check: { mrr: { gte: 1000 } } }],
    reward: [{ personalCash: 500 }, { morale: 5 }, { xp: { hustle: 12 } }],
    fail: [{ stress: 8 }, { toast: 'Rent came due before the revenue did. Ray waves it off. This time.' }] },
  { id: 'move-out', act: 1, title: 'Out of the Garage', giver: 'ray', after: ['first-users'],
    brief: '"A hundred customers and I get my workbench back. There is a hacker house in Mission Row."',
    objectives: [
      { id: 'hundred', text: 'Reach 100 paying customers', check: { customers: { gte: 100 } } },
      { id: 'lease', text: 'Sign the lease at the Hacker House', check: { stage: { gte: 2 } }, venue: 'hacker-house' },
    ],
    reward: [{ xp: { grit: 10 } }, { relationship: { ray: 5 } }] },
  // ------------------------------------------------------------ Act 2 ---
  { id: 'first-hire', act: 2, title: 'Employee Number One', giver: 'sam', after: ['move-out'],
    brief: '"We cannot both do support forever. Find someone good."',
    objectives: [{ id: 'hire', text: 'Hire your first person', count: { type: 'team.hired', n: 1 } }],
    reward: [{ xp: { charisma: 8 } }] },
  { id: 'first-cheque', act: 2, title: 'Other People\u2019s Money', giver: 'nova', after: ['move-out'],
    brief: '"Angels meet at the Angel Loft. The accelerator is at Liftoff Yard. I would bring numbers."',
    objectives: [
      { id: 'coffee', text: 'Have coffee with an investor', count: { type: 'investor.met', n: 1 }, venue: 'angel-loft' },
      { id: 'raise', text: 'Close your first investment', check: { path: 'company.raisedTotal', gt: 0 } },
    ],
    reward: [{ xp: { charisma: 10 } }] },
  { id: 'seed', act: 2, title: 'Seed Stage', giver: 'victoria', after: ['first-cheque'],
    brief: '"Raise two million or show me fifty thousand a month. Then we can talk properly."',
    objectives: [
      { id: 'gate', text: 'Raise $2M in total or reach $50K MRR', check: { any: [{ path: 'company.raisedTotal', gte: 2000000 }, { mrr: { gte: 50000 } }] } },
      { id: 'lease', text: 'Take desks at Standup Works', check: { stage: { gte: 3 } }, venue: 'standup-works' },
    ],
    reward: [{ xp: { vision: 12 } }, { investor: { id: 'hale', by: 10 } }] },
  { id: 'demo-day', act: 2, title: 'The Demo Day Heist', giver: 'sam', after: ['seed'],
    brief: '"Chase is going to demo a copy of our product at the Dome. We rebuild ours tonight and go on first."',
    deadline: 36,
    objectives: [{ id: 'keynote', text: 'Win the crowd: launch with a keynote at the Demo Dome', count: { type: 'product.launched', n: 1, where: { venue: 'keynote' } }, venue: 'demo-dome' }],
    reward: [{ hype: 15 }, { rep: { industry: 5 } }, { relation: { rival: 'chase', by: -10 } }],
    fail: [{ hype: -10 }, { toast: 'Chase demoed first. The crowd thinks you copied him.' }] },
  { id: 'first-rival', act: 2, title: 'Welcome to the Arena', giver: 'nova', after: ['seed'],
    brief: '"Somebody noticed us. I think that is a compliment."',
    objectives: [{ id: 'survive', text: 'Come through your first conflict with a rival', count: { type: 'conflict.ended', n: 1 } }],
    reward: [{ xp: { grit: 12 } }] },
  // ------------------------------------------------------------ Act 3 ---
  { id: 'pmf', act: 3, title: 'They Would Miss Us', giver: 'sam', after: ['seed'],
    brief: '"When people get angry that we are down for five minutes, we have it."',
    objectives: [
      { id: 'fit', text: 'Reach product-market fit of 70', check: { pmf: { gte: 70 } } },
      { id: 'lease', text: 'Move into One SoMarket Plaza', check: { stage: { gte: 4 } }, venue: 'somarket-office' },
    ],
    reward: [{ xp: { vision: 15 } }, { morale: 6 }] },
  { id: 'poach-season', act: 3, title: 'Poach Season', giver: 'sam', after: ['pmf'],
    brief: '"Omnicorp recruiters are in our lobby. Literally. In the lobby."',
    deadline: 40,
    objectives: [{ id: 'hold', text: 'Keep morale at 65 or more with a team of 30', check: { all: [{ morale: { gte: 65 } }, { teamSize: { gte: 30 } }] } }],
    reward: [{ rep: { employer: 6 } }, { xp: { charisma: 10 } }],
    fail: [{ morale: -8 }] },
  { id: 'seven-weeks', act: 3, title: 'Seven Weeks of Runway', giver: 'nova', manual: true,
    brief: '"I have run the numbers four times. We have seven weeks. I am sorry."',
    deadline: 7,
    objectives: [{ id: 'runway', text: 'Get back to 20 weeks of runway (raise, sell or cut)', check: { runway: { gte: 20 } } }],
    reward: [{ xp: { grit: 20 } }, { warmth: 5 }],
    fail: [{ stress: 15 }] },
  { id: 'unicorn', act: 3, title: 'Horn Required', giver: 'victoria', after: ['pmf'],
    brief: '"A billion. Then they stop asking who you are and start asking what you want."',
    objectives: [
      { id: 'billion', text: 'Reach a $1B valuation', check: { valuation: { gte: 1000000000 } } },
      { id: 'lease', text: 'Take Pinnacle House in the Spire District', check: { stage: { gte: 5 } }, venue: 'spire-building' },
    ],
    reward: [{ xp: { vision: 20 } }, { rep: { industry: 8 } }] },
  // ------------------------------------------------------------ Act 4 ---
  { id: 'boardroom-coup', act: 4, title: 'Boardroom Coup', giver: 'board', manual: true,
    brief: 'Victoria has called a vote to replace you as CEO. Win the board back before it happens.',
    deadline: 12,
    objectives: [{ id: 'vote', text: 'Win the board vote', count: { type: 'board.voteWon', n: 1 } }],
    reward: [{ confidence: 25 }, { xp: { grit: 20 } }],
    fail: [{ ending: 'ousted' }] },
  { id: 'the-bell', act: 4, title: 'The Bell', giver: 'victoria', after: ['unicorn'],
    brief: '"Public or independent. Either way, decide before the market decides for you."',
    objectives: [{ id: 'titan', text: 'Ring the Bell (IPO) or reach a $10B valuation', check: { any: [{ has: 'public' }, { valuation: { gte: 10000000000 } }] }, venue: 'exchange' }],
    reward: [{ xp: { charisma: 15 } }] },
  { id: 'titan', act: 4, title: 'Among Giants', giver: 'nova', after: ['the-bell'],
    brief: '"Crestview has a campus with our name on the option. Omnicorp will be our neighbour."',
    objectives: [{ id: 'lease', text: 'Open the Crestline Campus', check: { stage: { gte: 6 } }, venue: 'crestview-campus' }],
    reward: [{ xp: { vision: 15 } }] },
  // ------------------------------------------------------------ Act 5 ---
  { id: 'build-lab', act: 5, title: 'Break Ground', giver: 'nova', after: ['titan'],
    brief: '"There is a fenced-off site on the bay. I think it has been waiting for us."',
    objectives: [
      { id: 'build', text: 'Build the frontier lab at the Singularity Labs Site', check: { has: 'lab' }, venue: 'singularity-site' },
      { id: 'open', text: 'Open the lab', check: { stage: { gte: 7 } }, venue: 'singularity-site' },
    ],
    reward: [{ xp: { tech: 20 } }] },
  { id: 'compute-wars', act: 5, title: 'Compute Wars', giver: 'sam', after: ['build-lab'],
    brief: '"Someone is buying every GPU in the bay. We need chips, power and a data centre, now."',
    deadline: 60,
    objectives: [{ id: 'compute', text: 'Secure 40 units of compute at The Cold Aisle', check: { path: 'company.lab.compute', gte: 40 }, venue: 'datacenter' }],
    reward: [{ xp: { hustle: 15 } }],
    fail: [{ stress: 10 }] },
  { id: 'final-choice', act: 5, title: 'The Last Mile', giver: 'nova', after: ['build-lab'],
    brief: '"When we reach ninety, there is a decision only you can make. I will be here."',
    objectives: [{ id: 'ninety', text: 'Bring the lab to Capability 90', check: { path: 'company.lab.capability', gte: 90 } }],
    reward: [{ warmth: 5 }] },
];

const BY_ID = new Map(MISSIONS.map((m) => [m.id, m]));

/** The definition of a mission (undefined for an unknown id). */
export function missionDef(id) {
  return BY_ID.get(id);
}

/**
 * The story's moral choices that are not random events (raised by the story system).
 * Each option's effects use the language of effects.js.
 */
export const MORAL_CHOICES = [
  { id: 'layoffs', title: 'The spreadsheet says twelve people',
    body: 'Cutting a fifth of the team buys five months. Everyone on the list has a name, and you know all of them.',
    when: { all: [{ stage: { gte: 3 } }, { teamSize: { gte: 10 } }, { runway: { lte: 10 } }] },
    options: [
      { id: 'cut', label: 'Make the cuts', hint: 'Lower burn. Morale and reputation take the hit.', tone: 'bad', effects: [{ layoff: 0.2 }, { warmth: -4 }] },
      { id: 'keep', label: 'Find another way', hint: 'Keep the team. Find the money.', tone: 'good', effects: [{ morale: 6 }, { stress: 8 }, { warmth: 4 }] },
    ] },
  { id: 'unsafeRelease', title: 'Ship it before it is ready?',
    body: 'The new model is extraordinary. The safety team wants six more weeks. A rival ships on Friday.',
    when: { all: [{ has: 'lab' }, { path: 'company.lab.capability', gte: 50 }] },
    options: [
      { id: 'ship', label: 'Release it now', hint: 'Capability jumps. Alignment and trust do not.', tone: 'bad', effects: [{ lab: { capability: 5, alignment: -8 } }, { scrutiny: 15, cause: 'unsafeRelease' }, { warmth: -10 }] },
      { id: 'wait', label: 'Give the safety team their weeks', hint: 'Slower. Safer.', tone: 'good', effects: [{ lab: { alignment: 6 } }, { rep: { public: 3 } }, { warmth: 8 }] },
    ] },
];
