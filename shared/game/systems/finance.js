// Money: the weekly profit and loss, cash, the valuation mark, insolvency and
// its rescues, the headquarters and its rent, and the stage gates.
// (Facilities and their capacity are systems/ops.js.)

import { STAGES, MAX_STAGE, GATES, WEEKS_PER_YEAR, SANDBOX_CASH, RESCUE_OPTIONS, CAPS } from '../constants.js';
import { venue, hqVenue } from '../data/venues.js';
import { district } from '../data/districts.js';
import { industry } from '../data/industries.js';
import { clamp, round, happen, toast, sound, note, raise, dismiss, show, celebrate, world, emit, fail, ok, num, peak, capEnd } from '../kit.js';
import { money, duration, int as count } from '../format.js';
import * as economy from './economy.js';
import * as market from './market.js';
import * as team from './team.js';
import * as founder from './founder.js';
import * as funding from './funding.js';
import * as lab from './lab.js';
import * as product from './product.js';
import * as story from './story.js';
import * as ops from './ops.js';
import * as corp from './corp.js';

export const id = 'finance';

export const TUNING = {
  /** Base rent per week of the HQ of each stage, before the district and the economy. */
  rent: [100, 800, 2500, 15_000, 60_000, 200_000, 500_000],
  /** Signing a lease costs nothing up front: this many weeks of the new HQ's rent are free (G.6). */
  rentFreeWeeks: 4,
  insolvencyWeeks: 4,
  rayLoan: 10_000,
  bridgeWeeks: 12,
  fireSale: 0.3,
  salaryMax: 2_000_000,
  valuation: {
    floor: 50_000,
    perQuality: 3000,
    perCustomer: 400,
    baseMultiple: 4,
    perStage: 0.8,
    growthWeight: 20,
    hypeWeight: 0.05,
    multipleMin: 3,
    multipleMax: 20,
    /** A round's post-money keeps counting, fading by this fraction a week. */
    roundDecay: 0.012,
    labPremium: 20_000_000, // × capability²
    /** The cached mark moves this fraction of the way to the computed value each week (private companies). */
    smoothing: 0.35,
  },
  /** Shares of the founder's own cash offered by "wire your own money". */
  wire: [0.1, 0.5, 1],
  wireMin: 100,
  /** Alerts: runway below this many weeks is flagged. */
  runwayWarning: 8,
  /** `setup`: cash in the bank and the valuation mark at the start of each stage. */
  setup: { cash: [2000, 30_000, 2_200_000, 14_000_000, 180_000_000, 1_600_000_000, 3_000_000_000], valuation: [50_000, 600_000, 9_000_000, 90_000_000, 1_100_000_000, 11_000_000_000, 16_000_000_000] },
};

/** Ledger lines: money in … */
export const INCOME = ['revenue', 'funding', 'income'];
/** … and money out. Unknown categories are booked under 'other'. */
export const COSTS = ['cogs', 'payroll', 'rent', 'marketing', 'compute', 'salary', 'activity', 'legal', 'fines', 'capex', 'other'];
const emptyWeek = () => Object.fromEntries([...INCOME, ...COSTS].map((c) => [c, 0]));

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  const c = state.company;
  c.stage = 1;
  c.hq = 'home';
  c.hqs = ['home'];
  c.cash = state.sandbox ? SANDBOX_CASH : c.cash;
  c.fin = {
    insolvency: null,
    rayLoan: false,
    bridges: 0,
    valuation: TUNING.valuation.floor,
    gateTold: 1,
    rentFreeUntil: 0,
    week: emptyWeek(),
    ledger: { ...emptyWeek(), net: 0 },
    history: [],
  };
}

