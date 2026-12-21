// Funding and ownership: investors, pitches and term sheets, the cap table,
// the board and its confidence, the IPO and the share price, acquisition
// offers, selling the company, and the quarters the board keeps score by.

import { ROUNDS, UNLOCKS, CAPS, GATES, GUIDANCE, WEEKS_PER_QUARTER } from '../constants.js';
import { INVESTORS, investorDef, investorsAt, ROUND_LABELS } from '../data/investors.js';
import { rivalDef } from '../data/rivals.js';
import { CHARACTERS } from '../data/people.js';
import { clamp, round, happen, toast, sound, note, raise, dismiss, show, emit, celebrate, fail, ok, num, uid as newId, chance, range, int, capEnd } from '../kit.js';
import { money, share } from '../format.js';
import { startDuel } from '../duel.js';
import * as economy from './economy.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as market from './market.js';
import * as product from './product.js';
import * as team from './team.js';
import * as scrutiny from './scrutiny.js';
import * as story from './story.js';

export const id = 'funding';

export const TUNING = {
  relation: { start: 20, coffee: 10, perCharisma: 0.8, won: 10, lost: -6, declined: -4 },
  coffee: { energy: 8, cash: 20 },
  /** `passWeeks`: the lock-out after a failed pitch (at most eight weeks, G.7). `extensionWeeks`: after this long an investor of the current round will do an extension of it. */
  pitch: { energy: 25, minRelation: 25, passWeeks: 8, gapWeeks: 16, extensionWeeks: 24 },
  /** A coffee by phone: you are introduced, nothing more. */
  callRelation: 2,
  /** Lowest pre-money valuation an investor will write down for each round. */
  preMoneyFloor: { preseed: 1_500_000, seed: 8_000_000, A: 25_000_000, B: 60_000_000, C: 150_000_000, growth: 400_000_000, public: 1_000_000_000 },
  /** The round sells this fraction of the company before the grade and the investor's cheque limits. */
  targetDilution: 0.2,
  maxDilution: 0.3,
  grade: { pass: 1, strong: 1.25, legendary: 1.6 },
  offerWeeks: 6,
  poolTopUp: 0.02,
  poolMax: 0.15,
  cofounder: 0.25,
  bridgeDilution: 0.12,
  board: { start: 70, lowRunway: -4, coupBelow: 20, meetingBelow: 35, afterVote: 60, coupWeeks: 12 },
  /** Quarters (G.9): what each guidance asks for (× the goal's stretch) and what a beat or a miss does to board confidence. */
  quarter: {
    stretch: { sandbag: 0.5, realistic: 1, stretch: 1.6 },
    beat: { sandbag: 2, realistic: 4, stretch: 8 },
    miss: { sandbag: 0, realistic: -4, stretch: -10 },
    cardWeeks: 4,
  },
  /** The cap table lists at most this many holders; the smallest are folded into "Other holders". */
  maxHolders: 24,
  secondary: { maxPct: 0.05, haircut: 0.8, minStage: 4, confidence: -3 },
  /** A listed company's emergency share sale: at most `maxPct` of the company, sold at a discount; the price dips. */
  followOn: { maxPct: 0.04, discount: 0.15, priceDrop: 0.06, confidence: -4 },
  /** The exchange lists companies with GATES.ipoArr of yearly revenue and GATES.ipoQuarters quarters of history. */
  ipo: { float: 0.12, pop: [0.9, 1.3], shares: 1_000_000_000, energy: 25 },
  /** The share price closes this fraction of the gap to fundamentals a week, plus noise. */
  stock: { pull: 0.12, noise: 0.05, beat: 0.08, miss: -0.12 },
  acquisition: { chance: 0.25, premium: [1.2, 1.8], weeks: 6, minStage: 4 },
  demo: { energy: 25, cooldown: 12 },
  /** `setup`: money raised, the round and the outside ownership of a company at the start of each stage. */
  setup: { raised: [0, 0, 2_500_000, 22_000_000, 420_000_000, 1_800_000_000, 1_800_000_000], round: ['none', 'none', 'seed', 'A', 'C', 'public', 'public'], sold: [0, 0, 0.18, 0.34, 0.5, 0.6, 0.6] },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state, options = {}) {
  const kept = options.carry?.investors ?? {};
  state.investors = Object.fromEntries(
    INVESTORS.map((def) => [def.id, { relation: clamp(Math.round(num(kept[def.id], TUNING.relation.start)), 0, 100), met: kept[def.id] != null, known: [], passedUntil: 0, lockedOutBy: null }]),
  );
  state.offers = [];
}

/** Investor relations survive into the next career (New Game+ and founding again alike). */
export function carry(state) {
  return { investors: Object.fromEntries(Object.entries(state.investors).filter(([, v]) => v.met).map(([k, v]) => [k, v.relation])) };
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  const c = state.company;
  c.round = 'none';
  c.lastRound = null;
  c.raisedTotal = 0;
  c.cap = { founder: 1, cofounder: 0, employees: 0, investors: [] };
  c.board = { seats: [{ who: 'founder', name: state.founder.name }], confidence: TUNING.board.start, coup: null, demoWeek: -99, metWeek: -99 };
  c.public = null;
  c.quarter = freshQuarter(state);
}

export function migrate(state) {
  for (const def of INVESTORS) state.investors[def.id] ??= { relation: TUNING.relation.start, met: false, known: [], passedUntil: 0, lockedOutBy: null };
  for (const inv of Object.values(state.investors)) inv.known ??= [];
  state.offers ??= [];
  const c = state.company;
  if (!c) return;
  c.board.coup ??= null;
  c.board.demoWeek ??= -99;
  c.board.metWeek ??= -99;
  c.quarter ??= freshQuarter(state);
}

/** @param {import('../types.js').GameState} state */
export function tick(state, t) {
  const c = state.company;
  const B = TUNING.board;

  // Offers run out.
  for (const offer of [...state.offers]) {
    if (state.week >= offer.expiresWeek) dropOffer(state, offer, 'expired');
  }
  for (const inv of Object.values(state.investors)) {
    if (inv.lockedOutBy && inv.lockedUntil != null && state.week >= inv.lockedUntil) {
      inv.lockedOutBy = null;
      delete inv.lockedUntil;
    }
  }

  // The share price of a public company.
  if (c.public) {
    const S = TUNING.stock;
    const fair = finance.fundamentalValue(state) / c.public.shares;
    let price = c.public.sharePrice + (fair - c.public.sharePrice) * S.pull;
    price *= 1 + range(state, -S.noise, S.noise);
    c.public.sharePrice = round(Math.max(0.01, price), 2);
  }

  // Quarters: a goal card when one starts, a report card when it ends.
  if (t?.quarterStart && c.stage >= 2) openQuarter(state);
  if (t?.quarterEnd && c.stage >= 2) closeQuarter(state, t);
  if (t?.quarterEnd && hasInvestors(state) && finance.runwayWeeks(state) < 8) changeConfidence(state, B.lowRunway, 'Low runway');
  if (c.board.confidence < B.coupBelow && !c.board.coup && !boardControl(state).founderControls && state.mode === 'play') startCoup(state, 'confidence');
  if (c.board.coup && state.week >= c.board.coup.deadlineWeek && state.mode === 'play') {
    // The vote happened without you.
    story.endGame(state, 'ousted', {});
    return;
  }

  // Somebody may want to buy the whole thing.
  if (t?.quarterEnd && c.stage >= TUNING.acquisition.minStage && !state.offers.some((o) => o.kind === 'acquisition') && chance(state, TUNING.acquisition.chance)) {
    const buyer = c.stage >= 5 && chance(state, 0.4) ? 'omnicorp' : 'rex';
    offerAcquisition(state, buyer, range(state, TUNING.acquisition.premium[0], TUNING.acquisition.premium[1]));
  }
}

// ---------------------------------------------------------------- readers ---

/** The founder's share of the company, fraction 0..1. */
export function founderStake(state) {
  return state.company?.cap?.founder ?? 0;
}

export function isPublic(state) {
  return Boolean(state.company?.public);
}

