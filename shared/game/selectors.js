// Derived values for the interface, the bot and the tests. Everything here is
// pure (it works on a deep-frozen state): it reads the state and delegates to
// the owning system. The interface should read numbers through these instead
// of digging in the state.
//
// The `selectors` namespace of the barrel is these functions PLUS every
// system's `selectors` export (see all() at the end): a system adds a selector
// by exporting it, never by editing this file. Called without a state (or
// with null), a selector sees an empty game in mode 'create'.

import { STAGES, UNLOCKS, CAPS, MAX_STAGE, METRICS, TRAVEL_MODES } from './constants.js';
import { venue, venueDistance, TRAVEL } from './data/venues.js';
import { BRANDS } from './data/brands.js';
import { round } from './kit.js';
import { PUBLIC_VERSION, PUBLIC_LIMITS, cleanText } from './public.js';
import { table, hooks } from './registry.js';
import { createGame } from './state.js';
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
import * as duel from './duel.js';

import { calendar } from './format.js';

export { calendar };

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
export const netWorth = (state) => round(founderSys.personalWealth(state) + stakeValue(state));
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
 * @returns {{ stage: number|null, name: string, ready: boolean, progress: number, text: string, venue: string|null, venueName: string, rent: number, capacity: number, unlocks: string[], reachedWeek: number|null }}
 *   `stage` is the next stage (null at the top), `progress` 0..1, `text` the gate in words,
 *   `venue` where the lease is signed once `ready` (a gate stays reached once it was reached),
 *   `rent` and `capacity` of the next HQ, `unlocks` what the next stage opens (keys of UNLOCKS).
 */
export function stageProgress(state) {
  if (!has(state)) return { stage: null, name: STAGES[0].name, ready: false, progress: 0, text: '', venue: null, venueName: '', rent: 0, capacity: 0, unlocks: [], reachedWeek: null };
  const gate = finance.stageGate(state);
  return { ...gate, venueName: gate.venue ? venue(gate.venue).name : '' };
}

/**
 * Is a part of the game open yet? `key` is one of the keys of UNLOCKS, or a key a system adds
 * with `export const unlocks = { key: stage | (state) => boolean }`.
 */
export function unlocked(state, key) {
  if (!has(state)) return false;
  const rule = table('unlocks', UNLOCKS, 'constants').get(key)?.value;
  if (typeof rule === 'function') return Boolean(rule(state));
  return state.company.stage >= (rule ?? MAX_STAGE + 1);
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
export const novaTip = (state) => story.novaTip(state);

// ----------------------------------------------------------------- places ---

/** What can be done at a venue now (see systems/venues.js for the shape). `env`: `{ night }`. */
export const activitiesAt = (state, venueId, env) => venues.activitiesAt(state, venueId, env);

/** The duel kinds a duel spec may name (ids of the move decks). */
export const duelKinds = () => duel.kinds();

// ----------------------------------------------------------------- alerts ---

const TONE_ORDER = { bad: 0, warn: 1, good: 2, info: 3 };

/**
 * Things that need attention, most urgent first, for badges and the HUD: every system's
 * `alerts(state)` joined (a system reports what it owns).
 * @returns {{ id: string, tone: 'bad'|'warn'|'good'|'info', text: string, app?: string, venue?: string }[]}
 */
export function alerts(state) {
  if (!has(state) || state.mode !== 'play') return [];
  const out = [];
  for (const { fn } of hooks('alerts')) out.push(...(fn(state) ?? []));
  const waiting = inbox(state).length;
  if (waiting) out.push({ id: 'decisions', tone: 'info', text: `${waiting} decision${waiting === 1 ? '' : 's'} waiting`, app: 'inbox' });
  return out.map((a, i) => [a, i]).sort((x, y) => (TONE_ORDER[x[0].tone] ?? 9) - (TONE_ORDER[y[0].tone] ?? 9) || x[1] - y[1]).map(([a]) => a);
}

// ----------------------------------------------------------------- modals ---

/** The modal that holds the clock right now (the blocking pending modal of the highest priority), or null. */
export function blockingModal(state) {
  let best = null;
  for (const m of state.events?.pending ?? []) if (m.blocking && (!best || m.priority > best.priority)) best = m;
  return best;
}

/** The inbox: pending modals that do not hold the clock, newest first (each has `expiresWeek` and `fallback` when it expires by itself). */
export function inbox(state) {
  return (state.events?.pending ?? []).filter((m) => !m.blocking).reverse();
}

// ---------------------------------------------------------------- explain ---

/**
 * Why a headline number moved in the last tick: up to four `{ label, delta, hint? }`, biggest
 * first. `metric` is one of constants METRICS; the owning systems record these with `kit.note`.
 */
export function explain(state, metric) {
  if (!METRICS.includes(metric)) return [];
  const notes = state.company?.stats?.lastTick?.[metric] ?? [];
  return [...notes].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4).map((n) => ({ ...n }));
}