export function migrate(state) {
  const c = state.company;
  if (!c) return;
  c.fin ??= { insolvency: null, rayLoan: false, bridges: 0, valuation: TUNING.valuation.floor, gateTold: c.stage, rentFreeUntil: 0, week: emptyWeek(), ledger: emptyWeek(), history: [] };
  c.fin.rentFreeUntil ??= 0;
  c.fin.week = { ...emptyWeek(), ...c.fin.week };
  c.fin.ledger = { ...emptyWeek(), ...c.fin.ledger };
  c.fin.history ??= [];
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const c = state.company;
  const fin = c.fin;
  const parts = costs(state);
  earn(state, revenuePerWeek(state), 'revenue');
  for (const [category, amount] of Object.entries(parts)) spend(state, amount, category, { force: true });
  if (parts.salary > 0) founder.earnPersonal(state, parts.salary, 'salary');
  if (state.sandbox) c.cash = Math.max(c.cash, SANDBOX_CASH);

  // Close the week's books.
  const week = fin.week;
  const out = COSTS.reduce((sum, key) => sum + week[key], 0);
  fin.ledger = { ...week, net: round(week.revenue + week.income - out) };
  fin.week = emptyWeek();

  // The valuation mark.
  const target = computeValuation(state);
  const before = fin.valuation;
  fin.valuation = Math.round(c.public ? target : fin.valuation + (target - fin.valuation) * TUNING.valuation.smoothing);
  if (fin.valuation !== before) note(state, 'valuation', c.public ? 'The share price' : fin.valuation > before ? 'Growth and revenue' : 'The mark fades', fin.valuation - before);
  note(state, 'burn', 'Payroll', -fin.ledger.payroll);
  note(state, 'burn', 'Rent', -fin.ledger.rent);
  note(state, 'burn', 'Marketing', -fin.ledger.marketing);
  note(state, 'burn', 'Compute', -fin.ledger.compute);
  note(state, 'burn', 'Cost of goods', -fin.ledger.cogs);
  peak(state, 'peakValuation', fin.valuation);
  // The profit and loss of the week, kept for the charts.
  fin.history.push({ week: state.week, cash: Math.round(c.cash), valuation: fin.valuation, revenue: fin.ledger.revenue, costs: out, net: fin.ledger.net });
  capEnd(fin.history, CAPS.history);

  latchGate(state);

  insolvency(state);
  announceGate(state);
}

/** Cash below zero starts a countdown; at zero weeks the company is bankrupt. */
function insolvency(state) {
  const c = state.company;
  const fin = c.fin;
  if (state.sandbox) return;
  // Nobody goes bankrupt in Uncle Ray's garage (G.3): he lets the rent slide.
  if (c.stage < 2 && c.cash < 0) c.cash = 0;
  if (c.cash >= 0) {
    if (fin.insolvency) {
      fin.insolvency = null;
      dismiss(state, 'finance/rescue');
      happen(state, 'insolvency.rescued', {});
      toast(state, 'The company is solvent again. Breathe.', 'good');
    }
    return;
  }
  if (!fin.insolvency) {
    fin.insolvency = { weeksLeft: TUNING.insolvencyWeeks, since: state.week };
    happen(state, 'insolvency.started', { weeksLeft: fin.insolvency.weeksLeft });
    sound(state, 'alarm');
    raiseRescue(state);
    return;
  }
  fin.insolvency.weeksLeft -= 1;
  if (fin.insolvency.weeksLeft <= 0) {
    story.endGame(state, 'bankrupt', {});
  } else if (!state.events.pending.some((m) => m.handler === 'finance/rescue')) {
    raiseRescue(state);
  }
}

function raiseRescue(state) {
  const options = rescueOptions(state);
  raise(state, {
    type: 'insolvency',
    title: 'Out of cash',
    body: `The account is ${money(state.company.cash)}. Payroll bounces in ${duration(state.company.fin.insolvency.weeksLeft)} unless you find money. Options:`,
    art: 'insolvency',
    handler: 'finance/rescue',
    // Stays until it is answered; "Not yet" closes it and the next week asks again.
    sticky: true,
    choices: [
      ...options.map((o) => ({ id: o.id, label: o.label, hint: o.hint, tone: o.tone, disabled: !o.enabled, reason: o.reason })),
      { id: 'wait', label: 'Not yet', hint: 'The countdown keeps running.', tone: 'warn' },
    ],
  });
}

