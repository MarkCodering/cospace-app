// Funding and ownership: investors, pitches and term sheets, the cap table,
// the board and its confidence, the IPO and the share price, acquisition
// offers, selling the company, and founder-to-founder angel cheques.

import { ROUNDS, UNLOCKS, CAPS, P2P_KINDS } from '../constants.js';
import { INVESTORS, investorDef, investorsAt, ROUND_LABELS } from '../data/investors.js';
import { rivalDef } from '../data/rivals.js';
import { CHARACTERS } from '../data/people.js';
import { clamp, round, happen, toast, raise, show, emit, celebrate, fail, ok, num, id as newId, chance, range, int, capEnd, isText } from '../kit.js';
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
  pitch: { energy: 25, minRelation: 25, passWeeks: 12, gapWeeks: 16 },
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
  shadyScrutiny: 7,
  board: { start: 70, goodQuarter: 4, flatQuarter: -2, badQuarter: -8, lowRunway: -4, drift: 0.5, coupBelow: 20, afterVote: 60, coupWeeks: 12 },
  secondary: { maxPct: 0.05, haircut: 0.8, minStage: 4, confidence: -3 },
  /** A listed company's emergency share sale: at most `maxPct` of the company, sold at a discount; the price dips. */
  followOn: { maxPct: 0.04, discount: 0.15, priceDrop: 0.06, confidence: -4 },
  /** `minArr`: the yearly revenue the exchange wants to see before it lists a company. */
  ipo: { float: 0.12, pop: [0.9, 1.3], shares: 1_000_000_000, energy: 30, minArr: 400_000_000 },
  /** The share price closes this fraction of the gap to fundamentals a week, plus noise. */
  stock: { pull: 0.12, noise: 0.05, beat: 0.08, miss: -0.12 },
  guidance: { cautious: 0.0, steady: 0.04, bold: 0.1 },
  acquisition: { chance: 0.25, premium: [1.2, 1.8], weeks: 6, minStage: 4 },
  p2p: { min: 1000, weeks: 4 },
  demo: { energy: 25, cooldown: 12 },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state, options) {
  const kept = options.carry?.investors ?? {};
  state.investors = Object.fromEntries(
    INVESTORS.map((def) => [def.id, { relation: clamp(Math.round(kept[def.id] ?? TUNING.relation.start), 0, 100), met: kept[def.id] != null, passedUntil: 0, lockedOutBy: null }]),
  );
  state.offers = [];
}

/** Investor relations survive into the next career. */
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
  c.board = { seats: [{ who: 'founder', name: state.founder.name }], confidence: TUNING.board.start, coup: null, demoWeek: -99 };
  c.public = null;
}