// ----------------------------------------------------------------- travel ---

/** Metres per game week of the way of travelling `by` (the founder's own car for 'drive' and 'auto'). */
function rangeOf(state, by) {
  if (by === 'drive' || by === 'auto') return founderSys.carInfo(state)?.range ?? TRAVEL.range.cab;
  if (by === 'cab' || by === 'skip') return TRAVEL.range.cab;
  return TRAVEL.range.rail; // rail, and walking home
}

/**
 * How much game time a trip costs, in weeks (a fraction): straight-line metres × TRAVEL.detour /
 * the vehicle's range in metres per week. The same for a real drive, a skipped ride and the bot.
 * `from`, `to`: venue ids; `by`: one of TRAVEL_MODES.
 */
export function travelWeeks(state, from, to, by = 'drive') {
  if (by === 'return' || from === to || !venue(from) || !venue(to)) return 0;
  return round((venueDistance(from, to) * TRAVEL.detour) / rangeOf(state, by), 3);
}

/** What the robotaxi charges for a trip, dollars: a base fare plus so much per km, a little more at later stages. */
export function cabFare(state, from, to) {
  if (from === to || !venue(from) || !venue(to)) return 0;
  const km = (venueDistance(from, to) * TRAVEL.detour) / 1000;
  const scale = 1 + TRAVEL.fare.perStage * ((state.company?.stage ?? 1) - 1);
  return Math.round((TRAVEL.fare.base + TRAVEL.fare.perKm * km) * scale);
}

/**
 * One way of getting from where the founder is to venue `to`:
 * `{ by, label, from, to, metres, weeks, fare, enabled, reason }`. This is exactly what
 * `travel/arrive { venue: to, by }` will charge, or why it will be refused.
 */
export function trip(state, to, by = 'drive') {
  const from = state.location?.at ?? 'home';
  const metres = Math.round(venueDistance(from, to));
  const out = { by, label: TRAVEL.labels[by] ?? by, from, to, metres, weeks: 0, fare: 0, enabled: true, reason: undefined };
  const refuse = (reason) => ({ ...out, enabled: false, reason });
  if (!venue(to)) return refuse('There is no such place in San Venturo Bay.');
  if (!TRAVEL_MODES.includes(by)) return refuse('That is not a way to get around.');
  if (from === to) return out;
  if (by === 'return' || by === 'walk') {
    if (to !== 'home') return refuse('You can only walk back home.');
    if (by === 'walk') out.weeks = travelWeeks(state, from, to, 'walk');
    return out;
  }
  out.weeks = travelWeeks(state, from, to, by);
  if (by === 'auto' && !founderSys.carInfo(state)?.autopilot) return refuse('Your car cannot drive itself.');
  if (by === 'skip' && !state.location?.visited?.[to]) return refuse('You have not been there yet: take the ride once.');
  if (by === 'cab' || by === 'skip') out.fare = cabFare(state, from, to);
  if (by === 'rail') out.fare = TRAVEL.fare.rail;
  if (out.fare > (state.founder?.cash ?? 0)) {
    const what = by === 'rail' ? BRANDS.transit.name : BRANDS.robotaxi.name;
    return refuse(to === 'home' ? `You cannot pay for ${what}. You can always walk home.` : `You cannot pay for ${what} ($${out.fare}).`);
  }
  return out;
}

/** Every way to get to venue `to` from here, for the map: a `trip` per mode that applies (see `trip`). */
export function rides(state, to) {
  const modes = ['drive', 'auto', 'cab', 'rail', 'skip'];
  if (to === 'home') modes.push('walk');
  return modes.map((by) => trip(state, to, by));
}