/** Tell the player once when the next stage becomes available. */
function announceGate(state) {
  const gate = stageGate(state);
  const fin = state.company.fin;
  if (gate.ready && fin.gateTold !== gate.stage) {
    fin.gateTold = gate.stage;
    happen(state, 'stage.ready', { stage: gate.stage, venue: gate.venue });
    toast(state, `${STAGES[gate.stage - 1].name} is within reach: sign the lease at ${venue(gate.venue).name}.`, 'good');
    world(state, 'gate', { venue: gate.venue });
  }
}

// ---------------------------------------------------------------- readers ---

/** Rent per week of an HQ (default: the current one): stage base × district × economy and local rent pressure. Facilities are extra (`ops.rentPerWeek`). */
export function rentPerWeek(state, stage = state.company.stage, venueId = state.company.hq) {
  const d = district(venue(venueId)?.district ?? 'garage');
  return Math.round(TUNING.rent[stage - 1] * d.rent * economy.rentMultiplier(state, d.id));
}

/** This week's costs by category (what the next tick will charge): `{ cogs, payroll, rent, marketing, compute, salary, other }`. */
export function costs(state) {
  const c = state.company;
  const revenue = revenuePerWeek(state);
  return {
    cogs: Math.round(revenue * (1 - industry(c.industry).margin)),
    payroll: Math.round(team.payrollPerWeek(state)),
    rent: (state.week < c.fin.rentFreeUntil ? 0 : rentPerWeek(state)) + ops.rentPerWeek(state),
    marketing: Math.round(market.marketingSpendPerWeek(state)),
    compute: Math.round(lab.costPerWeek(state)),
    salary: Math.round(state.founder.salary / WEEKS_PER_YEAR),
    // Running the regions the company expanded into.
    other: Math.round(team.payrollPerWeek(state) * corp.opexShare(state)),
  };
}

/** Revenue per week (a month of recurring revenue is four weeks). */
export function revenuePerWeek(state) {
  return Math.round(market.mrr(state) / 4);
}

/** Everything the company spends in a week. */
export function burnPerWeek(state) {
  return Object.values(costs(state)).reduce((a, b) => a + b, 0);
}

/** Revenue minus costs per week (negative while burning). */
export function netPerWeek(state) {
  return revenuePerWeek(state) - burnPerWeek(state);
}

/** Weeks of cash left at the current net burn; Infinity when the company makes money. */
export function runwayWeeks(state) {
  if (state.sandbox) return Infinity;
  const net = netPerWeek(state);
  if (net >= 0) return Infinity;
  return Math.max(0, state.company.cash) / -net;
}

/** A reference amount for one "week of the company": the larger of burn, revenue and $500. */
export function weekOfMoney(state) {
  return Math.max(500, burnPerWeek(state), revenuePerWeek(state));
}

export function canAfford(state, amount) {
  return state.sandbox || state.company.cash >= amount;
}

/** What the business is worth on its own numbers (no smoothing, no share price). */
export function fundamentalValue(state) {
  const c = state.company;
  const V = TUNING.valuation;
  const arr = market.mrr(state) * 12;
  const growth = clamp(market.growthRate(state), -0.5, 0.5);
  const multiple = clamp(V.baseMultiple + c.stage * V.perStage + growth * V.growthWeight + c.market.hype * V.hypeWeight, V.multipleMin, V.multipleMax);
  const early = V.floor + c.product.quality * V.perQuality * (c.product.built ? 1 : 0.2) + c.market.customers * V.perCustomer;
  const labValue = c.lab?.built ? c.lab.capability ** 2 * V.labPremium : 0;
  return Math.max(early, arr * multiple * economy.multiplier(state, 'valuation')) + Math.max(0, c.cash) + labValue;
}

