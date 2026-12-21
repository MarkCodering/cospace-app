// The city's economy: boom → bubble → crash → recovery, seeded by the city so
// every founder in one city lives through the same cycle. It scales
// valuations, funding appetite, customer spend, salaries and rent.

import { DISTRICTS } from '../data/districts.js';
import { stream, happen, round, clamp } from '../kit.js';

export const id = 'economy';

export const TUNING = {
  /**
   * Phases in order. `weeks`: shortest and longest length. The rest are the multipliers the phase
   * pulls toward. Rubber bands (G.15): funding never below 0.5, valuation never below 0.6.
   */
  phases: {
    boom: { name: 'Boom', weeks: [30, 60], index: 1.15, valuation: 1.2, funding: 1.25, spend: 1.08, salary: 1.08, rent: 1.1, blurb: 'Money is easy and everyone is a genius.' },
    bubble: { name: 'Bubble', weeks: [12, 28], index: 1.45, valuation: 1.6, funding: 1.5, spend: 1.15, salary: 1.2, rent: 1.3, blurb: 'Valuations have left the building. Enjoy it; do not believe it.' },
    crash: { name: 'Crash', weeks: [16, 30], index: 0.6, valuation: 0.6, funding: 0.5, spend: 0.82, salary: 0.9, rent: 0.85, blurb: 'Funding has dried up and valuations are cut. Cash is oxygen.' },
    recovery: { name: 'Recovery', weeks: [20, 40], index: 0.9, valuation: 0.9, funding: 0.85, spend: 0.96, salary: 0.97, rent: 0.95, blurb: 'Careful money is coming back. Good companies get funded again.' },
  },
  order: ['boom', 'bubble', 'crash', 'recovery'],
  /** The first boom of every city: at least this long, so no crash comes before week 96. */
  firstBoom: [84, 110],
  /** Fraction of the gap to the phase's values closed every week (turns are felt over a month or two). */
  drift: 0.18,
  /** Weeks before a turn at which the next phase is announced; a crash is announced three times. */
  warnWeeks: 4,
  crashWarnings: [12, 8, 4],
  /** Rent pressure: added per district by growing companies, fading by this fraction a week. */
  pressureDecay: 0.02,
  pressureMax: 1.6,
  floors: { funding: 0.5, valuation: 0.6 },
};

const KEYS = ['valuation', 'funding', 'spend', 'salary', 'rent'];

/**
 * The cycle of a city as a pure function of its seed and the week: every founder in the city
 * lives through the same phases, whatever they do, and a save can be checked against it.
 * @returns {{ phase: string, next: string, weeksLeft: number, cycle: number }}
 */
export function phaseAt(citySeed, week) {
  let start = 0;
  for (let cycle = 0; cycle < 64; cycle++) {
    const next = stream(citySeed, 'economy', cycle);
    for (let i = 0; i < TUNING.order.length; i++) {
      const phase = TUNING.order[i];
      const [lo, hi] = cycle === 0 && phase === 'boom' ? TUNING.firstBoom : TUNING.phases[phase].weeks;
      const length = lo + Math.floor(next() * (hi - lo + 1));
      if (week < start + length) return { phase, next: TUNING.order[(i + 1) % TUNING.order.length], weeksLeft: start + length - week, cycle };
      start += length;
    }
  }
  return { phase: 'recovery', next: 'boom', weeksLeft: 1, cycle: 64 };
}

/** @param {import('../types.js').GameState} state */
export function init(state, options) {
  const kept = options.carry?.kind === 'again' ? options.carry.economy : null;
  const at = phaseAt(options.citySeed, kept ? options.carry.week ?? 0 : 0);
  state.economy = {
    phase: at.phase,
    next: at.next,
    weeksLeft: at.weeksLeft,
    cycle: at.cycle,
    index: kept?.index ?? 1,
    mult: { valuation: 1, funding: 1, spend: 1, salary: 1, rent: 1, ...(kept?.mult ?? {}) },
    rent: Object.fromEntries(DISTRICTS.map((d) => [d.id, kept?.rent?.[d.id] ?? 1])),
  };
}

/** Founding again happens in the same city in the same decade: the economy goes on. */
export function carry(state, kind) {
  return kind === 'again' ? { economy: state.economy, week: state.week } : {};
}

/** Old saves: make sure every field exists. */
export function migrate(state) {
  const e = state.economy;
  if (!e) return init(state, { citySeed: state.citySeed });
  e.mult ??= { valuation: 1, funding: 1, spend: 1, salary: 1, rent: 1 };
  e.rent ??= {};
  for (const d of DISTRICTS) e.rent[d.id] ??= 1;
  delete e.rng;
  Object.assign(e, phaseAt(state.citySeed, state.week));
}

export const happenings = ['economy.warning', 'economy.phase'];

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const e = state.economy;
  const from = e.phase;
  // The week that is about to start decides the phase.
  Object.assign(e, phaseAt(state.citySeed, state.week + 1));
  if (e.phase !== from) {
    happen(state, 'economy.phase', { phase: e.phase, from, phaseName: TUNING.phases[e.phase].name });
  } else if (e.next === 'crash' ? TUNING.crashWarnings.includes(e.weeksLeft) : e.weeksLeft === TUNING.warnWeeks) {
    happen(state, 'economy.warning', { phase: e.phase, next: e.next, weeksLeft: e.weeksLeft });
  }
  const target = TUNING.phases[e.phase];
  const wobble = (stream(state.citySeed, 'economy-wobble', state.week)() - 0.5) * 0.02;
  e.index = round(e.index + (target.index - e.index) * TUNING.drift + wobble, 4);
  for (const key of KEYS) e.mult[key] = round(Math.max(TUNING.floors[key] ?? 0, e.mult[key] + (target[key] - e.mult[key]) * TUNING.drift), 4);
  for (const d of DISTRICTS) e.rent[d.id] = round(1 + (e.rent[d.id] - 1) * (1 - TUNING.pressureDecay), 4);
}

// ---------------------------------------------------------------- readers ---

/**
 * How the economy scales something right now (1 = neutral).
 * @param {'valuation'|'funding'|'spend'|'salary'|'rent'} what
 */
export function multiplier(state, what) {
  return state.economy?.mult?.[what] ?? 1;
}

/** Rent multiplier of a district: the economy times the local rent pressure. */
export function rentMultiplier(state, districtId) {
  return multiplier(state, 'rent') * (state.economy?.rent?.[districtId] ?? 1);
}

/** The phase for the interface: `{ phase, name, blurb, weeksLeft, next, nextName, turning, index }`. */
export function phaseInfo(state) {
  const e = state.economy;
  const def = TUNING.phases[e.phase];
  return {
    phase: e.phase,
    name: def.name,
    blurb: def.blurb,
    weeksLeft: e.weeksLeft,
    next: e.next,
    nextName: TUNING.phases[e.next].name,
    turning: e.weeksLeft <= TUNING.warnWeeks,
    index: e.index,
  };
}

// --------------------------------------------------------------- mutators ---

/** Companies growing in a district push its rent up (`d` around 0.01..0.1). */
export function addRentPressure(state, districtId, d) {
  const rent = state.economy.rent;
  if (rent[districtId] == null) return;
  rent[districtId] = round(clamp(rent[districtId] + d, 0.8, TUNING.pressureMax), 4);
}