function hasInvestors(state) {
  return state.company.cap.investors.length > 0;
}

/** Who holds the board: `{ seats, founderSeats, investorSeats, founderControls }`. */
export function boardControl(state) {
  const seats = state.company?.board?.seats ?? [];
  const founderSeats = seats.filter((s) => s.who === 'founder' || s.who === 'cofounder').length;
  const investorSeats = seats.filter((s) => s.who !== 'founder' && s.who !== 'cofounder' && s.who !== 'independent').length;
  return { seats: seats.length, founderSeats, investorSeats, founderControls: founderSeats > investorSeats || investorSeats === 0 };
}

/**
 * How strong the company's case is per investor taste, each 0.3..1.5 (1 = solid for its stage).
 * Duels read it as `context.strengths`.
 */
export function attractiveness(state) {
  const c = state.company;
  const scale = market.stageScale(state);
  return {
    growth: round(clamp(0.6 + market.growthRate(state) * 3, 0.3, 1.5), 2),
    revenue: round(clamp(0.4 + market.mrr(state) / (4000 * scale), 0.3, 1.5), 2),
    pmf: round(clamp(0.4 + product.pmf(state) / 70, 0.3, 1.5), 2),
    hype: round(clamp(0.5 + c.market.hype / 60, 0.3, 1.5), 2),
    team: round(clamp(0.6 + team.staffCount(state) / (4 * c.stage) + (c.team.morale - 60) / 100, 0.3, 1.5), 2),
    vision: round(clamp(0.7 + founder.stat(state, 'vision') / 12 + (scrutiny.rep(state, 'industry') - 50) / 100, 0.3, 1.5), 2),
  };
}

/**
 * The round an investor would join next (null when they invest earlier than where the company is).
 * Once the last round is TUNING.pitch.extensionWeeks old, an investor of that round will also do
 * an extension of it, so a company is never left with nobody to pitch.
 */
export function roundFor(state, investorId) {
  const def = investorDef(investorId);
  const c = state.company;
  if (!def || !c) return null;
  const at = ROUNDS.indexOf(c.round);
  const next = def.rounds.find((r) => ROUNDS.indexOf(r) > at && r !== 'public');
  if (next) return next;
  const old = !c.lastRound || state.week - c.lastRound.week >= TUNING.pitch.extensionWeeks;
  return c.round !== 'none' && c.round !== 'public' && old && def.rounds.includes(c.round) ? c.round : null;
}

/** The tastes of an investor the founder has learned (ids of TASTES; coffees and failed pitches reveal them for good). */
export function knownTastes(state, investorId) {
  return [...(state.investors[investorId]?.known ?? [])];
}

/**
 * An investor for the interface: the definition plus the relationship and what is possible now.
 * @returns {object|null} `{ ...def (without `tastes`), known: { taste: weight } (what the founder has learned), relation, met, lockedOutBy, passedUntil, round, canMeet, canPitch, reason }`
 */
export function investorView(state, investorId) {
  const def = investorDef(investorId);
  const inv = state.investors[investorId];
  if (!def || !inv) return null;
  const c = state.company;
  const next = c ? roundFor(state, investorId) : null;
  let reason;
  if (!c) reason = 'You have no company.';
  else if (c.stage < def.minStage) reason = `${def.name} does not meet companies this early.`;
  else if (c.public) reason = 'You are public now. Sell shares on the exchange.';
  else if (inv.lockedOutBy) reason = `${rivalDef(inv.lockedOutBy)?.name ?? 'A rival'} talked them out of meeting you.`;
  const canMeet = !reason;
  if (!reason && !inv.met) reason = 'Have a coffee first. Nobody funds a stranger.';
  else if (!reason && !next) reason = 'They invest earlier than where you are now.';
  else if (!reason && inv.relation < TUNING.pitch.minRelation) reason = 'They barely know you. Another coffee first.';
  else if (!reason && state.week < inv.passedUntil) reason = `They passed. Come back in ${inv.passedUntil - state.week} weeks with new numbers.`;
  else if (!reason && c.lastRound && state.week - c.lastRound.week < TUNING.pitch.gapWeeks) reason = 'You just closed a round. Spend some of it first.';
  else if (!reason && state.offers.some((o) => o.kind === 'termSheet' && o.investor === investorId)) reason = 'Their term sheet is already on your desk.';
  else if (!reason && !c.product.built) reason = 'Build something to show first.';
  return { ...def, tastes: undefined, known: Object.fromEntries(inv.known.map((k) => [k, def.tastes[k]])), relation: inv.relation, met: inv.met, lockedOutBy: inv.lockedOutBy, passedUntil: inv.passedUntil, round: next, canMeet, canPitch: !reason, reason };
}

/** The terms an investor would offer after a pitch graded `grade`. */
export function termsFor(state, investorId, grade) {
  const def = investorDef(investorId);
  const T = TUNING;
  const roundId = roundFor(state, investorId);
  const strengths = attractiveness(state);
  const appeal = Object.entries(def.tastes).reduce((sum, [k, w]) => sum + w * strengths[k], 0) / Object.values(def.tastes).reduce((a, b) => a + b, 0);
  const likes = def.industries.includes(state.company.industry) ? 1.1 : 1;
  const mult = T.grade[grade] * economy.multiplier(state, 'funding') * (0.75 + appeal * 0.35) * likes * scrutiny.friction(state);
  // Priced on what the business is worth today (not on the last round's number), with a floor per round.
  const preMoney = Math.round(Math.max(finance.fundamentalValue(state), T.preMoneyFloor[roundId]) * clamp(mult, 0.4, 2));
  let amount = clamp(preMoney * (T.targetDilution / (1 - T.targetDilution)), def.cheque[0], def.cheque[1]);
  amount = Math.min(amount, preMoney * (T.maxDilution / (1 - T.maxDilution)));
  amount = Math.round(amount / 1000) * 1000;
  const control = grade === 'legendary' ? 'founderFriendly' : 'standard';
  return { round: roundId, amount, preMoney, postMoney: preMoney + amount, dilution: round(amount / (preMoney + amount), 4), boardSeat: def.boardSeat && control === 'standard', control };
}

// --------------------------------------------------------------- mutators ---

/** Change the relationship with one investor, or with `'any'` (a random one who would meet you). */
export function changeInvestorRelation(state, investorId, d) {
  let key = investorId;
  if (investorId === 'any') {
    const open = INVESTORS.filter((def) => !state.company || state.company.stage >= def.minStage);
    key = (open.length ? open[int(state, 0, open.length - 1)] : INVESTORS[0]).id;
  }
  const inv = state.investors[key];
  if (!inv) return null;
  inv.relation = round(clamp(inv.relation + num(d), 0, 100), 1);
  if (d > 0 && investorId === 'any') inv.met = true; // a warm intro counts as a first meeting
  return key;
}

/** Reveal one more taste of an investor, the strongest first (returns its id, or null when all are known). */
export function revealTaste(state, investorId) {
  const inv = state.investors[investorId];
  const def = investorDef(investorId);
  if (!inv || !def) return null;
  const next = Object.entries(def.tastes).sort((a, b) => b[1] - a[1]).map(([k]) => k).find((k) => !inv.known.includes(k));
  if (next) inv.known.push(next);
  return next ?? null;
}

/** A first (or another) meeting: the relationship warms and one taste is revealed for good. `byPhone`: an introduction only. */
export function meetInvestor(state, investorId, byPhone = false) {
  const inv = state.investors[investorId];
  const def = investorDef(investorId);
  if (!inv || !def) return false;
  inv.met = true;
  if (byPhone) changeInvestorRelation(state, investorId, TUNING.callRelation);
  else {
    changeInvestorRelation(state, investorId, TUNING.relation.coffee + founder.stat(state, 'charisma') * TUNING.relation.perCharisma);
    revealTaste(state, investorId);
  }
  happen(state, 'investor.met', { investor: def.name, id: def.id });
  return true;
}