/** The valuation the next tick will mark: fundamentals, the fading last round, or the share price. */
export function computeValuation(state) {
  const c = state.company;
  if (c.public) return Math.round(c.public.sharePrice * c.public.shares);
  const fundamentals = fundamentalValue(state);
  const last = c.lastRound ? c.lastRound.postMoney * (1 - TUNING.valuation.roundDecay) ** (state.week - c.lastRound.week) : 0;
  return Math.round(Math.max(fundamentals, last));
}

/** The company's current valuation mark, dollars. */
export function valuation(state) {
  return state.company?.fin?.valuation ?? 0;
}

/** How many people the current HQ holds (a very large number when there is no limit). */
export function hqCapacity(state) {
  return STAGES[state.company.stage - 1].capacity ?? 1_000_000;
}

/** Which of the three stage-2 gates counts for this company: 'customers' | 'freeUsers' | 'pilots' (by pricing model and industry, G.6). */
export function firstGateKind(state) {
  const c = state.company;
  if (['free', 'freemium'].includes(c.market.pricing)) return 'freeUsers';
  if (['enterprise', 'onetime'].includes(c.market.pricing) || ['hardware', 'bio', 'climate'].includes(c.industry)) return 'pilots';
  return 'customers';
}

/** How far the company is toward the gate of `next` (0..1, not latched) and the gate in words. */
function gateProgress(state, next) {
  const c = state.company;
  let progress = 0;
  let text = STAGES[next - 1].gate;
  if (next === 2) {
    const kind = firstGateKind(state);
    const paying = market.payingCustomers(state) / GATES.customers;
    if (kind === 'freeUsers') [progress, text] = [Math.max(paying, market.activeFreeUsers(state) / GATES.freeUsers), `${count(GATES.freeUsers)} active free users (or ${GATES.customers} paying customers)`];
    else if (kind === 'pilots') [progress, text] = [Math.max(paying, market.signedPilots(state) / GATES.pilots), `${GATES.pilots} signed pilots or pre-orders (or ${GATES.customers} paying customers)`];
    else [progress, text] = [paying, `${GATES.customers} paying customers`];
  } else if (next === 3) progress = Math.max(c.raisedTotal / GATES.raised, market.mrr(state) / GATES.mrr);
  else if (next === 4) progress = product.pmf(state) / GATES.pmf;
  else if (next === 5) progress = Math.max(valuation(state) / GATES.unicorn, (c.lastRound?.postMoney ?? 0) / GATES.unicorn, (market.mrr(state) * 12) / GATES.unicornArr);
  else if (next === 6) progress = c.public ? 1 : Math.max(valuation(state) / GATES.titan, (c.lastRound?.postMoney ?? 0) / GATES.titan);
  else if (next === 7) progress = lab.isBuilt(state) ? 1 : lab.buildProgress(state);
  return { progress: clamp(progress, 0, 1), text };
}

/** Gates latch (G.6): once met, `stats.gateReached[stage]` holds the week and the stage-up stays available. */
function latchGate(state) {
  const c = state.company;
  const next = c.stage + 1;
  if (next > MAX_STAGE || c.stats.gateReached[next] != null) return;
  if (gateProgress(state, next).progress >= 1) c.stats.gateReached[next] = state.week;
}

/**
 * The gate to the next stage.
 * @returns {{ stage: number|null, name: string, ready: boolean, progress: number, text: string, venue: string|null,
 *   rent: number, capacity: number|null, unlocks: string[], reachedWeek: number|null }}
 *   `stage` is the next stage (null at the top), `progress` 0..1 (1 once the gate latched), `text` the gate in
 *   words, `venue` where the lease is signed, `rent` per week there, `capacity` people it holds.
 */
