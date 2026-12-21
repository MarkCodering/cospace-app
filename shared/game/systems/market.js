// The market: customers in, customers out, price, pricing model, marketing
// channels, hype and awareness, and enterprise deals.

import { PRICING_MODELS, CHANNELS as CHANNEL_IDS, UNLOCKS, CAPS } from '../constants.js';
import { industry, segment } from '../data/industries.js';
import { pricingModel, channel, CHANNELS, MAX_CHANNEL_LEVEL } from '../data/channels.js';
import { clamp, round, happen, toast, world, fail, ok, num, id as newId, chance, int, pick, peak, bump, capEnd } from '../kit.js';
import { money } from '../format.js';
import { startDuel } from '../duel.js';
import * as economy from './economy.js';
import * as product from './product.js';
import * as scrutiny from './scrutiny.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as team from './team.js';
import * as rivals from './rivals.js';

export const id = 'market';

export const TUNING = {
  /** How much bigger everything gets with the company's stage (channel spend, reach, deal size). */
  stageScale: [1, 2, 5, 14, 40, 110, 260],
  /** Leads a channel brings per level (diminishing). */
  levelEffect: [0, 1, 1.7, 2.2],
  /** Word of mouth: leads per customer per week at full virality, PMF 100 and no hype. */
  wordOfMouth: 0.05,
  awarenessLeads: 0.6, // leads per point of awareness, × stage scale
  conversion: 0.1,
  /** Weekly churn of paying customers at PMF 50 and no bugs. */
  churn: 0.018,
  hypeDecay: 0.04,
  awarenessDecay: 0.015,
  /** Hype this far above quality risks a backlash. */
  backlashGap: 45,
  backlashChance: 0.15,
  priceMin: 0.25, // × the industry's reference price
  priceMax: 6,
  deal: { energy: 20, cooldown: 4, weeks: 48, mrr: [0.08, 0.2, 0.4], minStage: 3 },
  /** Sales people make every lead count for a bit more. */
  perSalesOutput: 0.004,
  perMarketingOutput: 0.004,
  /** Cheap products reach many more people: leads scale with (volumeRef / reference price) ^ volumeExp. */
  volumeRef: 120,
  volumeExp: 0.8,
  priceWarChurn: 1.5,
  priceWarConversion: 0.7,
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  const c = state.company;
  const ind = industry(c.industry);
  c.market = {
    segment: c.product.idea.segment,
    customers: 0,
    freeUsers: 0,
    price: ind.arpu[ind.pricing],
    pricing: ind.pricing,
    mrr: 0,
    channels: Object.fromEntries(CHANNEL_IDS.map((ch) => [ch, { level: 0, spendPerWeek: 0, scale: 1 }])),
    hype: 0,
    awareness: 0,
    deals: [],
    dealWeek: -99,
    history: [],
  };
}

export function migrate(state) {
  const m = state.company?.market;
  if (!m) return;
  m.dealWeek ??= -99;
  m.deals ??= [];
  m.history ??= [];
  for (const ch of CHANNEL_IDS) {
    m.channels[ch] ??= { level: 0, spendPerWeek: 0, scale: 1 };
    m.channels[ch].scale ??= 1;
  }
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const c = state.company;
  const m = c.market;
  const T = TUNING;

  if (c.product.launched) {
    const gained = Math.round(leadsPerWeek(state) * conversionRate(state) * (1 - saturation(state)));
    const lost = Math.round(m.customers * churnRate(state));
    m.customers = Math.max(0, m.customers + gained - lost);
    const cap = finance.opsCapacity(state);
    if (m.customers > cap) m.customers = Math.round(cap); // physical businesses cannot serve more than they can make
    const model = pricingModel(m.pricing);
    m.freeUsers = Math.round(m.customers * model.free);
  }

  // Contracts run out.
  for (const deal of m.deals) deal.weeksLeft -= 1;
  const ended = m.deals.filter((d) => d.weeksLeft <= 0);
  if (ended.length) {
    m.deals = m.deals.filter((d) => d.weeksLeft > 0);
    for (const d of ended) toast(state, `The contract with ${d.name} ran out.`, 'warn');
  }

  // Channels add awareness and hype; both fade.
  let hype = 0;
  let aware = 0;
  if (!scrutiny.isLayingLow(state)) {
    for (const def of CHANNELS) {
      const level = m.channels[def.id].level;
      hype += def.hype * level;
      aware += 0.4 * level;
    }
  }
  m.hype = round(clamp(m.hype * (1 - T.hypeDecay) + hype, 0, 100), 2);
  m.awareness = round(clamp(m.awareness * (1 - T.awarenessDecay) + aware, 0, 100), 2);
  if (m.hype > c.product.quality + T.backlashGap && chance(state, T.backlashChance)) {
    m.hype = round(m.hype * 0.6, 2);
    scrutiny.changeRep(state, 'public', -3);
    happen(state, 'market.backlash', {});
    toast(state, 'Backlash: the product is not living up to the hype.', 'bad');
  }

  m.mrr = mrr(state);
  peak(state, 'peakMrr', m.mrr);
  peak(state, 'peakCustomers', m.customers);
  m.history.push({ week: state.week, mrr: m.mrr, customers: m.customers });
  capEnd(m.history, CAPS.history);
}

