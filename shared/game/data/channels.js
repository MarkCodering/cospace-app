// Pricing models and marketing channels (starter numbers; the product/market
// builder owns and deepens this file).

/**
 * @typedef {object} PricingModel
 * @property {import('../types.js').PricingId} id
 * @property {string} name
 * @property {string} blurb
 * @property {number} conversion multiplier on how many leads become paying customers
 * @property {number} churn multiplier on weekly churn
 * @property {number} free free users gained per paying customer (0 for models without a free tier)
 * @property {boolean} deals true when enterprise deals are the main way to sell
 */

/** @type {PricingModel[]} */
export const PRICING = [
  { id: 'free', name: 'Free', blurb: 'Everyone loves it. Nobody pays. Investors call it "a land grab".', conversion: 2.2, churn: 0.7, free: 30, deals: false },
  { id: 'freemium', name: 'Freemium', blurb: 'Free until it matters, then a paywall with a smile.', conversion: 1.4, churn: 0.9, free: 8, deals: false },
  { id: 'subscription', name: 'Subscription', blurb: 'A little every month, forever, until someone checks their statement.', conversion: 1, churn: 1, free: 0, deals: false },
  { id: 'usage', name: 'Usage-based', blurb: 'Pay for what you use. Revenue follows the customer\u2019s good and bad months.', conversion: 1.1, churn: 0.85, free: 0, deals: false },
  { id: 'enterprise', name: 'Enterprise contracts', blurb: 'Few customers, big logos, long lunches.', conversion: 0.35, churn: 0.45, free: 0, deals: true },
  { id: 'onetime', name: 'One-time purchase', blurb: 'They pay once and it is theirs. Accountants weep, customers cheer.', conversion: 1.2, churn: 1.5, free: 0, deals: false },
];

/**
 * @typedef {object} Channel
 * @property {import('../types.js').ChannelId} id
 * @property {string} name
 * @property {string} blurb
 * @property {number[]} spend weekly spend at level 0..3 (multiplied by the company's stage scale)
 * @property {number} reach leads per week per level at stage scale 1 (diminishing above level 1)
 * @property {number} hype hype gained per week per level
 * @property {number} salesFit 0..1: works better for sales-led industries (1) or buzz-led ones (0)
 * @property {boolean} visible shows up in the 3D city (billboards, pop-up stores)
 */

/** @type {Channel[]} */
export const CHANNELS = [
  { id: 'billboards', name: 'Billboards', blurb: 'Your logo over the freeway. Nobody clicks a billboard; everybody sees it.', spend: [0, 800, 2400, 7000], reach: 30, hype: 0.6, salesFit: 0.3, visible: true },
  { id: 'social', name: 'Social ads', blurb: 'Tiny rectangles of persuasion, bought by the thousand.', spend: [0, 500, 1800, 6000], reach: 45, hype: 0.3, salesFit: 0.2, visible: false },
  { id: 'influencers', name: 'Influencers', blurb: 'People with ring lights explain your product, roughly.', spend: [0, 700, 2600, 8000], reach: 40, hype: 1, salesFit: 0.1, visible: false },
  { id: 'sales', name: 'Sales team', blurb: 'Humans who call other humans. Slow, expensive, and it works.', spend: [0, 1200, 4000, 12000], reach: 28, hype: 0, salesFit: 1, visible: false },
  { id: 'partnerships', name: 'Partnerships', blurb: 'Someone bigger puts you in front of their customers, for a cut.', spend: [0, 900, 3000, 9000], reach: 34, hype: 0.2, salesFit: 0.8, visible: false },
  { id: 'popups', name: 'Pop-up stores', blurb: 'A little shop with your name on it. Great for hardware, fun for everything.', spend: [0, 1000, 3200, 9500], reach: 32, hype: 0.7, salesFit: 0.4, visible: true },
];

export const MAX_CHANNEL_LEVEL = 3;

const PRICING_BY_ID = Object.fromEntries(PRICING.map((p) => [p.id, p]));
const CHANNEL_BY_ID = Object.fromEntries(CHANNELS.map((c) => [c.id, c]));

export function pricingModel(id) {
  return PRICING_BY_ID[id];
}

export function channel(id) {
  return CHANNEL_BY_ID[id];
}
