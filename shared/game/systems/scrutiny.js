// The Scrutiny meter (0..100, five named levels) and the three reputation
// tracks. Shady moves raise scrutiny with a cause; it falls by fixing the
// cause, paying, apologising or lying low.

import { SCRUTINY_LEVELS, REP_TRACKS, SCRUTINY_RESPONSES, CAPS } from '../constants.js';
import { industry } from '../data/industries.js';
import { clamp, round, happen, toast, fail, ok, chance, capEnd } from '../kit.js';
import { startDuel } from '../duel.js';
import { money } from '../format.js';
import * as finance from './finance.js';
import * as market from './market.js';
import * as funding from './funding.js';
import * as founder from './founder.js';

export const id = 'scrutiny';

export const TUNING = {
  /** Points the meter falls per week on its own, and while lying low. */
  decay: 0.5,
  layLowDecay: 1.6,
  layLowWeeks: 8,
  /** What each known cause is called. Unknown causes show their id. */
  causes: {
    fakeMetrics: 'Inflated metrics',
    soldData: 'Sold user data',
    poaching: 'Aggressive poaching',
    unsafeRelease: 'Unsafe AI release',
    astroturf: 'Astroturfing',
    incident: 'Lab incident',
    bluff: 'Bluffed in a negotiation',
    priceWar: 'Predatory pricing',
    layoffs: 'Mass layoffs',
    duel: 'Underhanded tactics',
    acquisition: 'Buying a competitor',
    lobbying: 'Lobbying',
    other: 'Sharp practice',
  },
  /** Nobody investigates a garage (G.3): the meter only moves from this stage. */
  fromStage: 2,
  /** Chance per week and per level (from level 2) that something unpleasant happens. */
  consequenceChance: 0.05,
  fineWeeks: 1.5, // a fine, in weeks of the company's money
  respond: {
    fix: { costWeeks: 2 },
    fine: { costWeeks: 3, drop: 22 },
    apologise: { drop: 12, hype: -6, rep: 1, cooldown: 12 },
  },
  rep: { start: 40, driftTo: 50, drift: 0.05 },
  /** Retaining counsel at a law firm. */
  legal: { costWeeks: 2, scrutiny: -10 },
  /** Fighting it out in court (a boss duel). */
  court: { energy: 25, minLevel: 2, win: { pass: -18, strong: -28, legendary: -45 }, loseFineWeeks: 2 },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  state.company.scrutiny = { value: 0, level: 0, causes: [], layLowWeeks: 0, apologyWeek: -99 };
  state.company.rep = Object.fromEntries(REP_TRACKS.map((t) => [t, TUNING.rep.start]));
}

export function migrate(state) {
  const c = state.company;
  if (!c) return;
  c.scrutiny ??= { value: 0, level: 0, causes: [], layLowWeeks: 0, apologyWeek: -99 };
  c.scrutiny.apologyWeek ??= -99;
  c.rep ??= Object.fromEntries(REP_TRACKS.map((t) => [t, TUNING.rep.start]));
}

function levelOf(value) {
  let found = SCRUTINY_LEVELS[0];
  for (const l of SCRUTINY_LEVELS) if (value >= l.min) found = l;
  return found;
}