// ---------------------------------------------------------------- readers ---

/** The stage multiplier used for channel spend, reach and deal sizes. */
export function stageScale(state) {
  return TUNING.stageScale[state.company.stage - 1];
}

/** How many more (or fewer) people a product at this price point reaches, compared with a $120-a-month one. */
export function volume(state) {
  return (TUNING.volumeRef / Math.max(0.5, referencePrice(state))) ** TUNING.volumeExp;
}

/** The industry's reference monthly price for the current pricing model. */
export function referencePrice(state) {
  const c = state.company;
  return industry(c.industry).arpu[c.market.pricing];
}

/** How well the price suits the segment: 0.1 (far too expensive) .. 1.2 (a bargain). */
export function priceFit(state) {
  const c = state.company;
  const seg = segment(c.industry, c.market.segment);
  const ratio = c.market.price / Math.max(0.01, referencePrice(state) * seg.priceTolerance);
  return round(ratio <= 1 ? 1 + (1 - ratio) * 0.2 : clamp(1 - (ratio - 1) * 0.8, 0.1, 1), 3);
}

/** Customers in the whole market the company can reach (the industry's TAM × the segment's share, in the player's world). */
export function tam(state) {
  const c = state.company;
  const ind = industry(c.industry);
  return Math.round(ind.tam * segment(c.industry, c.market.segment).share * (c.stage >= 4 ? 2.5 : 1) * (1 + c.products.length * 0.5));
}

/** The fraction of the market already taken (by the company and its rivals), 0..1. */
export function saturation(state) {
  const open = tam(state) * clamp(1 - rivals.takenShare(state), 0.2, 1);
  return clamp(state.company.market.customers / open, 0, 1);
}

/** Is a price war running against the company? */
function inPriceWar(state) {
  return rivals.inConflict(state, 'priceWar');
}

/** People who hear about the product in a week. */
export function leadsPerWeek(state) {
  const c = state.company;
  const m = c.market;
  const ind = industry(c.industry);
  const T = TUNING;
  const scale = stageScale(state);
  let leads = 0;
  if (!scrutiny.isLayingLow(state)) {
    for (const def of CHANNELS) {
      const level = m.channels[def.id].level;
      if (!level) continue;
      // Sales-led industries get more from sales-like channels, buzz-led ones from the rest.
      const fit = 1 - Math.abs(def.salesFit - ind.salesCycle) * 0.6;
      // A channel reaches as far as the budget it was bought at (see setChannel).
      leads += def.reach * T.levelEffect[level] * fit * m.channels[def.id].scale;
    }
  }
  leads *= 1 + team.output(state, 'marketing') * T.perMarketingOutput + team.output(state, 'sales') * T.perSalesOutput;
  leads += m.awareness * T.awarenessLeads * scale;
  leads *= volume(state);
  leads += m.customers * ind.virality * T.wordOfMouth * (product.pmf(state) / 100) * (1 + m.hype / 100);
  return round(leads, 1);
}

/** The fraction of leads who become paying customers. */
export function conversionRate(state) {
  const c = state.company;
  const model = pricingModel(c.market.pricing);
  let rate = TUNING.conversion * model.conversion * (0.3 + product.pmf(state) / 100) * priceFit(state) * (0.7 + c.product.quality / 200);
  rate *= 0.8 + scrutiny.rep(state, 'public') / 250;
  rate *= economy.multiplier(state, 'spend') * scrutiny.friction(state);
  if (inPriceWar(state)) rate *= TUNING.priceWarConversion;
  return clamp(rate, 0, 0.6);
}

