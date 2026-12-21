// Derived values for the interface, the bot and the tests. Everything here is
// pure: it reads the state and delegates to the owning system. The interface
// should read numbers through these instead of digging in the state.

import { STAGES, UNLOCKS, CAPS, MAX_STAGE } from './constants.js';
import { venue } from './data/venues.js';
import { RICH_NPCS } from './data/people.js';
import { INVESTORS } from './data/investors.js';
import * as economySys from './systems/economy.js';
import * as finance from './systems/finance.js';
import * as founderSys from './systems/founder.js';
import * as funding from './systems/funding.js';
import * as market from './systems/market.js';
import * as product from './systems/product.js';
import * as team from './systems/team.js';
import * as scrutiny from './systems/scrutiny.js';
import * as rivals from './systems/rivals.js';
import * as lab from './systems/lab.js';
import * as story from './systems/story.js';
import * as venues from './systems/venues.js';

export { calendar } from './format.js';

const has = (state) => Boolean(state?.company);

// ----------------------------------------------------------------- money ---

/** Everything the company spends in a week, dollars. */
export const burnPerWeek = (state) => (has(state) ? finance.burnPerWeek(state) : 0);
/** Revenue per week, dollars. */
export const revenuePerWeek = (state) => (has(state) ? finance.revenuePerWeek(state) : 0);
/** Revenue minus costs per week (negative while burning). */
export const netPerWeek = (state) => (has(state) ? finance.netPerWeek(state) : 0);
/** Weeks of cash left; `Infinity` means profitable (show "profitable"). */
export const runwayWeeks = (state) => (has(state) ? finance.runwayWeeks(state) : Infinity);
/** This week's costs by category: `{ cogs, payroll, rent, marketing, compute, salary }`. */
export const costs = (state) => (has(state) ? finance.costs(state) : {});
/** Monthly recurring revenue, dollars. */
export const mrr = (state) => (has(state) ? market.mrr(state) : 0);
/** Annual recurring revenue, dollars. */
export const arr = (state) => mrr(state) * 12;
/** MRR growth over the last four weeks, fraction (0.1 = +10%). */
export const growthRate = (state) => (has(state) ? market.growthRate(state) : 0);
/** The company's valuation mark, dollars. */
export const valuation = (state) => (has(state) ? finance.valuation(state) : 0);
/** The founder's share of the company, fraction 0..1. */
export const founderStake = (state) => (has(state) ? funding.founderStake(state) : 0);
/** Can the company pay `amount` right now? */
export const canAfford = (state, amount) => has(state) && finance.canAfford(state, amount);
/** What the founder's shares are worth (nothing once the company is sold or bankrupt). */
export function stakeValue(state) {
  if (!has(state) || state.ending?.id === 'walkaway' || state.ending?.id === 'bankrupt') return 0;
  return Math.round(founderStake(state) * valuation(state));
}
/** Net worth: personal cash + assets + angel holdings + stake × valuation. */
export const netWorth = (state) => founderSys.personalWealth(state) + stakeValue(state);
/** Personal cash plus everything owned outside the company. */
export const personalWealth = (state) => founderSys.personalWealth(state);

// --------------------------------------------------------------- company ---

/** Product-market fit, 0..100. */
export const pmf = (state) => (has(state) ? product.pmf(state) : 0);
/** Everyone at the company, the founder included. */
export const teamSize = (state) => (has(state) ? team.teamSize(state) : 0);
/** How many people the current HQ holds. */
export const hqCapacity = (state) => (has(state) ? finance.hqCapacity(state) : 0);
/** What the team costs per week. */
export const payrollPerWeek = (state) => (has(state) ? team.payrollPerWeek(state) : 0);
/** Build points the team produces per week. */
export const buildPointsPerWeek = (state) => (has(state) ? product.buildPointsPerWeek(state) : 0);
/** The feature tree with levels, revealed desires and what can be built. */
export const features = (state) => (has(state) ? product.featureViews(state) : []);

/** The current stage: the STAGES entry plus the name of its HQ venue. */
export function stageInfo(state) {
  const def = STAGES[(state.company?.stage ?? 1) - 1];
  return { ...def, hqName: venue(state.company?.hq ?? def.hq)?.name ?? '' };
}