/** Recompute the level after the meter moved; announce changes. */
function settle(state) {
  const s = state.company.scrutiny;
  const before = s.level;
  const now = levelOf(s.value);
  s.level = now.level;
  if (now.level > before) {
    happen(state, 'scrutiny.level', { level: now.level, levelName: now.name, from: before });
    toast(state, `Scrutiny: ${now.name}.`, 'bad');
    if (now.level >= 3) funding.changeConfidence(state, -4 * (now.level - 2));
  } else if (now.level < before && now.level === 0) {
    happen(state, 'scrutiny.cleared', {});
  }
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const c = state.company;
  const s = c.scrutiny;
  const laying = s.layLowWeeks > 0;
  if (laying) s.layLowWeeks -= 1;
  if (s.value > 0) {
    s.value = round(clamp(s.value - (laying ? TUNING.layLowDecay : TUNING.decay), 0, 100), 1);
    // Causes fade with the meter: the oldest shrink first.
    let fade = laying ? TUNING.layLowDecay : TUNING.decay;
    for (const cause of s.causes) {
      const cut = Math.min(cause.amount, fade);
      cause.amount = round(cause.amount - cut, 1);
      fade -= cut;
      if (fade <= 0) break;
    }
    s.causes = s.causes.filter((cause) => cause.amount > 0);
    settle(state);
  }
  if (s.level >= 2 && chance(state, TUNING.consequenceChance * s.level)) consequence(state);
  for (const track of REP_TRACKS) c.rep[track] = round(c.rep[track] + (TUNING.rep.driftTo - c.rep[track]) * TUNING.rep.drift * 0.1, 2);
}

/** Something a watched company has to live with, worse at higher levels. */
function consequence(state) {
  const level = state.company.scrutiny.level;
  if (level >= 4) {
    const fine = Math.round(finance.weekOfMoney(state) * TUNING.fineWeeks * (level - 2));
    finance.spend(state, fine, 'fines', { force: true });
    changeRep(state, 'industry', -3);
    happen(state, 'scrutiny.fine', { amount: fine });
    toast(state, `Regulators fine the company ${money(fine)}.`, 'bad');
  } else if (level === 3) {
    market.addCustomers(state, -Math.round(state.company.market.customers * 0.02));
    changeRep(state, 'public', -3);
    happen(state, 'scrutiny.story', {});
    toast(state, 'An investigative story runs. Some customers leave.', 'bad');
  } else {
    changeRep(state, 'public', -1.5);
    market.addHype(state, -3);
    happen(state, 'scrutiny.story', {});
    toast(state, 'A journalist is asking around about you.', 'warn');
  }
}

// ---------------------------------------------------------------- readers ---

/** The current level: `{ level: 0..5, id, name, min }`. */
export function level(state) {
  return SCRUTINY_LEVELS[state.company?.scrutiny?.level ?? 0];
}

/** A reputation track, 0..100. */
export function rep(state, track) {
  return state.company?.rep?.[track] ?? TUNING.rep.start;
}

/** How much scrutiny slows deals and funding: 1 (clean) down to 0.6 (crackdown). */
export function friction(state) {
  return 1 - 0.08 * (state.company?.scrutiny?.level ?? 0);
}

export function isLayingLow(state) {
  return (state.company?.scrutiny?.layLowWeeks ?? 0) > 0;
}

/** The label of a cause id. */
export function causeLabel(causeId) {
  return TUNING.causes[causeId] ?? causeId;
}

// --------------------------------------------------------------- mutators ---

/**
 * Raise (or with a negative `n`, lower) the meter. Regulated industries feel it more.
 * @param {string} [cause] cause id (see TUNING.causes); recorded so the player can fix it later
 */
export function addScrutiny(state, n, cause = 'other') {
  const c = state.company;
  n = Number(n);
  if (!c || !Number.isFinite(n) || !n) return;
  if (n > 0 && c.stage < TUNING.fromStage) return;
  const s = c.scrutiny;
  const amount = n > 0 ? round(n * industry(c.industry).regulation, 1) : n;
  s.value = round(clamp(s.value + amount, 0, 100), 1);
  if (amount > 0) {
    const known = s.causes.find((x) => x.id === cause);
    if (known) {
      known.amount = round(known.amount + amount, 1);
      known.week = state.week;
    } else {
      s.causes.push({ id: cause, label: causeLabel(cause), amount, week: state.week });
      capEnd(s.causes, CAPS.causes);
    }
  }
  settle(state);
}