export function migrate(state) {
  for (const def of INVESTORS) state.investors[def.id] ??= { relation: TUNING.relation.start, met: false, passedUntil: 0, lockedOutBy: null };
  state.offers ??= [];
  const c = state.company;
  if (!c) return;
  c.board.coup ??= null;
  c.board.demoWeek ??= -99;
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
    if (t.quarterEnd) {
      const growth = c.public.quarterMrr > 0 ? (market.mrr(state) - c.public.quarterMrr) / c.public.quarterMrr : 0;
      const beat = growth >= TUNING.guidance[c.public.guidance];
      price *= 1 + (beat ? S.beat : S.miss) * (c.public.guidance === 'bold' ? 1.5 : c.public.guidance === 'cautious' ? 0.6 : 1);
      changeConfidence(state, beat ? 3 : -6);
      toast(state, beat ? 'Earnings: you beat your guidance. The stock likes it.' : 'Earnings: you missed your guidance. The stock does not like it.', beat ? 'good' : 'bad');
      c.public.quarterMrr = market.mrr(state);
    }
    c.public.sharePrice = round(Math.max(0.01, price), 2);
  }

  // The board keeps score every quarter.
  if (t.quarterEnd && hasInvestors(state)) {
    const growth = market.growthRate(state);
    changeConfidence(state, growth >= 0.05 ? B.goodQuarter : growth < 0 ? B.badQuarter : B.flatQuarter);
    if (finance.runwayWeeks(state) < 8) changeConfidence(state, B.lowRunway);
  }
  if (c.board.confidence < B.coupBelow && !c.board.coup && !boardControl(state).founderControls && state.mode === 'play') startCoup(state);
  if (c.board.coup && state.week >= c.board.coup.deadlineWeek && state.mode === 'play') {
    // The vote happened without you.
    story.endGame(state, 'ousted', {});
    return;
  }

  // Somebody may want to buy the whole thing.
  if (t.quarterEnd && c.stage >= TUNING.acquisition.minStage && !state.offers.some((o) => o.kind === 'acquisition') && chance(state, TUNING.acquisition.chance)) {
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

/** The round an investor would join next (null when they invest earlier than where the company is). */
export function roundFor(state, investorId) {
  const def = investorDef(investorId);
  const at = ROUNDS.indexOf(state.company.round);
  return def?.rounds.find((r) => ROUNDS.indexOf(r) > at && r !== 'public') ?? (def?.rounds.includes('growth') && state.company.round === 'growth' ? 'growth' : null);
}

/**
 * An investor for the interface: the definition plus the relationship and what is possible now.
 * @returns {object|null} `{ ...def, relation, met, lockedOutBy, round, canMeet, canPitch, reason }`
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
  return { ...def, relation: inv.relation, met: inv.met, lockedOutBy: inv.lockedOutBy, passedUntil: inv.passedUntil, round: next, canMeet, canPitch: !reason, reason };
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

/** A first (or another) meeting: the relationship warms. */
export function meetInvestor(state, investorId) {
  const inv = state.investors[investorId];
  const def = investorDef(investorId);
  if (!inv || !def) return false;
  inv.met = true;
  changeInvestorRelation(state, investorId, TUNING.relation.coffee + founder.stat(state, 'charisma') * TUNING.relation.perCharisma);
  happen(state, 'investor.met', { investor: def.name, id: def.id });
  return true;
}

/** Board confidence in the founder, 0..100. */
export function changeConfidence(state, d) {
  const board = state.company?.board;
  if (!board) return;
  board.confidence = round(clamp(board.confidence + num(d), 0, 100), 1);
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

/** Put an offer on the founder's desk (term sheet, acquisition, held peer cheque). */
export function addOffer(state, offer) {
  const full = { id: newId(state, 'off'), expiresWeek: state.week + TUNING.offerWeeks, ...offer };
  state.offers.push(full);
  while (state.offers.length > CAPS.offers) dropOffer(state, state.offers[0], 'expired');
  return full;
}

function dropOffer(state, offer, why) {
  const at = state.offers.indexOf(offer);
  if (at >= 0) state.offers.splice(at, 1);
  if (offer.kind === 'p2pOut' && why !== 'accepted') founder.earnPersonal(state, offer.amount, 'refund');
  const modal = state.events.pending.findIndex((m) => m.data?.offerId === offer.id);
  if (modal >= 0) state.events.pending.splice(modal, 1);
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
    opponent: { id: def.id, name: def.name, role: def.firm, portrait: INVESTORS.indexOf(def) + 1, tastes: def.tastes, toughness: def.toughness, patience: def.patience },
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
  changeConfidence(state, 5);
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
  changeConfidence(state, -5);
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
  changeConfidence(state, F.confidence);
  toast(state, `${c.name} sold new shares: ${money(raised)} for ${share(pct)} of the company. The price dipped.`, 'warn');
  return raised;
}

/**
 * Sell the whole company: the founder is paid their stake of the price, and the career ends
 * with the Walk Away.
 * @param {{ price: number, buyer: string }} deal
 */
export function sellCompany(state, { price, buyer }) {
  const payout = Math.round(Math.max(0, num(price)) * founderStake(state));
  founder.earnPersonal(state, payout, 'exit');
  happen(state, 'company.sold', { buyer, price, priceText: money(price), payout });
  story.endGame(state, 'walkaway', { buyer, price, payout });
  return ok({ sold: true, payout });
}

/** An acquirer makes an offer for the whole company at `multiple` × the valuation. */
export function offerAcquisition(state, rivalId, multiple = 1.4) {
  const def = rivalDef(rivalId);
  const price = Math.round(finance.valuation(state) * multiple);
  const offer = addOffer(state, { kind: 'acquisition', buyer: rivalId, buyerName: def?.name ?? 'An acquirer', price, expiresWeek: state.week + TUNING.acquisition.weeks });
  raise(state, {
    type: 'offer',
    title: `${offer.buyerName} wants to buy you`,
    body: `${def?.founder ?? 'Their lawyer'} slides a number across the table: ${money(price)} for all of ${state.company.name}. Your share would be ${money(price * founderStake(state))}. Selling ends this company; you would walk away rich.`,
    art: 'offer',
    handler: 'funding/acquisition',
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

function startCoup(state) {
  const c = state.company;
  c.board.coup = { week: state.week, deadlineWeek: state.week + TUNING.board.coupWeeks };
  story.startMission(state, 'boardroom-coup');
  raise(state, {
    type: 'board',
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
}

function startBoardVote(state) {
  const c = state.company;
  if (!c.board.coup) return fail('Nobody has called a vote.');
  return startDuel(state, {
    kind: 'board',
    handler: 'funding/boardVote',
    title: 'The board vote',
    venue: c.hq,
    opponent: { id: 'board', name: CHARACTERS.victoria.name, role: 'For the board', portrait: 2,
      tastes: { growth: 1.3, revenue: 1.3, pmf: 1, hype: 0.3, team: 1.2, vision: 1.2 }, toughness: clamp(9 - Math.round(c.board.confidence / 12), 4, 9), patience: 5 },
    stakes: 'Your job',
    context: { strengths: attractiveness(state) },
  });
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
  if (!offer || offer.kind === 'p2pOut') return fail('That offer is no longer on the table.');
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
    opponent: { id: def.id, name: def.name, role: def.firm, portrait: INVESTORS.indexOf(def) + 1, tastes: def.tastes, toughness: clamp(def.toughness + 1, 1, 10), patience: 4 },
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
  changeConfidence(state, S.confidence);
  toast(state, `You sold ${share(pct)} of the company for ${money(proceeds)}. It is yours, not the company's.`, 'good');
  return ok({ proceeds });
}

function ipoCheck(state) {
  const c = state.company;
  if (c.public) return 'You are already public.';
  if (c.stage < UNLOCKS.ipo) return 'The exchange lists unicorns. Reach a $1B valuation first.';
  if (state.location.at !== 'exchange') return 'The Bell is at the San Venturo Stock Exchange.';
  if (market.mrr(state) * 12 < TUNING.ipo.minArr) return `The exchange wants ${money(TUNING.ipo.minArr)} of yearly revenue before it lists you.`;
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
  c.public = { sharePrice, shares: I.shares, guidance: 'steady', ipoWeek: state.week, ipoPrice: sharePrice, quarterMrr: market.mrr(state) };
  c.round = 'public';
  c.raisedTotal += raised;
  c.lastRound = { name: 'public', postMoney: Math.round(value), week: state.week };
  finance.earn(state, raised, 'funding');
  finance.markValuation(state, value);
  if (!c.board.seats.some((s) => s.who === 'independent')) c.board.seats.push({ who: 'independent', name: 'Independent director' });
  for (const offer of state.offers.filter((o) => o.kind === 'termSheet')) dropOffer(state, offer, 'expired');
  changeConfidence(state, 10);
  happen(state, 'company.public', { price: sharePrice, priceText: money(sharePrice, 2), raised });
  celebrate(state, 'ipo', {});
  show(state, { type: 'stage', title: 'DING', body: `${c.name} is public at ${money(sharePrice, 2)} a share. The company raised ${money(raised)}. From now on, every quarter is a report card.`, art: 'exchange' });
  emit(state, { kind: 'save' });
  return ok({ sharePrice, raised });
}

function setGuidance(state, action) {
  const c = state.company;
  if (!c.public) return fail('Only public companies give guidance.');
  if (!(action.guidance in TUNING.guidance)) return fail('Guidance is cautious, steady or bold.');
  c.public.guidance = action.guidance;
  return ok({ guidance: action.guidance });
}

function sellAction(state, action) {
  const offers = state.offers.filter((o) => o.kind === 'acquisition');
  const offer = action.id ? offers.find((o) => o.id === action.id) : offers.sort((a, b) => b.price - a.price)[0];
  if (!offer) return fail('Nobody has made an offer for the company.');
  dropOffer(state, offer, 'accepted');
  return sellCompany(state, { price: offer.price, buyer: offer.buyerName });
}

// ------------------------------------------------ founder-to-founder (E.3) ---

const clean = (value, max = 60) => (typeof value === 'string' ? value.slice(0, max) : '');

function p2pOffer(state, action) {
  const P = TUNING.p2p;
  const amount = Math.round(num(action.amount));
  const peer = state.city.peers.find((p) => p.id === action.to);
  if (!peer) return fail('That founder is not in the city right now.');
  if (!(amount >= P.min)) return fail(`Angel cheques start at ${money(P.min)}.`);
  if (!founder.spendPersonal(state, amount)) return fail('You do not have that much of your own money.');
  const offer = addOffer(state, { kind: 'p2pOut', to: peer.id, name: clean(peer.company, 40), amount, expiresWeek: state.week + P.weeks });
  emit(state, { kind: 'p2p', to: peer.id, msg: { kind: 'invest-offer', offerId: offer.id, amount, founder: clean(state.founder.name, 40), company: clean(state.company?.name ?? '', 40) } });
  toast(state, `Offer sent: ${money(amount)} for a piece of ${peer.company}.`, 'info');
  return ok({ offerId: offer.id });
}

function p2pReceive(state, action) {
  const msg = action.msg;
  const from = clean(action.from, 40);
  if (!from || !msg || typeof msg !== 'object' || !P2P_KINDS.includes(msg.kind)) return fail('That message makes no sense.');
  const amount = Math.round(num(msg.amount));
  const offerId = clean(msg.offerId, 20);
  if (msg.kind === 'invest-offer') {
    const reply = (kind, extra = {}) => emit(state, { kind: 'p2p', to: from, msg: { kind, offerId, ...extra } });
    if (state.mode !== 'play' || !(amount >= TUNING.p2p.min) || amount > 1e12 || state.company.public) {
      reply('invest-decline');
      return ok({ declined: true });
    }
    const pct = round(amount / (finance.valuation(state) + amount), 6);
    const who = isText(msg.founder, 40) ? msg.founder.trim() : 'Another founder';
    raise(state, {
      type: 'offer',
      title: 'A cheque from another founder',
      body: `${who} wants to invest ${money(amount)} of their own money in ${state.company.name} for ${share(pct)} of the company.`,
      art: 'offer',
      handler: 'funding/p2pOffer',
      expiresWeek: state.week + TUNING.p2p.weeks,
      fallback: 'decline',
      data: { from, amount, pct, name: who, offerId },
      choices: [
        { id: 'accept', label: 'Take the money', hint: `${money(amount)} for ${share(pct)}.`, tone: 'good' },
        { id: 'decline', label: 'No, thanks' },
      ],
    });
    return ok();
  }
  const mine = state.offers.find((o) => o.kind === 'p2pOut' && o.id === offerId && o.to === from);
  if (!mine) return fail('That answer matches no offer of yours.');
  if (msg.kind === 'invest-accept') {
    dropOffer(state, mine, 'accepted');
    // The money was set aside when the offer went out; hand it back so the holding can pay for itself.
    founder.earnPersonal(state, mine.amount, 'refund');
    founder.addAngel(state, { name: mine.name || 'A founder in the city', amount: mine.amount, peer: from, pct: clamp(num(msg.pct), 0, 0.5) });
    toast(state, `${mine.name} took your ${money(mine.amount)}. You are on their cap table.`, 'good');
  } else {
    dropOffer(state, mine, 'declined');
    toast(state, `${mine.name} passed on your cheque. The money is back in your account.`, 'info');
  }
  return ok();
}

export const actions = {
  /** `funding/acceptOffer { id }`: a term sheet (closes the round) or an acquisition offer (sells the company). */
  'funding/acceptOffer': acceptOffer,
  /** `funding/declineOffer { id }` */
  'funding/declineOffer': declineOffer,
  /** `funding/negotiate { id }`: push for better terms on a term sheet (a duel; losing it kills the offer). */
  'funding/negotiate': negotiate,
  /** `funding/secondary { pct }`: sell a fraction of the company from your own shares, for personal cash. */
  'funding/secondary': secondary,
  /** `funding/ipo`: ring the Bell (at the exchange, stage 5+). */
  'funding/ipo': ipo,
  /** `funding/guidance { guidance }`: 'cautious' | 'steady' | 'bold' (public companies). */
  'funding/guidance': setGuidance,
  /** `funding/boardVote`: face the board when a vote has been called. */
  'funding/boardVote': (state) => startBoardVote(state),
  /** `exit/sellCompany { id? }`: accept an acquisition offer (the best one when no id is given). */
  'exit/sellCompany': sellAction,
  /** `p2p/offer { to, amount }`: offer another human founder an angel cheque from personal cash. */
  'p2p/offer': p2pOffer,
  /** `p2p/receive { from, msg }`: a message relayed from another founder. */
  'p2p/receive': p2pReceive,
};

// ------------------------------------------------------------------ duels ---

export const duelHandlers = {
  'funding/pitch': (state, duel, result) => {
    const def = investorDef(duel.context.investor);
    const inv = state.investors[def.id];
    if (result.shady) scrutiny.addScrutiny(state, TUNING.shadyScrutiny * result.shady, 'bluff');
    if (result.grade === 'fail') {
      inv.passedUntil = state.week + TUNING.pitch.passWeeks;
      changeInvestorRelation(state, def.id, TUNING.relation.lost);
      happen(state, 'pitch.lost', { investor: def.name, investorId: def.id });
      return { text: `"Not for us right now. Let's stay close." ${def.name} will not take another pitch for ${TUNING.pitch.passWeeks} weeks.` };
    }
    const terms = termsFor(state, def.id, result.grade);
    const offer = addOffer(state, { kind: 'termSheet', investor: def.id, investorName: def.name, grade: result.grade, ...terms });
    happen(state, 'pitch.won', { investor: def.name, investorId: def.id, amount: terms.amount, grade: result.grade });
    raiseTermSheet(state, offer);
    return { text: `${def.name} is in: ${money(terms.amount)} at ${money(terms.preMoney)} pre-money.` };
  },
  'funding/negotiate': (state, duel, result) => {
    const offer = findOffer(state, duel.context.offerId, 'termSheet');
    if (!offer) return { text: 'The term sheet expired while you were talking.' };
    const def = investorDef(offer.investor);
    if (result.shady) scrutiny.addScrutiny(state, TUNING.shadyScrutiny * result.shady, 'bluff');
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
    c.board.confidence = Math.max(c.board.confidence, TUNING.board.afterVote);
    happen(state, 'board.voteWon', { grade: result.grade });
    return { text: 'The vote fails. You are still the CEO, and everybody in the room knows it.' };
  },
  'funding/demo': (state, duel, result) => {
    if (result.shady) scrutiny.addScrutiny(state, TUNING.shadyScrutiny * result.shady, 'bluff');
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
  const old = state.events.pending.findIndex((m) => m.data?.offerId === offer.id);
  if (old >= 0) state.events.pending.splice(old, 1);
  raise(state, {
    type: 'offer',
    title: `Term sheet: ${ROUND_LABELS[offer.round]}`,
    body: `${offer.investorName} offers ${money(offer.amount)} at ${money(offer.preMoney)} pre-money (${share(offer.dilution)} of the company)${offer.boardSeat ? ', with a board seat' : ''}${offer.control === 'founderFriendly' ? ', on founder-friendly terms' : ''}.`,
    art: 'offer',
    handler: 'funding/termSheet',
    expiresWeek: offer.expiresWeek,
    fallback: 'later',
    data: { offerId: offer.id },
    choices: [
      { id: 'accept', label: 'Sign', hint: `${money(offer.amount)} in the bank.`, tone: 'good' },
      { id: 'negotiate', label: 'Push for better terms', hint: 'A second duel. It can blow up.', tone: 'warn', disabled: Boolean(offer.negotiated), reason: 'You already pushed once.' },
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
  'funding/p2pOffer': (state, modal, choiceId) => {
    const { from, amount, pct, name, offerId } = modal.data;
    if (choiceId !== 'accept') {
      emit(state, { kind: 'p2p', to: from, msg: { kind: 'invest-decline', offerId } });
      return ok();
    }
    addHolder(state, `peer:${from}`, name, pct);
    finance.earn(state, amount, 'funding');
    state.company.raisedTotal += amount;
    emit(state, { kind: 'p2p', to: from, msg: { kind: 'invest-accept', offerId, amount, pct, company: clean(state.company.name, 40) } });
    toast(state, `${name} is now on your cap table with ${share(pct)}.`, 'good');
    return ok();
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'funding/coffee',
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
    run: (state, v, payload) => {
      const views = investorsAt(v.id).map((def) => investorView(state, def.id));
      const view = views.find((x) => x.id === payload.option) ?? views.find((x) => x.canMeet);
      if (!view || !view.canMeet) return fail(view?.reason ?? 'Nobody here will meet you yet.');
      meetInvestor(state, view.id);
      toast(state, `Coffee with ${view.name}. ${view.quirk}`, 'info');
      return ok({ investor: view.id, relation: state.investors[view.id].relation });
    },
  },
  {
    id: 'funding/pitch',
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
        opponent: { id: 'crowd', name: 'The crowd', role: 'Four hundred investors and one heckler', portrait: 3, tastes: { growth: 1, revenue: 0.6, pmf: 1.2, hype: 1.6, team: 0.6, vision: 1.4 }, toughness: 5, patience: 4 },
        stakes: 'The room',
        context: { strengths: attractiveness(state) },
      });
    },
  },
  {
    id: 'funding/ipo',
    where: (state, v) => v.type === 'exchange',
    describe: (state) => {
      const reason = ipoCheck(state);
      return { label: 'Ring the Bell (IPO)', hint: 'Sell shares to the public. Cash now, a share price forever.', cost: { energy: TUNING.ipo.energy, cash: 0 }, enabled: !reason, reason: reason ?? undefined, tone: 'good' };
    },
    run: (state) => ipo(state),
  },
  {
    id: 'funding/boardVote',
    where: (state, v) => v.id === state.company.hq && Boolean(state.company.board.coup),
    describe: () => ({ label: 'Face the board', hint: 'The vote on your job. A duel.', cost: { energy: 0, cash: 0 }, enabled: true, tone: 'warn', badge: 'Vote' }),
    run: (state) => startBoardVote(state),
  },
];