/** Move board confidence in the founder (0..100). `why` (a short label) shows up in `explain(state, 'boardConfidence')`. */
export function changeConfidence(state, d, why) {
  const board = state.company?.board;
  if (!board) return;
  const before = board.confidence;
  board.confidence = round(clamp(board.confidence + num(d), 0, 100), 1);
  if (why && board.confidence !== before) note(state, 'boardConfidence', why, round(board.confidence - before, 1));
}

/** Shrink every holding by `pct` of the company (a new holder takes that slice). */
function dilute(state, pct) {
  const cap = state.company.cap;
  const keep = 1 - pct;
  cap.founder *= keep;
  cap.cofounder *= keep;
  cap.employees *= keep;
  for (const inv of cap.investors) inv.pct *= keep;
}

function tidy(state) {
  const cap = state.company.cap;
  cap.investors = cap.investors.filter((i) => i.pct > 1e-6);
  const total = cap.founder + cap.cofounder + cap.employees + cap.investors.reduce((s, i) => s + i.pct, 0);
  const fix = (n) => round(n / total, 6);
  cap.founder = fix(cap.founder);
  cap.cofounder = fix(cap.cofounder);
  cap.employees = fix(cap.employees);
  for (const inv of cap.investors) inv.pct = fix(inv.pct);
}

function addHolder(state, holderId, name, pct) {
  const cap = state.company.cap;
  dilute(state, pct);
  const known = cap.investors.find((i) => i.id === holderId);
  if (known) known.pct += pct;
  else cap.investors.push({ id: holderId, name, pct });
  // The list stays short: the smallest holders are folded into one line.
  while (cap.investors.length > TUNING.maxHolders) {
    const small = cap.investors.filter((i) => i.id !== 'others').sort((a, b) => a.pct - b.pct)[0];
    cap.investors.splice(cap.investors.indexOf(small), 1);
    const others = cap.investors.find((i) => i.id === 'others');
    if (others) others.pct += small.pct;
    else cap.investors.push({ id: 'others', name: 'Other holders', pct: small.pct });
  }
  tidy(state);
}

/**
 * Give equity away. `who`: 'cofounder' (taken from the founder), 'employees' (everyone is
 * diluted), or `{ id, name }` for an investor (everyone is diluted).
 */
export function grantEquity(state, who, pct) {
  const cap = state.company.cap;
  pct = clamp(num(pct), 0, 0.9);
  if (!pct) return;
  if (who === 'cofounder') {
    const give = Math.min(pct, cap.founder * 0.9);
    cap.founder -= give;
    cap.cofounder += give;
    if (!state.company.board.seats.some((s) => s.who === 'cofounder')) state.company.board.seats.push({ who: 'cofounder', name: CHARACTERS.sam.name });
    tidy(state);
  } else if (who === 'employees') {
    dilute(state, pct);
    cap.employees += pct;
    tidy(state);
  } else if (who && typeof who === 'object') {
    addHolder(state, who.id, who.name, pct);
  }
}

/** A rival talks the venture investors out of meeting you for a while. */
export function lockOut(state, rivalId, weeks) {
  for (const def of INVESTORS) {
    if (def.tier !== 'vc' && def.tier !== 'seed') continue;
    state.investors[def.id].lockedOutBy = rivalId;
    state.investors[def.id].lockedUntil = state.week + weeks;
  }
}

/** The lock-out is over (the conflict ended). */
export function unlock(state, rivalId) {
  for (const inv of Object.values(state.investors)) {
    if (inv.lockedOutBy === rivalId) {
      inv.lockedOutBy = null;
      delete inv.lockedUntil;
    }
  }
}

/** Put an offer on the founder's desk (`kind`: 'termSheet' | 'acquisition'); returns it with its id and `expiresWeek`. */
export function addOffer(state, offer) {
  const full = { id: newId(state, 'off'), expiresWeek: state.week + TUNING.offerWeeks, ...offer };
  state.offers.push(full);
  while (state.offers.length > CAPS.offers) dropOffer(state, state.offers[0], 'expired');
  return full;
}

function dropOffer(state, offer, why) {
  const at = state.offers.indexOf(offer);
  if (at >= 0) state.offers.splice(at, 1);
  if (why === 'expired') happen(state, 'offer.expired', { id: offer.id, kind: offer.kind });
  dismiss(state, (m) => m.data?.offerId === offer.id);
}

/** Start a pitch duel with an investor (the caller has checked that it is allowed). */
export function startPitch(state, investorId, venueId) {
  const def = investorDef(investorId);
  if (!def) return fail('Nobody by that name invests here.');
  return startDuel(state, {
    kind: 'pitch',
    handler: 'funding/pitch',
    title: `Pitching ${def.name}`,
    venue: venueId ?? def.venue,
    length: 'standard',
    opponent: { id: def.id, name: def.name, role: def.firm, portrait: INVESTORS.indexOf(def) + 1, tastes: def.tastes, known: knownTastes(state, def.id), toughness: def.toughness },
    stakes: `${ROUND_LABELS[roundFor(state, investorId)] ?? 'An investment'}`,
    context: { investor: def.id, strengths: attractiveness(state) },
  });
}

/** Close a financing: money in, a new holder on the cap table, maybe a board seat. */
function closeRound(state, offer) {
  const c = state.company;
  const def = investorDef(offer.investor);
  addHolder(state, def.id, `${def.name} (${def.firm})`, offer.dilution);
  if (c.cap.employees < TUNING.poolMax) grantEquity(state, 'employees', TUNING.poolTopUp);
  finance.earn(state, offer.amount, 'funding');
  c.raisedTotal += offer.amount;
  c.round = offer.round;
  c.lastRound = { name: offer.round, postMoney: offer.postMoney, week: state.week };
  finance.markValuation(state, offer.postMoney);
  if (offer.boardSeat && !c.board.seats.some((s) => s.who === def.id)) c.board.seats.push({ who: def.id, name: def.name });
  changeInvestorRelation(state, def.id, TUNING.relation.won);
  changeConfidence(state, 5, 'A round closed');
  sound(state, 'cash-in');
  happen(state, 'round.closed', {
    investor: def.name, investorId: def.id, round: offer.round, amount: offer.amount, amountText: money(offer.amount),
    postMoney: offer.postMoney, postText: money(offer.postMoney),
  });
  celebrate(state, 'round', { round: offer.round });
  toast(state, `${ROUND_LABELS[offer.round]} closed: ${money(offer.amount)} from ${def.name}.`, 'good');
  emit(state, { kind: 'save' });
}

/** Emergency money at harsh terms (the insolvency rescue). */
export function bridgeRound(state, amount) {
  amount = Math.round(num(amount));
  if (!(amount > 0)) return false;
  addHolder(state, 'bridge', 'Bridge lenders', TUNING.bridgeDilution);
  finance.earn(state, amount, 'funding');
  state.company.raisedTotal += amount;
  changeConfidence(state, -5, 'A bridge loan');
  toast(state, `A bridge loan lands: ${money(amount)} for ${share(TUNING.bridgeDilution)} of the company.`, 'warn');
  return true;
}

/**
 * A listed company sells new shares for cash (the insolvency rescue once public): everyone is
 * diluted, the share price dips. Returns the dollars raised (0 when not public).
 */
export function sellNewShares(state, amount) {
  const c = state.company;
  amount = Math.round(num(amount));
  if (!c.public || !(amount > 0)) return 0;
  const F = TUNING.followOn;
  const net = Math.max(1, finance.valuation(state)) * (1 - F.discount);
  const pct = clamp(amount / net, 0, F.maxPct);
  const raised = Math.round(pct * net);
  addHolder(state, 'public', 'Public shareholders', pct);
  finance.earn(state, raised, 'funding');
  c.raisedTotal += raised;
  c.public.sharePrice = round(Math.max(0.01, c.public.sharePrice * (1 - F.priceDrop)), 2);
  changeConfidence(state, F.confidence, 'An emergency share sale');
  toast(state, `${c.name} sold new shares: ${money(raised)} for ${share(pct)} of the company. The price dipped.`, 'warn');
  return raised;
}

