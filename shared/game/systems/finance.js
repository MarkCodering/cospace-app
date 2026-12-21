// Money: the weekly profit and loss, cash, the valuation mark, insolvency and
// its rescues, the headquarters and rent, and the stage gates.

import { STAGES, MAX_STAGE, GATES, WEEKS_PER_YEAR, SANDBOX_CASH, RESCUE_OPTIONS, CAPS } from '../constants.js';
import { venue, hqVenue } from '../data/venues.js';
import { district } from '../data/districts.js';
import { industry } from '../data/industries.js';
import { clamp, round, happen, toast, raise, dismiss, show, celebrate, world, emit, fail, ok, num, peak, capEnd } from '../kit.js';
import { money, duration } from '../format.js';
import * as economy from './economy.js';
import * as market from './market.js';
import * as team from './team.js';
import * as founder from './founder.js';
import * as funding from './funding.js';
import * as lab from './lab.js';
import * as product from './product.js';
import * as story from './story.js';

export const id = 'finance';

export const TUNING = {
  /** Base rent per week of the HQ of each stage, before the district and the economy. */
  rent: [100, 800, 2500, 15_000, 60_000, 200_000, 500_000],
  /** Weeks of the new rent paid up front when a lease is signed. */
  leaseDeposit: 4,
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
  /** Facilities for businesses that make physical things: each adds this many customers of capacity. */
  facility: { costWeeks: 8, capacity: 25_000, baseCapacity: 2000, capexFrom: 0.5 },
};

/** Ledger lines: money in … */
export const INCOME = ['revenue', 'funding', 'income'];
/** … and money out. Unknown categories are booked under 'other'. */
export const COSTS = ['cogs', 'payroll', 'rent', 'marketing', 'compute', 'salary', 'activity', 'legal', 'fines', 'other'];
const emptyWeek = () => Object.fromEntries([...INCOME, ...COSTS].map((c) => [c, 0]));

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  const c = state.company;
  c.stage = 1;
  c.hq = 'home';
  c.hqs = ['home'];
  c.cash = state.sandbox ? SANDBOX_CASH : c.cash;
  c.ops = { capacity: TUNING.facility.baseCapacity, facilities: [] };
  c.fin = {
    insolvency: null,
    rayLoan: false,
    bridges: 0,
    valuation: TUNING.valuation.floor,
    gateTold: 1,
    week: emptyWeek(),
    ledger: { ...emptyWeek(), net: 0 },
    history: [],
  };
}

export function migrate(state) {
  const c = state.company;
  if (!c) return;
  c.ops ??= { capacity: TUNING.facility.baseCapacity, facilities: [] };
  c.fin ??= { insolvency: null, rayLoan: false, bridges: 0, valuation: TUNING.valuation.floor, gateTold: c.stage, week: emptyWeek(), ledger: emptyWeek(), history: [] };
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
  fin.valuation = Math.round(c.public ? target : fin.valuation + (target - fin.valuation) * TUNING.valuation.smoothing);
  peak(state, 'peakValuation', fin.valuation);
  fin.history.push({ week: state.week, cash: Math.round(c.cash), valuation: fin.valuation });
  capEnd(fin.history, CAPS.history);

  insolvency(state);
  announceGate(state);
}