/**
 * Progress toward the next stage gate.
 * @returns {{ stage: number|null, name: string, ready: boolean, progress: number, text: string, venue: string|null, venueName: string, deposit: number }}
 *   `stage` is the next stage (null at the top), `progress` 0..1, `text` the gate in words,
 *   `venue` where the lease is signed once `ready`.
 */
export function stageProgress(state) {
  if (!has(state)) return { stage: null, name: STAGES[0].name, ready: false, progress: 0, text: '', venue: null, venueName: '', deposit: 0 };
  const gate = finance.stageGate(state);
  return { ...gate, venueName: gate.venue ? venue(gate.venue).name : '' };
}

/** Is a part of the game open yet? `key` is one of the keys of UNLOCKS. */
export function unlocked(state, key) {
  return has(state) && state.company.stage >= (UNLOCKS[key] ?? MAX_STAGE + 1);
}

/** The scrutiny level: `{ level: 0..5, id, name, min }`. */
export const scrutinyLevel = (state) => scrutiny.level(state);

/** The economy for the interface: `{ phase, name, blurb, weeksLeft, next, nextName, turning, index }`. */
export const economy = (state) => economySys.phaseInfo(state);

/** Every investor with the relationship and what is possible now (see funding.investorView). */
export const investors = (state) => INVESTORS.map((def) => funding.investorView(state, def.id));
/** Who holds the board. */
export const boardControl = (state) => funding.boardControl(state);
/** Conflicts with names, sides and the counters open to the player. */
export const conflicts = (state) => (has(state) ? rivals.conflictViews(state) : []);
/** The Singularity race: `{ you, rivals, leader }`. */
export const race = (state) => lab.raceView(state);
/** Founder energy: `{ value, max }`. */
export const energy = (state) => ({ value: state.founder.energy, max: founderSys.maxEnergy(state) });

// ------------------------------------------------------------------ story ---

/** The active missions and their objectives, for the HUD. */
export const objectives = (state) => story.objectives(state);
/** Every mission with its state. */
export const missions = (state) => story.missionViews(state);
/** Nova's current tip (`{ id, text, app, venue }`) or null before she exists. */
export const novaTip = (state, env) => story.novaTip(state, env);

// ----------------------------------------------------------------- places ---

/** What can be done at a venue now (see systems/venues.js for the shape). `env`: `{ night }`. */
export const activitiesAt = (state, venueId, env) => venues.activitiesAt(state, venueId, env);

// ----------------------------------------------------------------- alerts ---

/**
 * Things that need attention, most urgent first, for badges and the HUD.
 * @returns {{ id: string, tone: 'bad'|'warn'|'good'|'info', text: string, app?: string, venue?: string }[]}
 */
export function alerts(state) {
  if (!has(state) || state.mode !== 'play') return [];
  const c = state.company;
  const out = [];
  if (c.fin.insolvency) out.push({ id: 'insolvent', tone: 'bad', text: `Out of cash: ${c.fin.insolvency.weeksLeft} week${c.fin.insolvency.weeksLeft === 1 ? '' : 's'} to find money`, app: 'money' });
  if (c.board.coup) out.push({ id: 'coup', tone: 'bad', text: 'The board has called a vote on your job', app: 'boardroom', venue: c.hq });
  const runway = runwayWeeks(state);
  if (!c.fin.insolvency && runway < 8) out.push({ id: 'runway', tone: 'warn', text: `Runway: ${Math.floor(runway)} weeks`, app: 'money' });
  if (state.founder.burnoutWeeks > 0) out.push({ id: 'burnout', tone: 'bad', text: `Burned out for ${state.founder.burnoutWeeks} more weeks` });
  else if (state.founder.stress >= 80) out.push({ id: 'stress', tone: 'warn', text: 'Stress is in the red', venue: 'home' });
  if (state.events.pending.length) out.push({ id: 'decisions', tone: 'info', text: `${state.events.pending.length} decision${state.events.pending.length === 1 ? '' : 's'} waiting`, app: 'inbox' });
  const gate = finance.stageGate(state);
  if (gate.ready) out.push({ id: 'gate', tone: 'good', text: `Ready for ${gate.name}: sign the lease at ${venue(gate.venue).name}`, venue: gate.venue });
  for (const x of rivals.conflictViews(state)) if (x.playerDefends) out.push({ id: `conflict:${x.id}`, tone: 'warn', text: `${x.rivalName}: ${x.name}`, app: 'rivals' });
  if (c.scrutiny.level >= 2) out.push({ id: 'scrutiny', tone: 'warn', text: `Scrutiny: ${scrutiny.level(state).name}`, app: 'boardroom' });
  for (const offer of state.offers) {
    if (offer.kind === 'termSheet') out.push({ id: `offer:${offer.id}`, tone: 'good', text: `Term sheet from ${offer.investorName}`, app: 'boardroom' });
    if (offer.kind === 'acquisition') out.push({ id: `offer:${offer.id}`, tone: 'info', text: `${offer.buyerName} wants to buy the company`, app: 'boardroom' });
  }
  if (teamSize(state) > hqCapacity(state)) out.push({ id: 'crowded', tone: 'warn', text: 'The office is over capacity', app: 'team' });
  if (c.product.built && c.product.queue.length === 0) out.push({ id: 'idle', tone: 'info', text: 'Nothing is being built', app: 'product' });
  for (const marker of state.events.located) out.push({ id: `located:${marker.id}`, tone: 'info', text: marker.label, venue: marker.venueId });
  return out;
}