/**
 * Move a listed company's share price by `pct` (−0.3 = a 30% drop) at once: a flash crash, a
 * scandal, a blow-out quarter. Nothing happens to a private company. Returns the new price.
 */
export function shockSharePrice(state, pct, reason = 'news') {
  const c = state.company;
  if (!c?.public) return 0;
  const before = c.public.sharePrice;
  c.public.sharePrice = round(Math.max(0.01, before * (1 + clamp(num(pct), -0.95, 5))), 2);
  finance.markValuation(state, c.public.sharePrice * c.public.shares);
  happen(state, 'stock.moved', { pct: round(c.public.sharePrice / before - 1, 4), price: c.public.sharePrice, reason });
  return c.public.sharePrice;
}

/**
 * Sell the whole company: the founder is paid their stake of the price and the company is gone.
 * What comes next (found again, or walk away) is the story's: `story.afterSale`.
 * @param {{ price: number, buyer: string }} deal
 */
export function sellCompany(state, { price, buyer }) {
  price = Math.round(Math.max(0, num(price)));
  const payout = Math.round(price * founderStake(state));
  founder.earnPersonal(state, payout, 'exit');
  happen(state, 'company.sold', { buyer, price, priceText: money(price), payout });
  story.afterSale(state, { buyer, price, payout });
  return ok({ sold: true, payout });
}

/** An acquirer makes an offer for the whole company at `multiple` × the valuation. */
export function offerAcquisition(state, rivalId, multiple = 1.4) {
  const def = rivalDef(rivalId);
  const price = Math.round(finance.valuation(state) * multiple);
  const offer = addOffer(state, { kind: 'acquisition', buyer: rivalId, buyerName: def?.name ?? 'An acquirer', price, expiresWeek: state.week + TUNING.acquisition.weeks });
  happen(state, 'offer.made', { id: offer.id, kind: 'acquisition', from: offer.buyerName, amount: price });
  raise(state, {
    type: 'offer',
    title: `${offer.buyerName} wants to buy you`,
    body: `${def?.founder ?? 'Their lawyer'} slides a number across the table: ${money(price)} for all of ${state.company.name}. Your share would be ${money(price * founderStake(state))}. Selling ends this company; you would walk away rich.`,
    art: 'offer',
    handler: 'funding/acquisition',
    blocking: false,
    expiresWeek: offer.expiresWeek,
    fallback: 'decline',
    data: { offerId: offer.id },
    choices: [
      { id: 'sell', label: 'Sell the company', hint: `${money(price * founderStake(state))} to you. The story ends here.`, tone: 'warn' },
      { id: 'later', label: 'Think about it', hint: 'The offer stays in your Boardroom for a few weeks.' },
      { id: 'decline', label: 'Not for sale', tone: 'good' },
    ],
  });
  return offer;
}

// -------------------------------------------------------------- the board ---

/**
 * The board calls a vote on the founder's job (story beats and bad quarters both lead here).
 * Nothing happens when a vote is already called. `reason`: 'confidence' | 'story' | any label.
 */
export function startCoup(state, reason = 'confidence') {
  const c = state.company;
  if (!c || c.board.coup) return false;
  c.board.coup = { week: state.week, deadlineWeek: state.week + TUNING.board.coupWeeks, reason };
  happen(state, 'coup.started', { reason, deadlineWeek: c.board.coup.deadlineWeek });
  story.startMission(state, 'boardroom-coup');
  raise(state, {
    type: 'story',
    title: 'The board has called a vote',
    body: `The investors on your board have lost confidence. ${CHARACTERS.victoria.name} has called a vote to replace you as CEO. You have ${TUNING.board.coupWeeks} weeks to face them. Lose the vote, or miss it, and you are out.`,
    art: 'board',
    handler: 'funding/coup',
    sticky: true,
    expiresWeek: state.week + 2,
    fallback: 'later',
    choices: [
      { id: 'face', label: 'Face the board now', hint: 'A duel. Win it and you keep your company.', tone: 'warn' },
      { id: 'later', label: 'Prepare first', hint: 'Raise confidence, then call the vote from your HQ.' },
    ],
  });
  return true;
}

function startBoardVote(state) {
  const c = state.company;
  if (!c.board.coup) return fail('Nobody has called a vote.');
  return startDuel(state, {
    kind: 'board',
    handler: 'funding/boardVote',
    title: 'The board vote',
    venue: c.hq,
    length: 'boss',
    call: false,
    opponent: { id: 'board', name: CHARACTERS.victoria.name, role: 'For the board', portrait: 2, known: knownTastes(state, 'hale'),
      tastes: { growth: 1.3, revenue: 1.3, pmf: 1, hype: 0.3, team: 1.2, vision: 1.2 }, toughness: clamp(9 - Math.round(c.board.confidence / 12), 4, 9) },
    stakes: 'Your job',
    context: { strengths: attractiveness(state) },
  });
}

// ----------------------------------------------------------- the quarters ---

function quarterMarks(state) {
  const c = state.company;
  return { mrr: market.mrr(state), customers: c.market.customers, cash: Math.round(c.cash), morale: c.team.morale, valuation: finance.valuation(state), burn: finance.burnPerWeek(state), pmf: product.pmf(state) };
}

function freshQuarter(state) {
  return { index: Math.floor(state.week / WEEKS_PER_QUARTER), goal: null, goals: [], guidance: 'realistic', start: null, history: [] };
}

/**
 * Three goals for the quarter, from the company's stage and situation. A goal is
 * `{ id, label, metric, from, to }`: `metric` is a key of the quarter marks (mrr, customers, cash,
 * morale, valuation, burn, pmf); it is met when the mark moved from `from` to `to` or beyond
 * (`to < from` means "bring it down"). The guidance scales the distance.
 */
function quarterGoals(state) {
  const c = state.company;
  const m = quarterMarks(state);
  const goals = [];
  const add = (id, label, metric, to) => goals.push({ id, label, metric, from: m[metric], to: Math.round(to) });
  if (m.mrr > 0) add('mrr', `Grow MRR to ${money(Math.max(m.mrr * 1.3, m.mrr + 500))}`, 'mrr', Math.max(m.mrr * 1.3, m.mrr + 500));
  else add('customers', 'Win the first 25 customers', 'customers', 25);
  if (m.pmf < GATES.pmf) add('pmf', `Reach product-market fit of ${Math.min(GATES.pmf, Math.ceil((m.pmf + 12) / 5) * 5)}`, 'pmf', Math.min(GATES.pmf, Math.ceil((m.pmf + 12) / 5) * 5));
  else add('customers2', `Reach ${Math.round(m.customers * 1.25)} customers`, 'customers', m.customers * 1.25);
  if (finance.netPerWeek(state) < 0 && c.stage >= 3) add('burn', 'Cut the weekly burn by 20%', 'burn', m.burn * 0.8);
  else if (c.team.morale < 60) add('morale', 'Bring morale back to 65', 'morale', 65);
  else add('valuation', `Lift the valuation to ${money(m.valuation * 1.25)}`, 'valuation', m.valuation * 1.25);
  return goals.slice(0, 3);
}

/** The first week of a quarter: the marks are taken and an inbox card offers three goals. */
function openQuarter(state) {
  const c = state.company;
  const q = c.quarter;
  q.index = Math.floor(state.week / WEEKS_PER_QUARTER);
  q.start = quarterMarks(state);
  q.goals = quarterGoals(state);
  q.goal = q.goals[0] ?? null;
  q.guidance = 'realistic';
  happen(state, 'quarter.started', { index: q.index });
  dismiss(state, 'funding/quarterGoal');
  raise(state, {
    type: 'offer',
    title: 'What is this quarter about?',
    body: 'Pick the goal the board will hold you to. Guidance (sandbag, realistic, stretch) is set in the Boardroom: a stretch goal pays more when you beat it and costs more when you miss.',
    art: 'board',
    handler: 'funding/quarterGoal',
    blocking: false,
    expiresWeek: state.week + TUNING.quarter.cardWeeks,
    fallback: q.goals[0]?.id,
    choices: q.goals.map((g) => ({ id: g.id, label: g.label })),
  });
}