export function stageGate(state) {
  const c = state.company;
  const next = c.stage + 1;
  if (next > MAX_STAGE) return { stage: null, name: STAGES[MAX_STAGE - 1].name, ready: false, progress: 1, text: 'The top of the ladder. Only the race is left.', venue: null, rent: 0, capacity: null, unlocks: [], reachedWeek: null };
  const def = STAGES[next - 1];
  const reachedWeek = c.stats.gateReached[next] ?? null;
  const now = gateProgress(state, next);
  const ready = reachedWeek != null || now.progress >= 1;
  return {
    stage: next,
    name: def.name,
    ready,
    progress: ready ? 1 : round(now.progress, 3),
    text: now.text,
    venue: def.hq,
    rent: rentPerWeek(state, next, def.hq),
    capacity: def.capacity,
    unlocks: [...def.unlocks],
    reachedWeek,
  };
}

/** The rescue options while insolvent, with whether each is open right now. */
export function rescueOptions(state) {
  const c = state.company;
  const need = Math.max(0, -c.cash);
  const week = weekOfMoney(state);
  const personal = state.founder.cash;
  return [
    { id: 'ray', label: 'Ask Uncle Ray', hint: `He will lend ${money(TUNING.rayLoan)}. Once.`, tone: 'good', enabled: !c.fin.rayLoan, reason: c.fin.rayLoan ? 'Ray already helped once.' : undefined },
    { id: 'personal', label: 'Put in your own money', hint: `You have ${money(personal)} of your own.`, tone: 'neutral', enabled: personal > 0, reason: personal > 0 ? undefined : 'Your own account is empty too.' },
    c.public
      ? { id: 'bridge', label: 'Sell new shares', hint: `About ${money(need + week * TUNING.bridgeWeeks)} from the public market. Everyone is diluted and the price dips.`, tone: 'warn', enabled: true }
      : { id: 'bridge', label: 'Take a bridge loan', hint: `${money(week * TUNING.bridgeWeeks)} for a painful slice of the company.`, tone: 'warn',
        enabled: c.stage >= 2 && c.fin.bridges < 2, reason: c.stage < 2 ? 'No investor knows you yet.' : c.fin.bridges >= 2 ? 'Nobody will bridge you a third time.' : undefined },
    { id: 'layoffs', label: 'Lay off a third of the team', hint: 'Cuts payroll. Morale and reputation pay for it.', tone: 'bad',
      enabled: team.staffCount(state) >= 3, reason: team.staffCount(state) >= 3 ? undefined : 'There is hardly anyone to lay off.' },
    { id: 'sell', label: 'Sell the company', hint: `A fire sale at about ${money(valuation(state) * TUNING.fireSale)}. This ends the company.`, tone: 'bad',
      enabled: c.product.launched && need >= 0, reason: c.product.launched ? undefined : 'Nobody buys a company without a product.' },
  ];
}

// --------------------------------------------------------------- mutators ---

/**
 * Pay from the company's cash. Without `force` the payment is refused (returns false, nothing
 * changes) when the cash is not there; weekly costs use `force` and may push cash below zero.
 * @param {string} category one of COSTS ('payroll', 'rent', 'marketing', 'compute', 'activity', 'legal', 'fines', 'other' …)
 * @param {{ force?: boolean }} [options]
 */
export function spend(state, amount, category = 'other', { force = false } = {}) {
  const c = state.company;
  amount = Math.round(num(amount));
  if (amount <= 0) return true;
  if (!force && !canAfford(state, amount)) return false;
  c.cash = Math.round(c.cash - amount);
  c.fin.week[COSTS.includes(category) ? category : 'other'] += amount;
  return true;
}

/** Add to the company's cash. `category`: 'revenue' | 'funding' | 'income' (anything else). */
export function earn(state, amount, category = 'income') {
  const c = state.company;
  amount = Math.round(num(amount));
  if (amount <= 0) return;
  c.cash = Math.round(c.cash + amount);
  c.fin.week[INCOME.includes(category) ? category : 'income'] += amount;
}

/** Set the valuation mark at once (a round just closed, the company just listed). */
export function markValuation(state, value) {
  const fin = state.company.fin;
  fin.valuation = Math.max(0, Math.round(num(value)));
  peak(state, 'peakValuation', fin.valuation);
}

