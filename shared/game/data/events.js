// The random event deck (starter set of the kinds the concept names; the
// events builder replaces it with the full deck of 50+). Events are data:
// conditions and effects use the small language of effects.js.

import { BRANDS } from './brands.js';

/**
 * @typedef {object} EventChoice
 * @property {string} id
 * @property {string} label
 * @property {string} [hint] what it costs or risks, shown under the label
 * @property {import('../types.js').Tone} [tone]
 * @property {import('../types.js').Condition} [requires] the choice is disabled while this is false
 * @property {import('../types.js').Effect[]} effects
 * @property {string} [result] a line shown after choosing
 */

/**
 * @typedef {object} EventDef
 * @property {string} id
 * @property {string} title
 * @property {string} body
 * @property {string} [art] key for the illustration (a venue type or a theme)
 * @property {number} weight relative chance of being drawn
 * @property {number} cooldown weeks before it can come back
 * @property {boolean} [once] at most once per career
 * @property {import('../types.js').Condition} [when] must hold for the event to be drawn
 * @property {{ venue?: string, venueType?: string, weeks: number, label: string }} [located] the event waits at a venue:
 *   a marker appears for `weeks` weeks and the player must drive there to play it
 * @property {EventChoice[]} choices two or three
 */

/** @type {EventDef[]} */
export const EVENTS = [
  {
    id: 'elevator-pitch',
    title: 'Pitch me in the elevator',
    body: 'A stranger wedges a foot in the lift door. "Thirty seconds. It is a subscription service for people who forget their subscriptions. I need five grand."',
    art: 'elevator',
    weight: 3,
    cooldown: 30,
    when: { stage: { gte: 2 } },
    choices: [
      { id: 'invest', label: 'Write the cheque', hint: '$5,000 of your own money. Could be worth a lot, or a story.', tone: 'good', requires: { personalCash: { gte: 5000 } },
        effects: [{ angel: { name: 'SubSub', amount: 5000 } }, { xp: { vision: 6 } }], result: 'You are now an angel investor. Your mother will ask what that means.' },
      { id: 'advice', label: 'Give advice instead', hint: 'Free, and occasionally remembered.', effects: [{ rep: { public: 1 } }, { xp: { charisma: 4 } }], result: 'They write it on their hand. It smudges.' },
      { id: 'pass', label: 'Take the stairs', effects: [{ energy: -2 }], result: 'Cardio counts as self-care.' },
    ],
  },
  {
    id: 'customer-wild',
    title: 'Customer in the wild',
    body: 'On the tram, someone is using your product. Really using it. They sigh at one screen in particular.',
    art: 'street',
    weight: 4,
    cooldown: 16,
    when: { has: 'launched' },
    choices: [
      { id: 'ask', label: 'Ask what they think', hint: 'Costs a little energy and some pride.', tone: 'good', effects: [{ energy: -6 }, { insight: 1 }, { xp: { hustle: 5 } }], result: 'Fifteen minutes of unfiltered truth. You take notes on your arm.' },
      { id: 'watch', label: 'Just watch', effects: [{ quality: 1 }], result: 'You notice two things to fix before your stop.' },
    ],
  },
  {
    id: 'breaking-news',
    title: 'Breaking: everyone is talking about it',
    body: `A trend is sweeping ${BRANDS.social.name} and it is weirdly close to what you do. The window is about a week.`,
    art: 'media',
    weight: 3,
    cooldown: 26,
    when: { has: 'launched' },
    choices: [
      { id: 'ride', label: 'Ride the wave', hint: 'A week of marketing money for a burst of hype.', tone: 'good', effects: [{ cashWeeks: -1 }, { hype: 14 }, { awareness: 5 }], result: 'You ship a themed landing page at 3 am. It works.' },
      { id: 'skip', label: 'Stay on the roadmap', effects: [{ morale: 2 }], result: 'The team appreciates not being yanked around.' },
    ],
  },
  {
    id: 'talent-trouble',
    title: 'Talent in trouble',
    body: 'Omnicorp just cut a whole team. One of their best engineers is nursing a flat white and a grudge.',
    art: 'cafe',
    weight: 3,
    cooldown: 30,
    when: { stage: { gte: 2 } },
    located: { venue: 'mission-cafe', weeks: 4, label: 'A laid-off Omnicorp engineer' },
    choices: [
      { id: 'recruit', label: 'Make your pitch', hint: 'Adds a strong candidate to your shortlist.', tone: 'good', effects: [{ candidate: { role: 'eng', skill: 8, from: 'event' } }, { xp: { charisma: 5 } }], result: '"Send me the offer," they say. That is not a no.' },
      { id: 'coffee', label: 'Just buy the coffee', effects: [{ rep: { employer: 2 } }], result: 'Word gets around that you are decent.' },
    ],
  },
  {
    id: 'street-race',
    title: 'Street race?',
    body: 'A founder in a loud jacket pulls up at the lights and revs. "First to the Bayfront. Loser tweets something nice about the winner."',
    art: 'car',
    weight: 2,
    cooldown: 40,
    choices: [
      { id: 'race', label: 'Race', hint: 'Fun. Possibly expensive.', tone: 'warn',
        effects: [{ energy: -8 }, { chance: 0.55, then: [{ stress: -12 }, { hype: 3 }, { toast: 'You win by a bumper. The tweet is gracious.' }], else: [{ personalCash: -600 }, { stress: 4 }, { toast: 'You clip a bollard. The repair bill is $600.' }] }] },
      { id: 'wave', label: 'Wave them on', effects: [{ stress: -2 }], result: 'They vanish in a cloud of confidence.' },
    ],
  },
  {
    id: 'server-outage',
    title: 'Everything is down',
    body: 'The status page is red, the group chat is on fire and a customer has posted a screenshot captioned "lol".',
    art: 'crisis',
    weight: 3,
    cooldown: 28,
    when: { all: [{ has: 'launched' }, { customers: { gte: 50 } }] },
    choices: [
      { id: 'allhands', label: 'All hands, all night', hint: 'Costs energy and morale; the product comes back stronger.', effects: [{ energy: -25 }, { morale: -4 }, { bugs: -8 }, { xp: { grit: 8 } }], result: 'Fixed by sunrise. Somebody orders pancakes.' },
      { id: 'consultants', label: 'Call the expensive people', hint: 'Two weeks of burn.', requires: { cash: { gte: 1 } }, effects: [{ cashWeeks: -2 }, { bugs: -5 }], result: 'They fix it in an hour and invoice for a day.' },
      { id: 'wait', label: 'Wait it out', hint: 'Customers will notice.', tone: 'bad', effects: [{ customersPct: -4 }, { bugs: 6 }, { rep: { public: -2 } }], result: 'It comes back on its own. So do the one-star reviews.' },
    ],
  },
  {
    id: 'viral-moment',
    title: 'You are trending',
    body: 'A stranger with two million followers posted about you. Unprompted. Positively. Sign-ups are pouring in.',
    art: 'celebrate',
    weight: 2,
    cooldown: 40,
    when: { all: [{ has: 'launched' }, { pmf: { gte: 40 } }] },
    choices: [
      { id: 'lean', label: 'Pour fuel on it', hint: 'A week of burn on ads while it lasts.', tone: 'good', effects: [{ cashWeeks: -1 }, { customersPct: 12 }, { hype: 18 }], result: 'The servers creak. The graph bends.' },
      { id: 'enjoy', label: 'Enjoy the ride', effects: [{ customersPct: 6 }, { hype: 10 }], result: 'Free customers. The best kind.' },
    ],
  },
  {
    id: 'fake-metrics',
    title: 'Round the numbers up?',
    body: 'The deck says 4,000 active users. It is 2,600 if you are honest and 4,000 if you count everyone who ever opened the app. The meeting is tomorrow.',
    art: 'moral',
    weight: 2,
    cooldown: 60,
    when: { all: [{ stage: { gte: 2 } }, { has: 'launched' }] },
    choices: [
      { id: 'inflate', label: 'Count everyone', hint: 'Hype now. Scrutiny later, if anyone checks.', tone: 'bad',
        effects: [{ hype: 12 }, { scrutiny: 14, cause: 'fakeMetrics' }, { flag: 'fakedMetrics' }, { choice: { fakeMetrics: 'inflate' } }, { warmth: -8 }], result: 'The slide looks great. Nova is quiet for the rest of the day.' },
      { id: 'honest', label: 'Use the real number', hint: 'Slower, cleaner.', tone: 'good',
        effects: [{ rep: { industry: 3 } }, { choice: { fakeMetrics: 'honest' } }, { warmth: 5 }, { xp: { grit: 5 } }], result: '"2,600 who love it" turns out to be a decent slide.' },
    ],
  },
  {
    id: 'sell-data',
    title: 'An offer for the data',
    body: 'A "market insights" firm wants your users\u2019 behaviour data. The number has a lot of zeroes. The contract has a lot of clauses.',
    art: 'moral',
    weight: 2,
    cooldown: 80,
    when: { all: [{ stage: { gte: 3 } }, { customers: { gte: 1000 } }] },
    choices: [
      { id: 'sell', label: 'Sign it', hint: 'Eight weeks of revenue, today. Scrutiny and trust at risk.', tone: 'bad',
        effects: [{ cashWeeks: 8 }, { scrutiny: 20, cause: 'soldData' }, { rep: { public: -6 } }, { flag: 'soldData' }, { choice: { sellData: 'sell' } }, { warmth: -12 }], result: 'The wire lands by lunch. So does a feeling.' },
      { id: 'refuse', label: 'Refuse', hint: 'Your users never hear about it. You do.', tone: 'good',
        effects: [{ rep: { public: 3 } }, { choice: { sellData: 'refuse' } }, { warmth: 8 }], result: 'Sam high-fives you so hard it hurts.' },
    ],
  },
  {
    id: 'rival-gossip',
    title: 'Overheard at the next table',
    body: 'Two people in rival-branded fleeces are complaining, loudly, about a launch that is about to slip.',
    art: 'cafe',
    weight: 2,
    cooldown: 36,
    when: { stage: { gte: 3 } },
    choices: [
      { id: 'use', label: 'Time your news against theirs', hint: 'They will know it was you.', tone: 'warn', effects: [{ hype: 8 }, { relation: { rival: 'any', by: -8 } }], result: 'Your announcement lands on their bad day.' },
      { id: 'quiet', label: 'Mind your coffee', effects: [{ relation: { rival: 'any', by: 3 } }, { stress: -2 }], result: 'Some things you just let pass.' },
    ],
  },
  {
    id: 'press-request',
    title: `${BRANDS.press.name} wants a quote`,
    body: 'A reporter is writing "Ten founders to watch (and three to worry about)". They would like fifteen minutes.',
    art: 'media',
    weight: 3,
    cooldown: 30,
    when: { has: 'launched' },
    choices: [
      { id: 'talk', label: 'Take the call', hint: 'Costs energy; charm helps.', tone: 'good', effects: [{ energy: -8 }, { awareness: 6 }, { rep: { industry: 2 } }, { xp: { charisma: 6 } }], result: 'You are number seven. The photo is unfortunate.' },
      { id: 'decline', label: 'Stay heads-down', effects: [{ morale: 1 }], result: 'The article runs without you. Nobody you know is in it either.' },
    ],
  },
  {
    id: 'ray-wisdom',
    title: 'Uncle Ray has a thought',
    body: 'Ray wanders in with two mugs. "You know what killed more companies than competitors? Not sleeping."',
    art: 'home',
    weight: 2,
    cooldown: 24,
    when: { at: 'home' },
    choices: [
      { id: 'listen', label: 'Sit down and listen', tone: 'good', effects: [{ relationship: { ray: 6 } }, { stress: -8 }, { energy: 6 }], result: 'He tells the oscilloscope story again. It lands differently this time.' },
      { id: 'busy', label: '"Later, Ray"', effects: [{ relationship: { ray: -3 } }], result: 'He leaves the mug. It goes cold.' },
    ],
  },
  {
    id: 'warm-intro',
    title: 'A warm intro',
    body: 'A founder you helped once texts: "Told an investor about you. They are expecting a hello."',
    art: 'phone',
    weight: 3,
    cooldown: 24,
    when: { stage: { gte: 2 } },
    choices: [
      { id: 'hello', label: 'Send the hello', tone: 'good', effects: [{ investor: { id: 'any', by: 12 } }, { xp: { hustle: 3 } }], result: 'A reply within the hour. That never happens.' },
      { id: 'later', label: 'Later', effects: [], result: 'The text sinks under forty newer ones.' },
    ],
  },
];

const BY_ID = new Map(EVENTS.map((e) => [e.id, e]));

/** The definition of an event (undefined for an unknown id). */
export function eventDef(id) {
  return BY_ID.get(id);
}
