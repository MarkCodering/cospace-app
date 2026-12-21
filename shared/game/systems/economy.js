// The city's economy: boom → bubble → crash → recovery, seeded by the city so
// every founder in one city lives through the same cycle. It scales
// valuations, funding appetite, customer spend, salaries and rent.

import { DISTRICTS } from '../data/districts.js';
import { makeRng } from '../rng.js';
import { int, range, happen, round, clamp } from '../kit.js';

export const id = 'economy';

export const TUNING = {
  /** Phases in order. `weeks`: shortest and longest length. The rest are the multipliers the phase pulls toward. */
  phases: {
    boom: { name: 'Boom', weeks: [30, 60], index: 1.15, valuation: 1.2, funding: 1.25, spend: 1.08, salary: 1.08, rent: 1.1, blurb: 'Money is easy and everyone is a genius.' },
    bubble: { name: 'Bubble', weeks: [12, 28], index: 1.45, valuation: 1.6, funding: 1.5, spend: 1.15, salary: 1.2, rent: 1.3, blurb: 'Valuations have left the building. Enjoy it; do not believe it.' },
    crash: { name: 'Crash', weeks: [10, 22], index: 0.6, valuation: 0.55, funding: 0.4, spend: 0.82, salary: 0.9, rent: 0.85, blurb: 'Funding has dried up and valuations are cut. Cash is oxygen.' },
    recovery: { name: 'Recovery', weeks: [20, 40], index: 0.9, valuation: 0.9, funding: 0.85, spend: 0.96, salary: 0.97, rent: 0.95, blurb: 'Careful money is coming back. Good companies get funded again.' },
  },
  order: ['boom', 'bubble', 'crash', 'recovery'],
  /** Fraction of the gap to the phase's values closed every week (turns are felt over a month or two). */
  drift: 0.18,
  /** Weeks before a turn at which the next phase is announced. */
  warnWeeks: 4,
  /** Rent pressure: added per district by growing companies, fading by this fraction a week. */
  pressureDecay: 0.02,
  pressureMax: 1.6,
};

const KEYS = ['valuation', 'funding', 'spend', 'salary', 'rent'];

function nextPhase(phase) {
  const at = TUNING.order.indexOf(phase);
  return TUNING.order[(at + 1) % TUNING.order.length];
}

/** @param {import('../types.js').GameState} state */
export function init(state, options) {
  // Its own cursor, seeded by the city: the cycle never depends on what the player does.
  const rng = makeRng(`economy:${options.citySeed}`);
  const phase = TUNING.order[int(rng, 0, 3) === 3 ? 3 : 0]; // most cities start in a boom, some in a recovery
  const def = TUNING.phases[phase];
  state.economy = {
    phase,
    next: nextPhase(phase),
    weeksLeft: int(rng, def.weeks[0], def.weeks[1]),
    index: 1,
    mult: { valuation: 1, funding: 1, spend: 1, salary: 1, rent: 1 },
    rent: Object.fromEntries(DISTRICTS.map((d) => [d.id, 1])),
    rng,
  };
}

/** Old saves: make sure every field exists. */
export function migrate(state) {
  const e = state.economy;
  if (!e) return init(state, { citySeed: state.citySeed });
  e.mult ??= { valuation: 1, funding: 1, spend: 1, salary: 1, rent: 1 };
  e.rent ??= {};
  for (const d of DISTRICTS) e.rent[d.id] ??= 1;
  e.rng ??= makeRng(`economy:${state.citySeed}`);
  e.next ??= nextPhase(e.phase);
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const e = state.economy;
  e.weeksLeft -= 1;
  if (e.weeksLeft === TUNING.warnWeeks) happen(state, 'economy.warning', { phase: e.phase, next: e.next });
  if (e.weeksLeft <= 0) {
    const from = e.phase;
    e.phase = e.next;
    e.next = nextPhase(e.phase);
    const def = TUNING.phases[e.phase];
    e.weeksLeft = int(e.rng, def.weeks[0], def.weeks[1]);
    happen(state, 'economy.phase', { phase: e.phase, from, phaseName: def.name });
  }
  const target = TUNING.phases[e.phase];
  const wobble = range(e.rng, -0.01, 0.01);
  e.index = round(e.index + (target.index - e.index) * TUNING.drift + wobble, 4);
  for (const key of KEYS) e.mult[key] = round(e.mult[key] + (target[key] - e.mult[key]) * TUNING.drift, 4);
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