/** Move to the next stage: the lease is signed, the HQ changes. Returns the new stage. */
export function advanceStage(state) {
  const c = state.company;
  const gate = stageGate(state);
  if (!gate.stage) return c.stage;
  c.stage = gate.stage;
  c.hq = gate.venue;
  c.stats.gateReached[c.stage] ??= state.week;
  c.stats.stageWeeks[c.stage - 1] = state.week;
  c.fin.rentFreeUntil = state.week + TUNING.rentFreeWeeks;
  if (!c.hqs.includes(gate.venue)) c.hqs.push(gate.venue);
  economy.addRentPressure(state, venue(gate.venue).district, 0.04 * c.stage);
  const def = STAGES[c.stage - 1];
  happen(state, 'stage.up', { stage: c.stage, stageName: def.name, venue: gate.venue, hqName: venue(gate.venue).name });
  celebrate(state, 'stage', { stage: c.stage });
  sound(state, 'stage-up');
  world(state, 'hq', { venue: gate.venue });
  show(state, {
    type: 'stage',
    title: `${def.name}`,
    body: `${c.name} moves into ${venue(gate.venue).name}. Unlocked: ${def.unlocks.join(', ')}.`,
    art: 'stage',
    data: { stage: c.stage, unlocks: def.unlocks },
  });
  emit(state, { kind: 'save' });
  return c.stage;
}

// ---------------------------------------------------------------- actions ---

function setSalary(state, action) {
  const salary = Math.round(num(action.salary, -1));
  if (salary < 0 || salary > TUNING.salaryMax) return fail(`Your salary can be anything from $0 to ${money(TUNING.salaryMax)} a year.`);
  if (salary > 0 && state.company.stage < 2) return fail('The company cannot pay you yet. Get out of the garage first.');
  founder.setSalary(state, salary);
  if (salary > 400_000) funding.changeConfidence(state, -2);
  return ok({ salary });
}

function rescue(state, action) {
  const c = state.company;
  if (typeof action.option !== 'string' || !RESCUE_OPTIONS.includes(action.option)) return fail('That is not one of the rescue options.');
  if (!c.fin.insolvency && c.cash >= 0) return fail('The company is not out of cash.');
  const option = rescueOptions(state).find((o) => o.id === action.option);
  if (!option.enabled) return fail(option.reason ?? 'That option is not open.');
  if (option.id === 'ray') {
    c.fin.rayLoan = true;
    earn(state, TUNING.rayLoan, 'income');
    founder.changeRelationship(state, 'ray', -5);
    toast(state, `Ray wires ${money(TUNING.rayLoan)} without a word. Then one word: "Careful."`, 'good');
  } else if (option.id === 'personal') {
    const want = Math.max(-c.cash + weekOfMoney(state) * 4, 0);
    const amount = Math.min(state.founder.cash, Math.round(num(action.amount, want)) || want);
    if (!(amount > 0) || !founder.spendPersonal(state, amount)) return fail('Your own account cannot cover that.');
    earn(state, amount, 'income');
    toast(state, `You put ${money(amount)} of your own money into ${c.name}.`, 'info');
  } else if (option.id === 'bridge') {
    if (c.public) {
      funding.sellNewShares(state, Math.max(0, -c.cash) + weekOfMoney(state) * TUNING.bridgeWeeks);
    } else {
      c.fin.bridges += 1;
      funding.bridgeRound(state, weekOfMoney(state) * TUNING.bridgeWeeks);
    }
  } else if (option.id === 'layoffs') {
    team.layoff(state, 0.34);
  } else if (option.id === 'sell') {
    return funding.sellCompany(state, { price: Math.round(valuation(state) * TUNING.fireSale), buyer: 'a bargain hunter' });
  }
  if (c.cash >= 0 && c.fin.insolvency) {
    c.fin.insolvency = null;
    dismiss(state, 'finance/rescue');
    happen(state, 'insolvency.rescued', { option: option.id });
  }
  return ok({ option: option.id });
}