/** The fraction of paying customers who leave in a week. */
export function churnRate(state) {
  const c = state.company;
  const model = pricingModel(c.market.pricing);
  let rate = TUNING.churn * model.churn * (1.5 - product.pmf(state) / 100) * (1 + c.product.bugs / 60) / clamp(priceFit(state), 0.4, 1.2);
  if (inPriceWar(state)) rate *= TUNING.priceWarChurn;
  return clamp(rate, 0.001, 0.25);
}

/** Monthly recurring revenue, dollars: customers × price, plus contracts and extra product lines. */
export function mrr(state) {
  const c = state.company;
  if (!c?.market) return 0;
  const m = c.market;
  const deals = m.deals.reduce((sum, d) => sum + d.mrr, 0);
  const lines = 1 + c.products.length * 0.25;
  return Math.round(m.customers * m.price * economy.multiplier(state, 'spend') * lines + deals);
}

/** MRR growth over the last four weeks, as a fraction (0.1 = +10%). */
export function growthRate(state) {
  const history = state.company?.market?.history ?? [];
  if (history.length < 5) return 0;
  const now = history.at(-1).mrr;
  const then = history.at(-5).mrr;
  if (then <= 0) return now > 0 ? 1 : 0;
  return round(clamp((now - then) / then, -1, 10), 4);
}

/** What the channels cost per week in total. */
export function marketingSpendPerWeek(state) {
  if (scrutiny.isLayingLow(state)) return 0;
  return Object.values(state.company.market.channels).reduce((sum, ch) => sum + ch.spendPerWeek, 0);
}

/** Does a channel run on an older, smaller budget than the current stage allows? */
export function channelStale(state, channelId) {
  const ch = state.company.market.channels[channelId];
  return ch.level > 0 && ch.scale < stageScale(state);
}

/** What a channel would cost per week at a level, at the company's current stage. */
export function channelCost(state, channelId, level) {
  return Math.round(channel(channelId).spend[level] * stageScale(state));
}

// --------------------------------------------------------------- mutators ---

/** Add (or with a negative number remove) paying customers. Returns the change actually made. */
export function addCustomers(state, n) {
  const m = state.company.market;
  const before = m.customers;
  m.customers = Math.max(0, Math.round(m.customers + num(n)));
  m.mrr = mrr(state);
  peak(state, 'peakCustomers', m.customers);
  return m.customers - before;
}

/** Hype, 0..100 (launches, press, stunts). */
export function addHype(state, d) {
  const m = state.company.market;
  m.hype = round(clamp(m.hype + num(d), 0, 100), 2);
}

/** Awareness, 0..100 (how many people have heard of the product). */
export function addAwareness(state, d) {
  const m = state.company.market;
  m.awareness = round(clamp(m.awareness + num(d), 0, 100), 2);
}

/** A signed enterprise contract: `mrr` dollars a month for `weeks` weeks. */
export function addDeal(state, { name, mrr: dealMrr, weeks = TUNING.deal.weeks }) {
  const m = state.company.market;
  const deal = { id: newId(state, 'deal'), name, mrr: Math.round(dealMrr), weeksLeft: weeks };
  m.deals.push(deal);
  m.mrr = mrr(state);
  bump(state, 'dealsWon');
  happen(state, 'deal.won', { name, mrr: deal.mrr, weeks: int(state, 3, 14) });
  return deal;
}

// ---------------------------------------------------------------- actions ---

function setPrice(state, action) {
  const price = num(action.price, NaN);
  const ref = referencePrice(state);
  const min = round(ref * TUNING.priceMin, 2);
  const max = round(ref * TUNING.priceMax, 2);
  if (!(price >= min && price <= max)) return fail(`A price between ${money(min)} and ${money(max)} a month, please.`);
  state.company.market.price = round(price, 2);
  state.company.market.mrr = mrr(state);
  return ok({ price: state.company.market.price });
}

function setPricing(state, action) {
  const c = state.company;
  if (!PRICING_MODELS.includes(action.pricing)) return fail('That is not a pricing model.');
  if (c.stage < UNLOCKS.pricing && c.product.launched) return fail('Changing the pricing model after launch needs the pricing tools (Seed stage).');
  if (action.pricing === c.market.pricing) return fail('That is already your pricing model.');
  const before = referencePrice(state);
  c.market.pricing = action.pricing;
  // Keep the price where it stood relative to the going rate.
  c.market.price = round(referencePrice(state) * clamp(c.market.price / before, TUNING.priceMin, TUNING.priceMax), 2);
  if (c.product.launched && c.market.customers > 0) addCustomers(state, -Math.round(c.market.customers * 0.05)); // some never forgive a pricing change
  c.market.mrr = mrr(state);
  return ok({ pricing: action.pricing, price: c.market.price });
}