/** What the goal asks for under the chosen guidance. */
function goalTarget(q) {
  const g = q.goal;
  return g.from + (g.to - g.from) * TUNING.quarter.stretch[q.guidance];
}

/** The last week of a quarter: grade it, move the board, tell the player. */
function closeQuarter(state, t) {
  const c = state.company;
  const q = c.quarter;
  if (!q.start || !q.goal) return;
  const Q = TUNING.quarter;
  const now = quarterMarks(state);
  const target = goalTarget(q);
  const down = q.goal.to < q.goal.from;
  const met = down ? now[q.goal.metric] <= target : now[q.goal.metric] >= target;
  const growth = q.start.mrr > 0 ? round((now.mrr - q.start.mrr) / q.start.mrr, 4) : 0;
  const delta = met ? Q.beat[q.guidance] : Q.miss[q.guidance];
  if (hasInvestors(state) || c.public) changeConfidence(state, delta, met ? 'Beat the quarter' : 'Missed the quarter');
  if (c.public) shockSharePrice(state, (met ? TUNING.stock.beat : TUNING.stock.miss) * Q.stretch[q.guidance], 'earnings');
  const row = { index: q.index, week: state.week, goal: q.goal.label, guidance: q.guidance, met, growth, mrr: now.mrr, customers: now.customers, cash: now.cash, morale: now.morale, valuation: now.valuation, confidence: c.board.confidence };
  q.history.push(row);
  capEnd(q.history, CAPS.quarters);
  dismiss(state, 'funding/quarterGoal');
  happen(state, 'quarter.ended', { index: q.index, met, growth, goal: q.goal.label, guidance: q.guidance });
  const lines = [
    `Goal: ${q.goal.label} (${q.guidance}). ${met ? 'Met.' : 'Missed.'}`,
    `MRR ${money(q.start.mrr)} → ${money(now.mrr)}. Customers ${q.start.customers} → ${now.customers}. Cash ${money(now.cash)}. Morale ${Math.round(now.morale)}.`,
  ];
  const yearEnd = Boolean(t?.yearEnd);
  const worried = c.board.confidence < TUNING.board.meetingBelow && state.week - c.board.metWeek >= WEEKS_PER_QUARTER;
  if (yearEnd || worried) {
    // The full board meeting: once a year, or when the board is worried.
    c.board.metWeek = state.week;
    const members = hasInvestors(state) ? c.board.seats.filter((seat) => seat.who !== 'founder').map((seat) => seat.name) : [CHARACTERS.sam.name, CHARACTERS.ray.name];
    const mood = c.board.confidence >= 65 ? 'is pleased' : c.board.confidence >= 40 ? 'has questions' : 'is running out of patience';
    show(state, { type: 'board', title: yearEnd ? 'The board meeting' : 'The board wants a word', body: [...lines, `${members.join(', ') || 'The board'} ${mood}. Confidence: ${Math.round(c.board.confidence)}.`].join('\n'), art: 'board', blocking: true, data: { quarter: row, members } });
  } else {
    show(state, { type: 'quarter', title: `Quarter ${q.index + 1}: the report card`, body: lines.join('\n'), art: 'board', data: { quarter: row } });
  }
}

function setGoal(state, action) {
  const c = state.company;
  const q = c.quarter;
  if (!q.start) return fail('The first quarter has not started yet.');
  const goal = action.goal == null ? q.goal : q.goals.find((g) => g.id === action.goal);
  if (!goal) return fail('That is not one of this quarter\'s goals.');
  const guidance = action.guidance ?? q.guidance;
  if (typeof guidance !== 'string' || !GUIDANCE.includes(guidance)) return fail('Guidance is sandbag, realistic or stretch.');
  if (state.week % WEEKS_PER_QUARTER >= WEEKS_PER_QUARTER / 2 && (goal !== q.goal || guidance !== q.guidance)) return fail('The quarter is half over. The board has written the goal down.');
  q.goal = goal;
  q.guidance = guidance;
  dismiss(state, 'funding/quarterGoal');
  return ok({ goal: goal.id, guidance });
}

// ---------------------------------------------------------------- actions ---

function findOffer(state, offerId, kind) {
  return state.offers.find((o) => o.id === offerId && (!kind || o.kind === kind));
}

function acceptOffer(state, action) {
  const offer = findOffer(state, action.id);
  if (!offer) return fail('That offer is no longer on the table.');
  if (offer.kind === 'termSheet') {
    dropOffer(state, offer, 'accepted');
    closeRound(state, offer);
    return ok({ round: offer.round, amount: offer.amount });
  }
  if (offer.kind === 'acquisition') {
    dropOffer(state, offer, 'accepted');
    return sellCompany(state, { price: offer.price, buyer: offer.buyerName });
  }
  return fail('That is not something you can accept.');
}

function declineOffer(state, action) {
  const offer = findOffer(state, action.id);
  if (!offer) return fail('That offer is no longer on the table.');
  dropOffer(state, offer, 'declined');
  if (offer.kind === 'termSheet') changeInvestorRelation(state, offer.investor, TUNING.relation.declined);
  return ok();
}

function negotiate(state, action) {
  const offer = findOffer(state, action.id, 'termSheet');
  if (!offer) return fail('That term sheet is no longer on the table.');
  if (offer.negotiated) return fail('You already pushed on this one. Take it or leave it.');
  const def = investorDef(offer.investor);
  return startDuel(state, {
    kind: 'negotiate',
    handler: 'funding/negotiate',
    title: `Negotiating with ${def.name}`,
    venue: def.venue,
    length: 'standard',
    opponent: { id: def.id, name: def.name, role: def.firm, portrait: INVESTORS.indexOf(def) + 1, tastes: def.tastes, known: knownTastes(state, def.id), toughness: clamp(def.toughness + 1, 1, 10) },
    stakes: 'Better terms, or no terms',
    context: { offerId: offer.id, strengths: attractiveness(state) },
  });
}

function secondary(state, action) {
  const c = state.company;
  const S = TUNING.secondary;
  const pct = num(action.pct, 0);
  if (c.stage < S.minStage || !c.lastRound) return fail('Nobody buys founder shares this early. Raise a Series A first.');
  if (!(pct > 0 && pct <= S.maxPct)) return fail(`You can sell up to ${share(S.maxPct)} of the company at a time.`);
  if (pct >= c.cap.founder) return fail('You do not own that much.');
  if (c.lastSecondaryWeek != null && state.week - c.lastSecondaryWeek < 24) return fail('You sold shares recently. Investors would read a second sale as an exit.');
  const proceeds = Math.round(finance.valuation(state) * pct * S.haircut);
  c.cap.founder -= pct;
  const known = c.cap.investors.find((i) => i.id === 'secondary');
  if (known) known.pct += pct;
  else c.cap.investors.push({ id: 'secondary', name: 'Secondary buyers', pct });
  tidy(state);
  c.lastSecondaryWeek = state.week;
  founder.earnPersonal(state, proceeds, 'secondary');
  changeConfidence(state, S.confidence, 'You sold shares');
  toast(state, `You sold ${share(pct)} of the company for ${money(proceeds)}. It is yours, not the company's.`, 'good');
  return ok({ proceeds });
}

function ipoCheck(state) {
  const c = state.company;
  if (c.public) return 'You are already public.';
  if (c.stage < UNLOCKS.ipo) return 'The exchange lists unicorns. Reach a $1B valuation first.';
  if (market.mrr(state) * 12 < GATES.ipoArr) return `The exchange wants ${money(GATES.ipoArr)} of yearly revenue before it lists you.`;
  if (c.quarter.history.length < GATES.ipoQuarters) return `The exchange wants ${GATES.ipoQuarters} quarters of history. You have ${c.quarter.history.length}.`;
  if (scrutiny.level(state).level >= 3) return 'No bank will take you public while you are under investigation.';
  return null;
}