export const actions = {
  /** `finance/setSalary { salary }`: the founder's yearly pay, from the company. */
  'finance/setSalary': setSalary,
  /** `finance/rescue { option, amount? }`: 'ray' | 'bridge' | 'personal' | 'layoffs' | 'sell' while out of cash. */
  'finance/rescue': rescue,
};

export const choiceHandlers = {
  /** The "out of cash" modal: a rescue option id, or 'wait'. */
  'finance/rescue': (state, modal, choiceId) => (choiceId === 'wait' ? ok() : rescue(state, { option: choiceId })),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    // The stage-up moment: sign the lease at the next HQ once its gate is passed. No deposit, no energy (G.6).
    id: 'finance/lease',
    group: 'company',
    where: (state, v) => v.hq === state.company.stage + 1,
    describe: (state, v) => {
      const gate = stageGate(state);
      return {
        label: v.id === 'singularity-site' ? 'Open the lab' : 'Sign the lease',
        hint: gate.ready
          ? `Move ${state.company.name} here and become a ${gate.name} company. Rent ${money(gate.rent)} a week, the first month free${gate.capacity ? `, room for ${gate.capacity}` : ''}.`
          : `Needed first: ${gate.text}.`,
        cost: { energy: 0, cash: 0 },
        enabled: gate.ready,
        reason: gate.ready ? undefined : `Not yet: ${gate.text}.`,
        tone: 'good',
        badge: gate.ready ? 'Ready' : `${Math.round(gate.progress * 100)}%`,
      };
    },
    run: (state) => {
      if (!stageGate(state).ready) return fail('The gate for this stage is not passed yet.');
      return ok({ stage: advanceStage(state) });
    },
  },
  {
    id: 'finance/wire',
    group: 'company',
    where: (state, v) => v.type === 'bank',
    describe: (state) => {
      const own = Math.floor(state.founder.cash);
      return {
        label: 'Wire your own money to the company',
        hint: `You have ${money(own)} of your own.`,
        cost: { energy: 0, cash: 0 },
        enabled: own >= TUNING.wireMin,
        reason: own >= TUNING.wireMin ? undefined : 'Your own account is nearly empty.',
        tone: 'neutral',
        options: TUNING.wire.map((share) => ({ id: String(share), label: money(Math.floor(own * share)), enabled: Math.floor(own * share) >= 1 })),
      };
    },
    run: (state, v, payload) => {
      const share = TUNING.wire.find((x) => String(x) === String(payload.option)) ?? TUNING.wire[0];
      const amount = Math.floor(state.founder.cash * share);
      if (!(amount >= 1) || !founder.spendPersonal(state, amount)) return fail('Your own account cannot cover that.');
      earn(state, amount, 'income');
      toast(state, `You wired ${money(amount)} of your own money to ${state.company.name}.`, 'info');
      return ok({ amount });
    },
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['stage.ready', 'stage.up', 'insolvency.started', 'insolvency.rescued'];

/** `setup(state, stage)`: the HQ, the bank balance and the mark of a company at this stage. */
export function setup(state, stage) {
  const c = state.company;
  const def = STAGES[stage - 1];
  c.stage = stage;
  c.hq = def.hq;
  if (!c.hqs.includes(def.hq)) c.hqs.push(def.hq);
  for (let s = 2; s <= stage; s++) c.stats.gateReached[s] ??= state.week;
  c.stats.stageWeeks[stage - 1] ??= state.week;
  if (!state.sandbox) c.cash = Math.max(c.cash, TUNING.setup.cash[stage - 1]);
  c.fin.gateTold = stage;
  c.fin.insolvency = null;
  markValuation(state, Math.max(c.fin.valuation, TUNING.setup.valuation[stage - 1]));
}

/** Things the HUD should flag. */
export function alerts(state) {
  const c = state.company;
  if (!c) return [];
  const out = [];
  const runway = runwayWeeks(state);
  if (c.fin.insolvency) out.push({ id: 'finance.insolvent', tone: 'bad', text: `Out of cash: ${duration(c.fin.insolvency.weeksLeft)} to find money.`, app: 'money' });
  else if (c.stage >= 2 && runway < TUNING.runwayWarning) out.push({ id: 'finance.runway', tone: 'warn', text: `${Math.max(0, Math.floor(runway))} weeks of runway left.`, app: 'money' });
  const gate = stageGate(state);
  if (gate.ready) out.push({ id: 'finance.gate', tone: 'good', text: `${gate.name} is within reach: sign the lease at ${venue(gate.venue).name}.`, venue: gate.venue });
  if (team.teamSize(state) > hqCapacity(state)) out.push({ id: 'finance.crowded', tone: 'warn', text: 'The office is over capacity. Morale suffers.', app: 'team' });
  return out;
}

export const selectors = {
  /** The rescue options while out of cash: `[{ id, label, hint, tone, enabled, reason? }]` (ids: RESCUE_OPTIONS). Empty without a company. */
  rescueOptions: (state) => (state.company ? rescueOptions(state) : []),
  /**
   * The Money app in one call: `{ cash, valuation, burnPerWeek, revenuePerWeek, netPerWeek, runwayWeeks, costs,
   * ledger (last week's books by category, plus net), history: [{ week, cash, valuation, revenue, costs, net }],
   * insolvency: { weeksLeft, since } | null, salary, salaryMax, rent: { hq, facilities, freeUntil } }`. Null without a company.
   */
  moneyView(state) {
    const c = state.company;
    if (!c) return null;
    return {
      cash: c.cash,
      valuation: valuation(state),
      burnPerWeek: burnPerWeek(state),
      revenuePerWeek: revenuePerWeek(state),
      netPerWeek: netPerWeek(state),
      runwayWeeks: runwayWeeks(state),
      costs: costs(state),
      ledger: { ...c.fin.ledger },
      history: c.fin.history.map((row) => ({ ...row })),
      insolvency: c.fin.insolvency ? { ...c.fin.insolvency } : null,
      salary: state.founder.salary,
      salaryMax: TUNING.salaryMax,
      rent: { hq: rentPerWeek(state), facilities: ops.rentPerWeek(state), freeUntil: c.fin.rentFreeUntil },
    };
  },
};

function botLease(state, api) {
  const gate = stageGate(state);
  if (gate.ready) api.go(gate.venue, 'finance/lease');
}

export const bot = {
  competent(state, api) {
    const c = state.company;
    if (c.stage >= 3 && state.founder.salary !== 150_000 && runwayWeeks(state) > 30) api.act({ type: 'finance/setSalary', salary: 150_000 });
    botLease(state, api);
  },
  reckless(state, api) {
    const c = state.company;
    if (c.stage >= 3 && state.founder.salary !== 900_000 && runwayWeeks(state) > 30) api.act({ type: 'finance/setSalary', salary: 900_000 });
    botLease(state, api);
  },
  bootstrap(state, api) {
    // Nobody else's money: move only when the profit pays the new rent twice over.
    const gate = stageGate(state);
    if (gate.ready && netPerWeek(state) > gate.rent * 2 && state.company.cash > gate.rent * 12) botLease(state, api);
  },
  /** Answers to this system's modals: `answers[handler](state, modal, policy) → choice id`. */
  answers: {
    'finance/rescue': (state, modal, policy) => {
      const open = modal.choices.filter((ch) => !ch.disabled).map((ch) => ch.id);
      const order = policy === 'passive' ? ['wait'] : policy === 'reckless' ? ['bridge', 'ray', 'personal', 'wait'] : state.company.public ? ['bridge', 'personal', 'layoffs', 'wait'] : ['ray', 'personal', 'bridge', 'layoffs', 'wait'];
      return order.find((x) => open.includes(x)) ?? open[0];
    },
  },
};