/** Cash below zero starts a countdown; at zero weeks the company is bankrupt. */
function insolvency(state) {
  const c = state.company;
  const fin = c.fin;
  if (state.sandbox) return;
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
    happen(state, 'insolvency.started', {});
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

/** Rent per week of the current HQ: stage base × district × economy and local rent pressure. */
export function rentPerWeek(state, stage = state.company.stage, venueId = state.company.hq) {
  const d = district(venue(venueId)?.district ?? 'garage');
  return Math.round(TUNING.rent[stage - 1] * d.rent * economy.rentMultiplier(state, d.id));
}

/** This week's costs by category (what the next tick will charge). */
export function costs(state) {
  const c = state.company;
  const revenue = revenuePerWeek(state);
  return {
    cogs: Math.round(revenue * (1 - industry(c.industry).margin)),
    payroll: Math.round(team.payrollPerWeek(state)),
    rent: rentPerWeek(state),
    marketing: Math.round(market.marketingSpendPerWeek(state)),
    compute: Math.round(lab.costPerWeek(state)),
    salary: Math.round(state.founder.salary / WEEKS_PER_YEAR),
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

/** Customers the operations can serve (only binding for businesses that make physical things). */
export function opsCapacity(state) {
  const c = state.company;
  if (industry(c.industry).capex < TUNING.facility.capexFrom) return 1e12;
  return c.ops.capacity;
}

/**
 * The gate to the next stage.
 * @returns {{ stage: number|null, name: string, ready: boolean, progress: number, text: string, venue: string|null, deposit: number }}
 *   `stage` is the next stage (null at the top), `progress` 0..1, `text` the gate in words.
 */
export function stageGate(state) {
  const c = state.company;
  const next = c.stage + 1;
  if (next > MAX_STAGE) return { stage: null, name: STAGES[MAX_STAGE - 1].name, ready: false, progress: 1, text: 'The top of the ladder. Only the race is left.', venue: null, deposit: 0 };
  const def = STAGES[next - 1];
  let progress = 0;
  if (next === 2) progress = c.market.customers / GATES.customers;
  else if (next === 3) progress = Math.max(c.raisedTotal / GATES.raised, market.mrr(state) / GATES.mrr);
  else if (next === 4) progress = product.pmf(state) / GATES.pmf;
  else if (next === 5) progress = valuation(state) / GATES.unicorn;
  else if (next === 6) progress = c.public ? 1 : valuation(state) / GATES.titan;
  else if (next === 7) progress = lab.isBuilt(state) ? 1 : lab.buildProgress(state);
  progress = clamp(progress, 0, 1);
  return {
    stage: next,
    name: def.name,
    ready: progress >= 1,
    progress: round(progress, 3),
    text: def.gate,
    venue: def.hq,
    deposit: rentPerWeek(state, next, def.hq) * TUNING.leaseDeposit,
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
  if (!c.hqs.includes(gate.venue)) c.hqs.push(gate.venue);
  economy.addRentPressure(state, venue(gate.venue).district, 0.04 * c.stage);
  const def = STAGES[c.stage - 1];
  happen(state, 'stage.up', { stage: c.stage, stageName: def.name, venue: gate.venue, hqName: venue(gate.venue).name });
  celebrate(state, 'stage', { stage: c.stage });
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

/** Add a facility (factory, warehouse, lab space) at a venue: more operations capacity. */
export function addFacility(state, kind, venueId) {
  const c = state.company;
  c.ops.facilities.push({ id: `fac${c.ops.facilities.length + 1}`, kind, venueId });
  c.ops.capacity += TUNING.facility.capacity * 2 ** c.ops.facilities.length;
  world(state, 'facility', { venue: venueId });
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
  if (!RESCUE_OPTIONS.includes(action.option)) return fail('That is not one of the rescue options.');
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

function moveHq(state, action) {
  const c = state.company;
  const target = venue(action.venue);
  if (!target || !c.hqs.includes(target.id)) return fail('You have never held a lease there.');
  if (target.id === c.hq) return fail('That is already your headquarters.');
  const stage = target.hq;
  if (team.teamSize(state) > (STAGES[stage - 1].capacity ?? Infinity)) return fail(`${target.name} only holds ${STAGES[stage - 1].capacity} people. Your team is bigger than that.`);
  c.hq = target.id;
  world(state, 'hq', { venue: target.id });
  toast(state, `${c.name} now works out of ${target.name}.`, 'info');
  return ok({ venue: target.id });
}

export const actions = {
  /** `finance/setSalary { salary }`: the founder's yearly pay, from the company. */
  'finance/setSalary': setSalary,
  /** `finance/rescue { option, amount? }`: 'ray' | 'bridge' | 'personal' | 'layoffs' | 'sell' while out of cash. */
  'finance/rescue': rescue,
  /** `hq/move { venue }`: work out of an HQ you already held (to save rent, or to come back). */
  'hq/move': moveHq,
};

export const choiceHandlers = {
  /** The "out of cash" modal: a rescue option id, or 'wait'. */
  'finance/rescue': (state, modal, choiceId) => (choiceId === 'wait' ? ok() : rescue(state, { option: choiceId })),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    // The stage-up moment: sign the lease at the next HQ once its gate is passed.
    id: 'finance/lease',
    where: (state, v) => v.hq === state.company.stage + 1,
    describe: (state, v) => {
      const gate = stageGate(state);
      const afford = canAfford(state, gate.deposit);
      return {
        label: v.id === 'singularity-site' ? 'Open the lab' : 'Sign the lease',
        hint: gate.ready ? `Move ${state.company.name} here and become a ${gate.name} company. Deposit: ${money(gate.deposit)}.` : `Needed first: ${gate.text}.`,
        cost: { energy: 0, cash: gate.deposit },
        enabled: gate.ready && afford,
        reason: !gate.ready ? `Not yet: ${gate.text}.` : afford ? undefined : `The deposit is ${money(gate.deposit)}.`,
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
    id: 'finance/facility',
    where: (state, v) => ['factory', 'port'].includes(v.type) || (v.type === 'lab' && v.district === 'oakline'),
    describe: (state, v) => {
      const cost = weekOfMoney(state) * TUNING.facility.costWeeks;
      const needs = industry(state.company.industry).capex >= TUNING.facility.capexFrom;
      const here = state.company.ops.facilities.some((f) => f.venueId === v.id);
      return {
        label: here ? 'Expand production here' : 'Lease production space',
        hint: needs ? `More capacity to serve customers (now ${Math.round(state.company.ops.capacity).toLocaleString('en-US')}). ${money(cost)}.` : 'Your business does not need physical operations.',
        cost: { energy: 5, cash: cost },
        enabled: needs && state.company.stage >= 2,
        reason: !needs ? 'Not needed in your industry.' : state.company.stage < 2 ? 'Get out of the garage first.' : undefined,
        tone: 'neutral',
      };
    },
    run: (state, v) => {
      addFacility(state, v.type, v.id);
      return ok();
    },
  },
];