/** Change a reputation track ('industry' | 'employer' | 'public') by `d` points. */
export function changeRep(state, track, d) {
  const rep = state.company?.rep;
  if (!rep || !REP_TRACKS.includes(track) || !Number.isFinite(Number(d))) return;
  rep[track] = round(clamp(rep[track] + d, 0, 100), 2);
}

// ---------------------------------------------------------------- actions ---

function respond(state, action) {
  const c = state.company;
  const s = c.scrutiny;
  const R = TUNING.respond;
  if (typeof action.option !== 'string' || !SCRUTINY_RESPONSES.includes(action.option)) return fail('That is not a way to answer scrutiny.');
  if (s.value <= 0) return fail('Nobody is looking at you. Keep it that way.');
  if (action.option === 'fix') {
    const cause = s.causes.find((x) => x.id === action.cause) ?? s.causes[0];
    if (!cause) return fail('There is no specific cause left to fix. Time will do the rest.');
    const cost = Math.round(finance.weekOfMoney(state) * R.fix.costWeeks);
    if (!finance.spend(state, cost, 'legal')) return fail(`Fixing "${cause.label}" properly costs ${money(cost)}.`);
    s.value = round(clamp(s.value - cause.amount, 0, 100), 1);
    s.causes = s.causes.filter((x) => x !== cause);
    changeRep(state, 'industry', 1);
    toast(state, `Fixed: ${cause.label}.`, 'good');
  } else if (action.option === 'fine') {
    const cost = Math.round(finance.weekOfMoney(state) * R.fine.costWeeks);
    if (!finance.spend(state, cost, 'fines')) return fail(`The settlement costs ${money(cost)}.`);
    addScrutiny(state, -R.fine.drop);
  } else if (action.option === 'apologise') {
    if (state.week - s.apologyWeek < R.apologise.cooldown) return fail('You apologised recently. Another one would sound like a habit.');
    s.apologyWeek = state.week;
    addScrutiny(state, -R.apologise.drop);
    market.addHype(state, R.apologise.hype);
    changeRep(state, 'public', R.apologise.rep);
  } else {
    if (s.layLowWeeks > 0) return fail('You are already lying low.');
    s.layLowWeeks = TUNING.layLowWeeks;
    toast(state, `Lying low for ${TUNING.layLowWeeks} weeks: marketing is muted, the meter falls faster.`, 'info');
  }
  settle(state);
  happen(state, 'scrutiny.responded', { option: action.option });
  return ok({ option: action.option, value: s.value });
}

export const actions = {
  /** `scrutiny/respond { option, cause? }`: 'fix' (a cause), 'fine' (pay), 'apologise', 'layLow' → `{ option, value }`. */
  'scrutiny/respond': respond,
};

// ------------------------------------------------------------------ duels ---

