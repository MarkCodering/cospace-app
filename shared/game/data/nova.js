// Nova's lines (starter set; the story builder owns and deepens this file).
// A tip is shown when its condition holds; the first match with the highest
// priority wins. `{slots}` are filled by the story system.

/**
 * @typedef {object} NovaTip
 * @property {string} id
 * @property {number} priority higher wins
 * @property {import('../types.js').Condition} when
 * @property {string} text
 * @property {string} [app] phone app to open for it
 * @property {string} [venue] venue to drive to for it
 */

/** @type {NovaTip[]} */
export const TIPS = [
  { id: 'insolvent', priority: 100, when: { path: 'company.fin.insolvency', ne: null }, text: 'We are out of cash. There are rescue options in Money, and I would pick one today.', app: 'money' },
  { id: 'duel', priority: 95, when: { has: 'duel' }, text: 'Read their mood before you pick a move. Honest moves are safe; flashy ones swing.' },
  { id: 'burnout', priority: 90, when: { stress: { gte: 80 } }, text: 'Your stress is in the red. Sleep, the gym, dinner with Ray. Pick one. I will hold the fort.', venue: 'home' },
  { id: 'runway', priority: 85, when: { all: [{ runway: { lte: 8 } }, { stage: { gte: 2 } }] }, text: 'Runway is under eight weeks. Raise, sell harder or cut. I can list investors who will take a meeting.', app: 'money' },
  { id: 'gate', priority: 80, when: { has: 'gateReady' }, text: 'We qualify for the next stage. Drive to the new HQ and sign the lease.', app: 'citymap' },
  { id: 'no-mvp', priority: 70, when: { not: { has: 'product' } }, text: 'First things first: start the MVP at the desk, then hack on it to speed things up.', venue: 'home' },
  { id: 'no-launch', priority: 65, when: { all: [{ has: 'product' }, { not: { has: 'launched' } }] }, text: 'The MVP works. Sell it to a few friends, then launch it from the Product app.', app: 'product' },
  { id: 'scrutiny', priority: 60, when: { scrutiny: { gte: 35 } }, text: 'People are asking questions about us. We can fix the cause, apologise, pay up or lie low.', app: 'boardroom' },
  { id: 'energy', priority: 50, when: { energy: { lte: 15 } }, text: 'You are running on fumes. Energy comes back every week, faster if you rest.' },
  { id: 'idle-build', priority: 40, when: { all: [{ has: 'product' }, { path: 'company.product.queue.length', eq: 0 }] }, text: 'Nothing is being built. Customers told us what they want; the Product app has the list.', app: 'product' },
  { id: 'default', priority: 0, when: {}, text: 'All quiet. A good week to talk to customers.' },
];

/** What Nova says about herself as her warmth changes (ending text and the Nova app). */
export const MOODS = [
  { min: 40, id: 'warm', text: 'Nova trusts you. It shows in how she argues with you.' },
  { min: -20, id: 'neutral', text: 'Nova is watching what you choose.' },
  { min: -101, id: 'cold', text: 'Nova answers what you ask, and nothing more.' },
];