// -------------------------------------------------------------- rich list ---

/** Roughly what the people behind the rivals own of their companies. */
const RIVAL_STAKE = { chase: 0.18, okafor: 0.3, rex: 0.6, kovac: 0.5, omnicorp: 0.01 };

/**
 * The Rich List: the top CAPS.richList of the city's rich, the rivals' founders, other human
 * founders in the city (`kind: 'peer'`) and the player, plus the player's own row when it is
 * further down. Each row: `{ id, name, company, netWorth, kind, rank }`.
 * The engine stores it in `state.richList` after every tick.
 */
export function computeRichList(state) {
  const drift = (state.economy?.index ?? 1) * (1 + state.week * 0.0008);
  const rows = RICH_NPCS.map((npc) => ({ id: npc.id, name: npc.name, company: npc.company, netWorth: Math.round(npc.netWorth * (0.7 + 0.3 * drift)), kind: 'npc' }));
  for (const r of state.rivals ?? []) rows.push({ id: r.id, name: r.founder, company: r.name, netWorth: Math.round(r.valuation * (RIVAL_STAKE[r.id] ?? 0.2)), kind: 'rival' });
  for (const peer of state.city?.peers ?? []) rows.push({ id: `peer:${peer.id}`, name: peer.founder, company: peer.company, netWorth: peer.netWorth, kind: 'peer' });
  rows.push({ id: 'you', name: state.founder.name, company: state.company?.name ?? '', netWorth: netWorth(state), kind: 'you' });
  rows.sort((a, b) => b.netWorth - a.netWorth || (a.id < b.id ? -1 : 1));
  rows.forEach((row, i) => (row.rank = i + 1));
  const top = rows.slice(0, CAPS.richList);
  if (!top.some((row) => row.kind === 'you')) top.push(rows.find((row) => row.kind === 'you'));
  return top;
}

/** The player's place on the Rich List (1 = richest in the city). */
export function rank(state) {
  return (state.richList?.find((row) => row.kind === 'you') ?? computeRichList(state).find((row) => row.kind === 'you')).rank;
}

// ---------------------------------------------------------------- summary ---

/** The handful of numbers the HUD always shows, in one call. */
export function summary(state) {
  const c = state.company;
  return {
    week: state.week,
    mode: state.mode,
    stage: c?.stage ?? 0,
    stageName: stageInfo(state).name,
    cash: c?.cash ?? 0,
    mrr: mrr(state),
    netPerWeek: netPerWeek(state),
    runwayWeeks: runwayWeeks(state),
    valuation: valuation(state),
    netWorth: netWorth(state),
    customers: c?.market.customers ?? 0,
    pmf: pmf(state),
    teamSize: teamSize(state),
    energy: state.founder.energy,
    stress: state.founder.stress,
    scrutiny: scrutiny.level(state).name,
    ending: state.ending?.id ?? null,
  };
}