/** Where the founder is: `{ at, venue, home, visited: string[] }`. */
export function whereabouts(state) {
  const at = state.location?.at ?? 'home';
  return { at, venue: venue(at) ?? null, home: at === 'home', visited: Object.keys(state.location?.visited ?? {}) };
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
  for (const peer of state.peers ?? []) rows.push({ id: `peer:${peer.id}`, name: peer.name, company: peer.biz.company, netWorth: peer.biz.netWorth, kind: 'peer', week: peer.biz.week, netWorthAt: peer.biz.netWorthAt });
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

/** The stored Rich List (see computeRichList for the row shape). */
export const richList = (state) => (state.richList?.length ? state.richList : computeRichList(state));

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
    at: state.location.at,
    ending: state.ending?.id ?? null,
  };
}

// ------------------------------------------------------------ multiplayer ---

/**
 * The public face of the company: a small flat object (well under 1 KB as JSON) that the server
 * relays to the other founders in the city. Null while there is no company. What comes back from
 * the network goes through `sanitizePublic` (public.js).
 * @param {import('./types.js').GameState} state
 * @param {{ away?: string | null }} [where] `away`: a venue id or 'road' when the founder is out (the client knows; default: the sim's location, null at home)
 * @returns {import('./types.js').PublicSnapshot | null}
 */
export function publicSnapshot(state, where = {}) {
  const company = state?.company;
  if (!company) return null;
  const about = state.news.find((item) => item.about !== 'city' && item.source !== 'nova');
  const away = where.away !== undefined ? where.away : state.location.at === 'home' ? null : state.location.at;
  return {
    v: PUBLIC_VERSION,
    company: company.name,
    founder: state.founder.name,
    industry: company.industry,
    color: company.color,
    glyph: company.logo.glyph,
    shape: company.logo.shape,
    stage: company.stage,
    valuation: round(valuation(state)),
    netWorth: round(netWorth(state)),
    mrr: round(mrr(state)),
    week: state.week,
    stageWeeks: [...(company.stats.stageWeeks ?? [])],
    netWorthAt: [...(company.stats.netWorthAt ?? [])].slice(-CAPS.netWorthSamples),
    away: away ?? null,
    hq: company.hq,
    lab: company.lab?.built ? round(company.lab.capability) : null,
    ending: state.ending?.id ?? null,
    headline: cleanText(about?.text ?? `${company.name} is at the ${stageInfo(state).name} stage.`, PUBLIC_LIMITS.headline) ?? '',
    sandbox: Boolean(state.sandbox),
  };
}

// ------------------------------------------------------------- the barrel ---

let merged = null;
let blank = null;

/** An empty game in mode 'create', frozen: what a selector sees when it is called without a state. */
function blankState() {
  if (!blank) {
    blank = createGame({ seed: 1 });
    const freeze = (value) => {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const v of Object.values(value)) freeze(v);
      }
      return value;
    };
    freeze(blank);
  }
  return blank;
}

/**
 * Every selector by name: the functions of this file plus each system's `selectors` export
 * (the same name twice throws). This object is the barrel's `selectors`; it is also the
 * `selectors` handed to data functions and bot steps. Its members are filled in on first use,
 * so the object itself is safe to hold from module load.
 * @returns {Object<string, Function>}
 */
export function all() {
  if (merged) return merged;
  const out = {};
  for (const [name, { value }] of table('selectors', BASE(), 'selectors.js')) {
    if (typeof value !== 'function') throw new Error(`The selector "${name}" is not a function`);
    out[name] = (state, ...args) => value(state ?? blankState(), ...args);
  }
  merged = Object.freeze(out);
  return merged;
}

/** The selectors defined in this file. */
function BASE() {
  return {
    burnPerWeek, revenuePerWeek, netPerWeek, runwayWeeks, costs, mrr, arr, growthRate, valuation, founderStake, canAfford, stakeValue,
    netWorth, personalWealth, pmf, teamSize, hqCapacity, payrollPerWeek, buildPointsPerWeek, features, stageInfo, stageProgress,
    unlocked, scrutinyLevel, economy, investors, boardControl, conflicts, race, energy, objectives, missions, novaTip, activitiesAt,
    alerts, blockingModal, inbox, explain, travelWeeks, cabFare, trip, rides, whereabouts, computeRichList, rank, richList, summary,
    publicSnapshot, calendar, duelKinds,
  };
}