function ipo(state) {
  const c = state.company;
  const refusal = ipoCheck(state);
  if (refusal) return fail(refusal);
  const I = TUNING.ipo;
  const value = finance.valuation(state) * range(state, I.pop[0], I.pop[1]) * economy.multiplier(state, 'funding') ** 0.5;
  const sharePrice = round(value / I.shares, 2);
  const raised = Math.round(value * I.float);
  addHolder(state, 'public', 'Public shareholders', I.float);
  c.public = { sharePrice, shares: I.shares, ipoWeek: state.week, ipoPrice: sharePrice };
  c.round = 'public';
  c.raisedTotal += raised;
  c.lastRound = { name: 'public', postMoney: Math.round(value), week: state.week };
  finance.earn(state, raised, 'funding');
  finance.markValuation(state, value);
  if (!c.board.seats.some((s) => s.who === 'independent')) c.board.seats.push({ who: 'independent', name: 'Independent director' });
  for (const offer of state.offers.filter((o) => o.kind === 'termSheet')) dropOffer(state, offer, 'expired');
  changeConfidence(state, 10, 'The IPO');
  sound(state, 'cash-in');
  happen(state, 'company.public', { price: sharePrice, priceText: money(sharePrice, 2), raised });
  celebrate(state, 'ipo', {});
  show(state, { type: 'stage', title: 'DING', body: `${c.name} is public at ${money(sharePrice, 2)} a share. The company raised ${money(raised)}. From now on, every quarter is a report card.`, art: 'exchange' });
  emit(state, { kind: 'save' });
  return ok({ sharePrice, raised });
}

function sellAction(state, action) {
  const offers = state.offers.filter((o) => o.kind === 'acquisition');
  const offer = action.id ? offers.find((o) => o.id === action.id) : offers.sort((a, b) => b.price - a.price)[0];
  if (!offer) return fail('Nobody has made an offer for the company.');
  dropOffer(state, offer, 'accepted');
  return sellCompany(state, { price: offer.price, buyer: offer.buyerName });
}

export const actions = {
  /** `funding/acceptOffer { id }`: a term sheet (closes the round → `{ round, amount }`) or an acquisition offer (sells the company → `{ sold, payout }`). */
  'funding/acceptOffer': acceptOffer,
  /** `funding/declineOffer { id }` */
  'funding/declineOffer': declineOffer,
  /** `funding/negotiate { id }`: push for better terms on a term sheet (a duel; losing it kills the offer). */
  'funding/negotiate': negotiate,
  /** `funding/secondary { pct }`: sell a fraction of the company from your own shares, for personal cash → `{ proceeds }`. */
  'funding/secondary': secondary,
  /** `board/setGoal { goal?, guidance? }`: this quarter's goal (an id of `quarter.goals`) and guidance ('sandbag' | 'realistic' | 'stretch'), in the first half of the quarter → `{ goal, guidance }`. */
  'board/setGoal': setGoal,
  /** `exit/sellCompany { id? }`: accept an acquisition offer (the best one when no id is given) → `{ sold, payout }`. */
  'exit/sellCompany': sellAction,
};

// ------------------------------------------------------------------ duels ---

export const duelHandlers = {
  'funding/pitch': (state, duel, result) => {
    const def = investorDef(duel.context.investor);
    const inv = state.investors[def.id];
    if (result.grade === 'fail') {
      inv.passedUntil = state.week + TUNING.pitch.passWeeks;
      changeInvestorRelation(state, def.id, TUNING.relation.lost);
      // Fail forward (G.7): a failed pitch shows what they care about.
      const taste = revealTaste(state, def.id);
      happen(state, 'pitch.lost', { investor: def.name, investorId: def.id });
      return { text: `"Not for us right now. Let's stay close." ${def.name} will hear you again in ${TUNING.pitch.passWeeks} weeks${taste ? `; next time, lead with ${taste}` : ''}.`, revealed: taste };
    }
    const terms = termsFor(state, def.id, result.grade);
    const offer = addOffer(state, { kind: 'termSheet', investor: def.id, investorName: def.name, grade: result.grade, ...terms });
    happen(state, 'pitch.won', { investor: def.name, investorId: def.id, amount: terms.amount, grade: result.grade });
    happen(state, 'offer.made', { id: offer.id, kind: 'termSheet', from: def.name, amount: terms.amount });
    raiseTermSheet(state, offer);
    return { text: `${def.name} is in: ${money(terms.amount)} at ${money(terms.preMoney)} pre-money.` };
  },
  'funding/negotiate': (state, duel, result) => {
    const offer = findOffer(state, duel.context.offerId, 'termSheet');
    if (!offer) return { text: 'The term sheet expired while you were talking.' };
    const def = investorDef(offer.investor);
    if (result.grade === 'fail') {
      dropOffer(state, offer, 'declined');
      changeInvestorRelation(state, def.id, -10);
      state.investors[def.id].passedUntil = state.week + TUNING.pitch.passWeeks;
      return { text: `${def.name} closes the folder. "I think we are done here." The offer is gone.` };
    }
    const lift = { pass: 1.1, strong: 1.25, legendary: 1.4 }[result.grade];
    offer.negotiated = true;
    offer.preMoney = Math.round(offer.preMoney * lift);
    offer.postMoney = offer.preMoney + offer.amount;
    offer.dilution = round(offer.amount / offer.postMoney, 4);
    if (result.grade === 'legendary') {
      offer.boardSeat = false;
      offer.control = 'founderFriendly';
    }
    raiseTermSheet(state, offer);
    return { text: `Better terms: ${money(offer.amount)} at ${money(offer.preMoney)} pre-money.` };
  },
  'funding/boardVote': (state, duel, result) => {
    const c = state.company;
    if (result.grade === 'fail') {
      story.endGame(state, 'ousted', {});
      return { text: 'The vote goes against you.' };
    }
    c.board.coup = null;
    changeConfidence(state, Math.max(0, TUNING.board.afterVote - c.board.confidence), 'You won the vote');
    happen(state, 'board.voteWon', { grade: result.grade });
    return { text: 'The vote fails. You are still the CEO, and everybody in the room knows it.' };
  },
  'funding/demo': (state, duel, result) => {
    if (result.grade === 'fail') {
      market.addHype(state, -3);
      return { text: 'Polite applause. The investors study their phones.' };
    }
    const lift = { pass: 5, strong: 9, legendary: 14 }[result.grade];
    for (const def of INVESTORS) {
      if (state.company.stage >= def.minStage) {
        changeInvestorRelation(state, def.id, lift);
        state.investors[def.id].met = true;
      }
    }
    market.addHype(state, lift);
    scrutiny.changeRep(state, 'industry', lift / 3);
    return { text: 'The room is yours. Business cards appear from every direction.' };
  },
};

function raiseTermSheet(state, offer) {
  dismiss(state, (m) => m.data?.offerId === offer.id);
  raise(state, {
    type: 'offer',
    title: `Term sheet: ${ROUND_LABELS[offer.round]}`,
    body: `${offer.investorName} offers ${money(offer.amount)} at ${money(offer.preMoney)} pre-money (${share(offer.dilution)} of the company)${offer.boardSeat ? ', with a board seat' : ''}${offer.control === 'founderFriendly' ? ', on founder-friendly terms' : ''}.`,
    art: 'offer',
    handler: 'funding/termSheet',
    blocking: false,
    expiresWeek: offer.expiresWeek,
    fallback: 'later',
    data: { offerId: offer.id },
    choices: [
      { id: 'accept', label: 'Sign', hint: `${money(offer.amount)} in the bank.`, tone: 'good' },
      { id: 'negotiate', label: 'Push for better terms', hint: 'A second duel. It can blow up.', tone: 'warn', disabled: Boolean(offer.negotiated), reason: offer.negotiated ? 'You already pushed once.' : undefined },
      { id: 'decline', label: 'Decline', tone: 'bad' },
      { id: 'later', label: 'Decide later', hint: 'It stays in your Boardroom until it expires.' },
    ],
  });
}