export const duelHandlers = {
  /** A day in court: winning takes a lot off the meter, losing costs a fine. */
  'scrutiny/court': (state, duel, result) => {
    const C = TUNING.court;
    if (result.grade === 'fail') {
      const fine = Math.round(finance.weekOfMoney(state) * C.loseFineWeeks);
      finance.spend(state, fine, 'fines', { force: true });
      happen(state, 'scrutiny.fine', { amount: fine });
      return { text: `The judge is unmoved. The company is fined ${money(fine)}.` };
    }
    addScrutiny(state, C.win[result.grade]);
    founder.gainXp(state, 'grit', 6);
    return { text: 'The judge finds most of it without merit. The pressure eases.' };
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'scrutiny/legal',
    group: 'company',
    where: (state, v) => v.type === 'law',
    describe: (state) => {
      const cost = Math.round(finance.weekOfMoney(state) * TUNING.legal.costWeeks);
      const watched = state.company.scrutiny.value > 0;
      return {
        label: 'Retain counsel',
        hint: `Lawyers make problems smaller. ${money(cost)}.`,
        cost: { energy: 0, cash: cost },
        enabled: watched,
        reason: watched ? undefined : 'Nobody is looking at you. Keep it that way.',
        tone: 'neutral',
        gain: { text: 'Less scrutiny' },
      };
    },
    run: (state) => {
      addScrutiny(state, TUNING.legal.scrutiny);
      return ok({ value: state.company.scrutiny.value });
    },
  },
  {
    id: 'scrutiny/court',
    group: 'civic',
    where: (state, v) => v.type === 'court',
    describe: (state) => {
      const C = TUNING.court;
      const open = state.company.scrutiny.level >= C.minLevel;
      return {
        label: 'Fight it in court',
        hint: 'Stand in front of a judge and argue that you did nothing wrong. Never delegated.',
        cost: { energy: C.energy, cash: 0 },
        enabled: open,
        reason: open ? undefined : 'There is no case against you.',
        tone: 'warn',
      };
    },
    run: (state, v) =>
      startDuel(state, {
        kind: 'court',
        handler: 'scrutiny/court',
        title: 'The hearing',
        venue: v.id,
        length: 'boss',
        call: false,
        opponent: { id: 'judge', name: 'Judge Abernathy-Okoro', role: 'Bay County Courthouse', portrait: 4, known: ['team'],
          tastes: { growth: 0.2, revenue: 0.6, pmf: 1, hype: 0.1, team: 1.4, vision: 0.8 }, toughness: clamp(4 + state.company.scrutiny.level, 4, 9) },
        stakes: 'The case against the company',
        context: {},
      }),
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['scrutiny.level', 'scrutiny.cleared', 'scrutiny.fine', 'scrutiny.story', 'scrutiny.responded'];

/** `setup(state, stage)`: a company that got this far has some reputation. */
export function setup(state, stage) {
  const c = state.company;
  for (const track of REP_TRACKS) c.rep[track] = Math.max(c.rep[track], Math.min(70, TUNING.rep.start + stage * 4));
}

/** Things the HUD should flag. */
export function alerts(state) {
  const s = state.company?.scrutiny;
  if (!s || s.level < 2) return [];
  return [{ id: 'scrutiny.level', tone: s.level >= 4 ? 'bad' : 'warn', text: `Scrutiny: ${level(state).name}.`, app: 'boardroom' }];
}

export const selectors = {
  /**
   * The scrutiny panel: `{ value, level, id, name, causes: [{ id, label, amount, week }], layingLow, reps: { industry, employer, public },
   * responses: [{ id, label, cost, enabled, reason? }] }`. Null without a company.
   */
  scrutinyView(state) {
    const c = state.company;
    if (!c) return null;
    const s = c.scrutiny;
    const R = TUNING.respond;
    const week = finance.weekOfMoney(state);
    const quiet = s.value <= 0 ? 'Nobody is looking at you.' : undefined;
    const row = (id, label, cost, reason) => ({ id, label, cost, enabled: !reason, reason });
    const apologised = state.week - s.apologyWeek < R.apologise.cooldown;
    return {
      value: s.value,
      ...level(state),
      causes: s.causes.map((x) => ({ ...x })),
      layingLow: s.layLowWeeks,
      reps: { ...c.rep },
      responses: [
        row('fix', 'Fix the cause', Math.round(week * R.fix.costWeeks), quiet ?? (s.causes.length ? undefined : 'No specific cause is left.')),
        row('fine', 'Settle and pay', Math.round(week * R.fine.costWeeks), quiet),
        row('apologise', 'Apologise in public', 0, quiet ?? (apologised ? 'You apologised recently.' : undefined)),
        row('layLow', 'Lie low', 0, quiet ?? (s.layLowWeeks > 0 ? 'You are already lying low.' : undefined)),
      ],
    };
  },
};

export const bot = {
  competent(state, api) {
    if (state.company.scrutiny.level < 2) return;
    for (const option of ['fix', 'apologise', 'layLow']) if (api.act({ type: 'scrutiny/respond', option }).ok !== false) break;
  },
};