function setChannel(state, action) {
  const c = state.company;
  const def = channel(action.channel);
  const level = Math.trunc(num(action.level, -1));
  if (!def) return fail('That is not a marketing channel.');
  if (level < 0 || level > MAX_CHANNEL_LEVEL) return fail(`Channel levels go from 0 to ${MAX_CHANNEL_LEVEL}.`);
  if (level > 0 && c.stage < UNLOCKS.channels) return fail('Marketing channels open at the Seed stage. Until then: sell it yourself.');
  if (level > 0 && !c.product.launched) return fail('Launch the product before you advertise it.');
  // The budget (and with it the reach) is fixed at today's stage; set the channel again after a
  // stage-up to scale it up.
  c.market.channels[def.id] = { level, spendPerWeek: channelCost(state, def.id, level), scale: level ? stageScale(state) : 1 };
  if (def.visible) world(state, 'channels', { channel: def.id, level });
  return ok({ channel: def.id, level, spendPerWeek: c.market.channels[def.id].spendPerWeek });
}

export const actions = {
  /** `market/setPrice { price }`: monthly price per paying customer, dollars. */
  'market/setPrice': setPrice,
  /** `market/setPricing { pricing }`: one of PRICING_MODELS. */
  'market/setPricing': setPricing,
  /** `market/setChannel { channel, level }`: level 0..3 of one of CHANNELS. */
  'market/setChannel': setChannel,
};

// ------------------------------------------------------------------ deals ---

const BUYERS = ['Amalgamated Everything', 'Bay Mutual Assurance', 'the Port Authority', 'Crestview Partners', 'a very large bank', 'the school district'];

function startDeal(state, v) {
  const c = state.company;
  c.market.dealWeek = state.week;
  const name = v.type === 'corporate' ? v.name : pick(state, BUYERS);
  return startDuel(state, {
    kind: 'negotiate',
    handler: 'market/deal',
    title: `Enterprise deal: ${name}`,
    venue: v.id,
    opponent: {
      id: `buyer:${v.id}`,
      name: 'Head of Procurement',
      role: name,
      portrait: int(state, 1, 1_000_000),
      tastes: { growth: 0.4, revenue: 1.2, pmf: 1.4, hype: 0.3, team: 1, vision: 0.6 },
      toughness: clamp(3 + c.stage, 3, 9),
      patience: 5,
    },
    stakes: 'A year-long contract',
    context: { buyer: name },
  });
}

export const duelHandlers = {
  /** An enterprise deal negotiation ended. */
  'market/deal': (state, duel, result) => {
    const c = state.company;
    const tier = { pass: 0, strong: 1, legendary: 2 }[result.grade];
    if (tier == null) {
      scrutiny.changeRep(state, 'industry', -1);
      return { text: 'They "will circle back". They will not circle back.' };
    }
    const base = Math.max(2000 * stageScale(state), mrr(state));
    const deal = addDeal(state, { name: duel.context.buyer, mrr: base * TUNING.deal.mrr[tier] });
    founder.gainXp(state, 'hustle', 6);
    return { text: `Signed: ${money(deal.mrr)} a month for a year.` };
  },
};

export const venueActivities = [
  {
    id: 'market/deal',
    where: (state, v) => v.type === 'corporate',
    describe: (state) => {
      const c = state.company;
      const D = TUNING.deal;
      let reason;
      if (c.stage < D.minStage) reason = 'Procurement does not take meetings with garage startups. Reach the Seed stage.';
      else if (!c.product.launched) reason = 'They want to see a launched product.';
      else if (state.week - c.market.dealWeek < D.cooldown) reason = 'You were just here. Give them a few weeks.';
      return {
        label: 'Pitch an enterprise deal',
        hint: 'A negotiation. Win it for a year of contracted revenue.',
        cost: { energy: D.energy, cash: 0 },
        enabled: !reason,
        reason,
        tone: 'good',
      };
    },
    run: (state, v) => startDeal(state, v),
  },
];