export const choiceHandlers = {
  'funding/termSheet': (state, modal, choiceId) => {
    const offerId = modal.data.offerId;
    if (choiceId === 'accept') return acceptOffer(state, { id: offerId });
    if (choiceId === 'decline') return declineOffer(state, { id: offerId });
    if (choiceId === 'negotiate') return negotiate(state, { id: offerId });
    return ok();
  },
  'funding/acquisition': (state, modal, choiceId) => {
    const offerId = modal.data.offerId;
    if (choiceId === 'sell') return acceptOffer(state, { id: offerId });
    if (choiceId === 'decline') {
      const offer = findOffer(state, offerId);
      if (offer) dropOffer(state, offer, 'declined');
    }
    return ok();
  },
  'funding/coup': (state, modal, choiceId) => (choiceId === 'face' ? startBoardVote(state) : ok()),
  'funding/quarterGoal': (state, modal, choiceId) => setGoal(state, { goal: choiceId }),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'funding/coffee',
    group: 'meet',
    where: (state, v) => investorsAt(v.id).length > 0,
    describe: (state, v) => {
      const views = investorsAt(v.id).map((def) => investorView(state, def.id));
      return {
        label: 'Have a coffee with an investor',
        hint: 'No pitch, no deck. They get to know you; next time they will listen.',
        cost: { energy: TUNING.coffee.energy, cash: TUNING.coffee.cash },
        enabled: views.some((x) => x.canMeet),
        reason: views.find((x) => !x.canMeet)?.reason,
        tone: 'neutral',
        options: views.map((x) => ({ id: x.id, label: x.name, hint: `${x.firm}. ${x.quirk}`, enabled: x.canMeet, reason: x.canMeet ? undefined : x.reason })),
      };
    },
    run: (state, v, payload, env) => {
      const views = investorsAt(v.id).map((def) => investorView(state, def.id));
      const view = views.find((x) => x.id === payload.option) ?? views.find((x) => x.canMeet);
      if (!view || !view.canMeet) return fail(view?.reason ?? 'Nobody here will meet you yet.');
      meetInvestor(state, view.id, Boolean(env?.call));
      toast(state, `${env?.call ? 'A call' : 'Coffee'} with ${view.name}. ${view.quirk}`, 'info');
      return ok({ investor: view.id, relation: state.investors[view.id].relation });
    },
  },
  {
    id: 'funding/pitch',
    group: 'deal',
    where: (state, v) => investorsAt(v.id).length > 0,
    describe: (state, v) => {
      const views = investorsAt(v.id).map((def) => investorView(state, def.id));
      return {
        label: 'Pitch for investment',
        hint: 'A duel. Win it and a term sheet follows.',
        cost: { energy: TUNING.pitch.energy, cash: 0 },
        enabled: views.some((x) => x.canPitch),
        reason: views.find((x) => !x.canPitch)?.reason,
        tone: 'good',
        options: views.map((x) => ({ id: x.id, label: x.name, hint: x.round ? `${ROUND_LABELS[x.round]}: ${money(x.cheque[0])} to ${money(x.cheque[1])}` : x.firm, enabled: x.canPitch, reason: x.canPitch ? undefined : x.reason })),
      };
    },
    run: (state, v, payload) => {
      const views = investorsAt(v.id).map((def) => investorView(state, def.id));
      const view = views.find((x) => x.id === payload.option) ?? views.find((x) => x.canPitch);
      if (!view || !view.canPitch) return fail(view?.reason ?? 'Nobody here will hear a pitch right now.');
      return startPitch(state, view.id, v.id);
    },
  },
  {
    id: 'funding/demoDay',
    group: 'deal',
    call: false,
    where: (state, v) => v.id === 'demo-dome',
    describe: (state) => {
      const c = state.company;
      let reason;
      if (c.stage < 2) reason = 'Demo day is for companies out of the garage.';
      else if (!c.product.built) reason = 'There is nothing to demo.';
      else if (state.week - c.board.demoWeek < TUNING.demo.cooldown) reason = 'The next demo day is a few weeks off.';
      return { label: 'Pitch at demo day', hint: 'Every investor in the bay in one room. Win the crowd and they all know your name.', cost: { energy: TUNING.demo.energy, cash: 0 }, enabled: !reason, reason, tone: 'good' };
    },
    run: (state, v) => {
      state.company.board.demoWeek = state.week;
      return startDuel(state, {
        kind: 'demo',
        handler: 'funding/demo',
        title: 'Demo day at the Dome',
        venue: v.id,
        length: 'standard',
        opponent: { id: 'crowd', name: 'The crowd', role: 'Four hundred investors and one heckler', portrait: 3, known: ['hype', 'vision'], tastes: { growth: 1, revenue: 0.6, pmf: 1.2, hype: 1.6, team: 0.6, vision: 1.4 }, toughness: 5 },
        stakes: 'The room',
        context: { strengths: attractiveness(state) },
      });
    },
  },
  {
    // Going public is only done here, in person (there is no direct action).
    id: 'funding/ipo',
    group: 'company',
    where: (state, v) => v.type === 'exchange',
    describe: (state) => {
      const reason = ipoCheck(state);
      return { label: 'Ring the Bell (IPO)', hint: 'Sell shares to the public. Cash now, a share price forever.', cost: { energy: TUNING.ipo.energy, cash: 0 }, enabled: !reason, reason: reason ?? undefined, tone: 'good' };
    },
    run: (state) => ipo(state),
  },
  {
    id: 'funding/boardVote',
    group: 'company',
    spot: 'board',
    where: (state, v) => v.id === state.company.hq && Boolean(state.company.board.coup),
    describe: () => ({ label: 'Face the board', hint: 'The vote on your job. A duel.', cost: { energy: 0, cash: 0 }, enabled: true, tone: 'warn', badge: 'Vote' }),
    run: (state) => startBoardVote(state),
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['investor.met', 'pitch.won', 'pitch.lost', 'offer.made', 'offer.expired', 'round.closed', 'company.public', 'company.sold', 'stock.moved', 'coup.started', 'board.voteWon', 'quarter.started', 'quarter.ended'];

/** `{ coup: 'reason' }` calls a board vote; `{ sharePrice: -0.2 }` moves a listed company's price by that fraction. */
export const effects = {
  /** `{ coup: 'reason' }` the board calls a vote on the founder (see `startCoup`). */
  coup: (state, reason) => startCoup(state, typeof reason === 'string' ? reason : 'story'),
  /** `{ sharePrice: pct, cause?: 'news' }` move a listed company's share price by a fraction (−0.2 = −20%); nothing while private. */
  sharePrice: (state, pct, effect) => shockSharePrice(state, pct, effect.cause ?? 'news'),
};

/** `setup(state, stage)`: the cap table, the round and the board of a company at this stage. */
export function setup(state, stage) {
  const c = state.company;
  const S = TUNING.setup;
  if (stage >= 2 && c.cap.cofounder === 0) grantEquity(state, 'cofounder', TUNING.cofounder);
  const at = ROUNDS.indexOf(S.round[stage - 1]);
  if (at > ROUNDS.indexOf(c.round) && S.round[stage - 1] !== 'public') {
    const outside = c.cap.investors.reduce((sum, i) => sum + i.pct, 0);
    const more = clamp(S.sold[stage - 1] - outside, 0, 0.5);
    if (more > 0) addHolder(state, stage >= 4 ? 'hale' : 'priya', stage >= 4 ? 'Victoria Hale (Hale Capital)' : 'Priya Raman (First Cheque Club)', more);
    if (c.cap.employees < 0.1) grantEquity(state, 'employees', 0.1 - c.cap.employees);
    c.round = S.round[stage - 1];
    c.raisedTotal = Math.max(c.raisedTotal, S.raised[stage - 1]);
    c.lastRound = { name: c.round, postMoney: Math.round(finance.valuation(state)), week: state.week };
    if (stage >= 4 && !c.board.seats.some((seat) => seat.who === 'hale')) c.board.seats.push({ who: 'hale', name: 'Victoria Hale' });
    for (const id of stage >= 4 ? ['priya', 'hale'] : ['priya']) Object.assign(state.investors[id], { met: true, relation: Math.max(state.investors[id].relation, 60) });
  }
  // Enough quarters on the books for whatever comes next.
  while (stage >= 3 && c.quarter.history.length < Math.min(CAPS.quarters, (stage - 2) * 2)) {
    c.quarter.history.push({ index: c.quarter.history.length, week: state.week, goal: 'Grow', guidance: 'realistic', met: true, growth: 0.2, mrr: market.mrr(state), customers: c.market.customers, cash: Math.round(c.cash), morale: c.team.morale, valuation: finance.valuation(state), confidence: c.board.confidence });
  }
  if (stage >= 6 && !c.public) {
    const value = Math.max(finance.valuation(state), GATES.titan);
    addHolder(state, 'public', 'Public shareholders', TUNING.ipo.float);
    c.public = { sharePrice: round(value / TUNING.ipo.shares, 2), shares: TUNING.ipo.shares, ipoWeek: state.week, ipoPrice: round(value / TUNING.ipo.shares, 2) };
    c.round = 'public';
    c.raisedTotal = Math.max(c.raisedTotal, S.raised[stage - 1]);
    c.lastRound = { name: 'public', postMoney: Math.round(value), week: state.week };
    finance.markValuation(state, value);
    if (!c.board.seats.some((seat) => seat.who === 'independent')) c.board.seats.push({ who: 'independent', name: 'Independent director' });
  }
  c.board.confidence = Math.max(c.board.confidence, TUNING.board.start);
  c.board.coup = null;
  // A quarter in progress with its marks and a goal (no card: the next quarter asks again), and
  // the quarters on the books numbered up to it.
  const q = c.quarter;
  q.index = Math.floor(state.week / WEEKS_PER_QUARTER);
  q.start = quarterMarks(state);
  q.goals = quarterGoals(state);
  q.goal = q.goals[0] ?? null;
  q.history.forEach((row, i) => {
    row.index = q.index - q.history.length + i;
    row.week = Math.max(0, (row.index + 1) * WEEKS_PER_QUARTER - 1);
  });
}

/** Things the HUD should flag. */
export function alerts(state) {
  const c = state.company;
  if (!c) return [];
  const out = [];
  if (c.board.coup) out.push({ id: 'funding.coup', tone: 'bad', text: `The board votes on your job in ${Math.max(0, c.board.coup.deadlineWeek - state.week)} weeks.`, venue: c.hq });
  for (const offer of state.offers) {
    const left = offer.expiresWeek - state.week;
    if (left <= 2) out.push({ id: `offer.${offer.id}`, tone: 'warn', text: `${offer.kind === 'termSheet' ? `${offer.investorName}'s term sheet` : `${offer.buyerName}'s offer`} expires in ${Math.max(0, left)} weeks.`, app: 'inbox' });
  }
  return out;
}

export const selectors = {
  /**
   * The Boardroom in one call: `{ round, roundLabel, raisedTotal, lastRound, cap: { founder, cofounder, employees, investors: [{ id, name, pct }] },
   * board: { seats, confidence, coup, control }, offers: Offer[], public: { sharePrice, shares, ipoWeek, ipoPrice } | null,
   * quarter: { index, weekOfQuarter, goal, goals, guidance, guidanceOptions, target, start, history, canChange },
   * ipo: { ready, reason?, arr, arrNeeded, quarters, quartersNeeded }, secondary: { maxPct, proceedsAtMax, enabled, reason? } }`. Null without a company.
   */
  fundingView(state) {
    const c = state.company;
    if (!c) return null;
    const q = c.quarter;
    const ipoReason = ipoCheck(state);
    const S = TUNING.secondary;
    const secondaryReason = c.stage < S.minStage || !c.lastRound ? 'Raise a Series A first.' : c.lastSecondaryWeek != null && state.week - c.lastSecondaryWeek < 24 ? 'You sold shares recently.' : undefined;
    return {
      round: c.round,
      roundLabel: ROUND_LABELS[c.round],
      raisedTotal: c.raisedTotal,
      lastRound: c.lastRound ? { ...c.lastRound } : null,
      cap: { founder: c.cap.founder, cofounder: c.cap.cofounder, employees: c.cap.employees, investors: c.cap.investors.map((i) => ({ ...i })) },
      board: { seats: c.board.seats.map((seat) => ({ ...seat })), confidence: c.board.confidence, coup: c.board.coup ? { ...c.board.coup } : null, control: boardControl(state) },
      offers: state.offers.map((o) => ({ ...o })),
      public: c.public ? { ...c.public } : null,
      quarter: {
        index: q.index,
        weekOfQuarter: (state.week % WEEKS_PER_QUARTER) + 1,
        goal: q.goal ? { ...q.goal } : null,
        goals: q.goals.map((g) => ({ ...g })),
        guidance: q.guidance,
        guidanceOptions: GUIDANCE,
        target: q.goal ? Math.round(goalTarget(q)) : null,
        start: q.start ? { ...q.start } : null,
        history: q.history.map((row) => ({ ...row })),
        canChange: Boolean(q.start) && state.week % WEEKS_PER_QUARTER < WEEKS_PER_QUARTER / 2,
      },
      ipo: { ready: !ipoReason, reason: ipoReason ?? undefined, arr: market.mrr(state) * 12, arrNeeded: GATES.ipoArr, quarters: q.history.length, quartersNeeded: GATES.ipoQuarters },
      secondary: { maxPct: S.maxPct, proceedsAtMax: Math.round(finance.valuation(state) * Math.min(S.maxPct, c.cap.founder) * S.haircut), enabled: !secondaryReason, reason: secondaryReason },
    };
  },
};

/** Meet investors and pitch them (the bot's fundraising). `eager`: raise whenever somebody will listen. */
function botRaise(state, api, eager) {
  const c = state.company;
  if (c.stage < UNLOCKS.angels || c.public || state.duel) return;
  if (state.offers.some((o) => o.kind === 'termSheet')) return;
  const needsGate = c.stage === 2 && c.raisedTotal < GATES.raised;
  if (!needsGate && !eager && finance.runwayWeeks(state) > 70 && c.stage < 4) return;
  const views = INVESTORS.map((def) => investorView(state, def.id)).filter((v) => v && v.canMeet && v.round);
  views.sort((a, b) => b.cheque[1] - a.cheque[1]);
  const ready = views.find((v) => v.canPitch);
  if (ready && api.go(ready.venue, 'funding/pitch', ready.id).ok !== false) return;
  const stranger = views.find((v) => (!v.met || v.relation < TUNING.pitch.minRelation) && state.week >= v.passedUntil);
  if (stranger) api.go(stranger.venue, 'funding/coffee', stranger.id);
}

function botIpo(state, api) {
  const c = state.company;
  if (c.stage >= UNLOCKS.ipo && !c.public && !ipoCheck(state)) api.go('exchange', 'funding/ipo');
}

export const bot = {
  competent(state, api) {
    for (const offer of state.offers) if (offer.kind === 'termSheet') api.act({ type: 'funding/acceptOffer', id: offer.id });
    botRaise(state, api, false);
    botIpo(state, api);
  },
  reckless(state, api) {
    for (const offer of state.offers) if (offer.kind === 'termSheet') api.act({ type: 'funding/acceptOffer', id: offer.id });
    botRaise(state, api, true);
    botIpo(state, api);
  },
  /** The bootstrap policy never takes a term sheet. */
  bootstrap(state, api) {
    for (const offer of state.offers) if (offer.kind === 'termSheet') api.act({ type: 'funding/declineOffer', id: offer.id });
    botIpo(state, api);
  },
  answers: {
    'funding/termSheet': (state, modal, policy) => {
      const open = modal.choices.filter((ch) => !ch.disabled).map((ch) => ch.id);
      const first = (...ids) => ids.find((x) => open.includes(x)) ?? open[0];
      if (policy === 'passive' || policy === 'bootstrap') return first('decline');
      return policy === 'reckless' ? first('negotiate', 'accept') : first('accept');
    },
    'funding/acquisition': () => 'decline',
    'funding/coup': (state, modal, policy) => (policy === 'passive' ? 'later' : 'face'),
    'funding/quarterGoal': (state, modal) => modal.choices[0].id,
  },
};
