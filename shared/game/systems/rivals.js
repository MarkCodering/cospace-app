// Rivals: five competitors who appear as the company grows, grow on their own
// curves and fight the player in conflicts of eight kinds. (Their frontier
// labs — the `lab` field of each rival — belong to systems/lab.js.)

import { CONFLICT_TYPES, UNLOCKS, CAPS } from '../constants.js';
import { RIVALS, rivalDef, CONFLICTS, conflictDef } from '../data/rivals.js';
import { clamp, round, happen, toast, fail, ok, num, uid as newId, chance, int, weighted, capEnd } from '../kit.js';
import { money } from '../format.js';
import * as economy from './economy.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as market from './market.js';
import * as team from './team.js';
import * as funding from './funding.js';
import * as scrutiny from './scrutiny.js';
import * as lab from './lab.js';

export const id = 'rivals';

export const TUNING = {
  /** Weeks between a rival's moves (shorter on higher difficulty). */
  moveGap: [12, 26],
  firstMove: [6, 14],
  maxConflicts: 2,
  /** Interruption budget (G.8): no rival move before this many weeks into stage 3, and this many weeks between rival-started conflicts (stages 3–4 / later). */
  quietWeeks: 8,
  gap: { early: 8, late: 5 },
  /** A rival does not pile on a company with less runway than this (weeks). */
  mercyRunway: 6,
  /** Rubber band (G.15): growth × clamp(base + slope × player valuation / rival valuation, min, max). */
  band: { base: 0.85, slope: 0.3, min: 0.85, max: 1.15 },
  /** A rival this friendly (or allied) does not attack. */
  peaceAt: 40,
  allyAt: 30,
  visit: { energy: 10, relation: 6 },
  weekly: {
    priceWar: { cashWeeks: 0.12 },
    talentPoach: { chance: 0.3 },
    featureRace: { customers: -0.01 },
    prBattle: { hype: -2.5, rep: -0.6 },
    partnershipBlock: { awareness: -1.5, customers: -0.005 },
    hostileAcquisition: { confidence: -2 },
    patentFight: { cashWeeks: 0.15 },
  },
  /** What losing costs the defender when a conflict runs its course. */
  lost: { customers: -0.04, share: 0.02 },
  won: { customers: 0.04, share: -0.03, relation: -12 },
  /** Player attacks: how much a rival's share and lab suffer per week. */
  attack: { share: -0.004, valuation: -0.008, lab: -0.15, scrutiny: 4, relation: -15, odds: 0.55 },
  shareGrowth: 0.002,
  shareMax: 0.35,
  counterStat: 0.02, // odds per point of Grit above 5
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state, options = {}) {
  // Founding again happens in the same city: the rivals carry on where they were.
  const kept = Array.isArray(options.carry?.rivals) ? options.carry.rivals : null;
  state.rivals = RIVALS.map((def) => kept?.find((r) => r.id === def.id) ?? fresh(def));
  state.conflicts = [];
}

/** What survives into the next career: the rivals themselves when founding again in the same city. */
export function carry(state, kind) {
  return kind === 'again' ? { rivals: JSON.parse(JSON.stringify(state.rivals)) } : {};
}

function fresh(def) {
  return {
    id: def.id,
    name: def.name,
    founder: def.founder,
    archetype: def.archetype,
    color: def.color,
    stage: def.appearStage + 1,
    valuation: def.valuation,
    mrr: Math.round(def.valuation / 100),
    share: 0,
    cash: Math.round(def.valuation * 0.05),
    lab: null,
    relation: 0,
    memory: [],
    active: false,
    allied: false,
    appearedWeek: null,
    nextMoveWeek: 0,
    lastAttackWeek: -99,
  };
}

export function migrate(state) {
  state.rivals ??= [];
  for (const def of RIVALS) {
    if (!state.rivals.some((r) => r.id === def.id)) state.rivals.push(fresh(def));
  }
  for (const r of state.rivals) {
    r.allied ??= false;
    r.memory ??= [];
    r.lastAttackWeek ??= -99;
  }
  state.conflicts ??= [];
  for (const x of state.conflicts) x.tried ??= [];
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const c = state.company;
  for (const r of state.rivals) {
    const def = rivalDef(r.id);
    if (!r.active) {
      if (c.stage >= def.appearStage && c.stage >= UNLOCKS.rivals) appear(state, r);
      continue;
    }
    const B = TUNING.band;
    const band = clamp(B.base + B.slope * (finance.valuation(state) / Math.max(1, r.valuation)), B.min, B.max);
    r.valuation = Math.round(r.valuation * (1 + def.growth * economy.multiplier(state, 'valuation') * state.difficulty * band));
    r.mrr = Math.round(r.valuation / 100);
    r.cash = Math.round(r.valuation * 0.05);
    if (!r.allied) r.share = round(clamp(r.share + TUNING.shareGrowth * state.difficulty, 0, Math.min(TUNING.shareMax, def.share * 2)), 4);
    if (state.week >= r.nextMoveWeek) maybeAttack(state, r, def);
  }
  for (const conflict of [...state.conflicts]) runConflict(state, conflict);
}

function appear(state, r) {
  const def = rivalDef(r.id);
  r.active = true;
  r.appearedWeek = state.week;
  r.share = def.share;
  r.nextMoveWeek = state.week + int(state, TUNING.firstMove[0], TUNING.firstMove[1]);
  economy.addRentPressure(state, 'somarket', 0.03);
  happen(state, 'rival.appeared', { id: r.id, rival: r.name, rivalFounder: r.founder });
  toast(state, `${r.founder} of ${r.name} has entered your market.`, 'warn');
}

function maybeAttack(state, r, def) {
  const gap = TUNING.moveGap;
  r.nextMoveWeek = state.week + Math.round(int(state, gap[0], gap[1]) / state.difficulty);
  if (r.allied || r.relation >= TUNING.peaceAt) return;
  // The interruption budget (G.8).
  const c = state.company;
  const since3 = state.week - (c.stats.stageWeeks[2] ?? Infinity);
  if (!(since3 >= TUNING.quietWeeks)) return;
  const last = Math.max(...state.rivals.map((x) => x.lastAttackWeek ?? -99));
  if (state.week - last < (c.stage <= 4 ? TUNING.gap.early : TUNING.gap.late)) return;
  if (c.fin.insolvency || finance.runwayWeeks(state) < TUNING.mercyRunway) return;
  if (state.conflicts.length >= TUNING.maxConflicts || state.conflicts.some((x) => x.attacker === r.id || x.defender === r.id)) return;
  const grudge = r.relation < -30 ? 0.2 : 0;
  if (!chance(state, clamp(def.aggression + grudge, 0, 0.95))) return;
  const options = Object.entries(def.moves)
    .filter(([type]) => type !== 'hostileAcquisition' || state.company.stage >= 4)
    .filter(([type]) => type !== 'talentPoach' || team.staffCount(state) >= 3)
    .map(([type, weight]) => ({ type, weight }));
  if (!options.length) return;
  r.lastAttackWeek = state.week;
  startConflict(state, { type: weighted(state, options).type, attacker: r.id, defender: 'player' });
}

function runConflict(state, conflict) {
  const W = TUNING.weekly;
  const playerDefends = conflict.defender === 'player';
  const rivalId = playerDefends ? conflict.attacker : conflict.defender;
  const r = rival(state, rivalId);
  if (playerDefends) {
    const k = conflict.intensity;
    if (conflict.type === 'priceWar') finance.spend(state, finance.weekOfMoney(state) * W.priceWar.cashWeeks * k, 'marketing', { force: true });
    else if (conflict.type === 'talentPoach' && chance(state, W.talentPoach.chance * k)) {
      const gone = team.poach(state, rivalId);
      if (gone) toast(state, `${r.name} poached ${gone.name}.`, 'bad');
    } else if (conflict.type === 'featureRace') market.addCustomers(state, state.company.market.customers * W.featureRace.customers * k);
    else if (conflict.type === 'prBattle') {
      market.addHype(state, W.prBattle.hype * k);
      scrutiny.changeRep(state, 'public', W.prBattle.rep * k);
    } else if (conflict.type === 'partnershipBlock') {
      market.addAwareness(state, W.partnershipBlock.awareness * k);
      market.addCustomers(state, state.company.market.customers * W.partnershipBlock.customers * k);
    } else if (conflict.type === 'hostileAcquisition') funding.changeConfidence(state, W.hostileAcquisition.confidence * k);
    else if (conflict.type === 'patentFight') finance.spend(state, finance.weekOfMoney(state) * W.patentFight.cashWeeks * k, 'legal', { force: true });
  } else if (r) {
    const A = TUNING.attack;
    r.share = round(clamp(r.share + A.share, 0, 1), 4);
    r.valuation = Math.round(r.valuation * (1 + A.valuation));
    if (conflict.type === 'patentFight' || conflict.type === 'talentPoach') lab.advanceRival(state, r.id, A.lab);
  }
  conflict.weeksLeft -= 1;
  if (conflict.weeksLeft <= 0) {
    // Nobody ended it early: the attacker usually gets what they came for.
    const attackerWins = playerDefends ? true : chance(state, TUNING.attack.odds + (founder.stat(state, 'hustle') - 5) * 0.03);
    endConflict(state, conflict.id, attackerWins ? conflict.attacker : conflict.defender);
  }
}

// ---------------------------------------------------------------- readers ---

/** A rival by id (undefined when unknown). */
export function rival(state, rivalId) {
  return state.rivals.find((r) => r.id === rivalId);
}

/** Rivals who have entered the player's market. */
export function activeRivals(state) {
  return state.rivals.filter((r) => r.active);
}

/** The fraction of the player's market held by rivals, 0..1. */
export function takenShare(state) {
  return clamp(state.rivals.reduce((sum, r) => sum + (r.active ? r.share * (r.allied ? 0.5 : 1) : 0), 0), 0, 0.9);
}

/** A rival's share of the player's market, fraction. */
export function marketShare(state, rivalId) {
  return rival(state, rivalId)?.share ?? 0;
}

/** Is a conflict of this type running that involves the player? */
export function inConflict(state, type) {
  return state.conflicts.some((x) => x.type === type);
}

/** The conflicts for the interface, each with its name, who is who and the counters open to the player. */
export function conflictViews(state) {
  return state.conflicts.map((x) => {
    const def = conflictDef(x.type);
    const playerDefends = x.defender === 'player';
    const other = rival(state, playerDefends ? x.attacker : x.defender);
    const week = finance.weekOfMoney(state);
    return {
      id: x.id,
      type: x.type,
      name: def.name,
      blurb: def.blurb,
      rival: other?.id,
      rivalName: other?.name,
      playerDefends,
      weeksLeft: x.weeksLeft,
      counters: playerDefends ? def.counters.map((k) => ({ id: k.id, label: k.label, hint: k.hint, cost: Math.round(k.costWeeks * week), tried: x.tried.includes(k.id) })) : [],
    };
  });
}

// --------------------------------------------------------------- mutators ---

/** Change how a rival feels about the player, −100..100. `'any'`: a random active rival. */
export function changeRelation(state, rivalId, d) {
  let r = rival(state, rivalId);
  if (rivalId === 'any') {
    const active = activeRivals(state);
    r = active.length ? active[int(state, 0, active.length - 1)] : null;
  }
  if (!r) return null;
  r.relation = round(clamp(r.relation + num(d), -100, 100), 1);
  if (r.allied && r.relation < 0) r.allied = false;
  return r.id;
}

function remember(r, state, what, data = {}) {
  r.memory.push({ week: state.week, what, ...data });
  capEnd(r.memory, CAPS.memory);
}

/**
 * Start a conflict.
 * @param {{ type: string, attacker: string, defender: string, weeks?: number, intensity?: number, data?: object }} spec
 *   `attacker` / `defender`: a rival id or 'player'
 * @returns {object|null} the conflict, or null when it cannot start
 */
export function startConflict(state, spec) {
  const def = conflictDef(spec.type);
  if (!def) return null;
  const other = rival(state, spec.attacker === 'player' ? spec.defender : spec.attacker);
  if (!other) return null;
  const conflict = {
    id: newId(state, 'cf'),
    type: spec.type,
    attacker: spec.attacker,
    defender: spec.defender,
    startedWeek: state.week,
    weeksLeft: spec.weeks ?? def.weeks,
    intensity: round(clamp(spec.intensity ?? state.difficulty, 0.5, 2), 2),
    counter: null,
    tried: [],
    data: spec.data ?? {},
  };
  state.conflicts.push(conflict);
  const playerName = state.company.name;
  happen(state, 'conflict.started', {
    id: conflict.id, conflictType: spec.type, conflictName: def.name, rival: other.id,
    attackerName: spec.attacker === 'player' ? playerName : other.name, defenderName: spec.defender === 'player' ? playerName : other.name,
  });
  if (spec.defender === 'player') {
    toast(state, `${other.name} has started a ${def.name.toLowerCase()} against you.`, 'bad');
    if (spec.type === 'investorLockout') funding.lockOut(state, other.id, conflict.weeksLeft);
    if (spec.type === 'hostileAcquisition') funding.offerAcquisition(state, other.id, 1.05);
  }
  return conflict;
}

/** End a conflict. `winner`: a rival id or 'player'. */
export function endConflict(state, conflictId, winner) {
  const at = state.conflicts.findIndex((x) => x.id === conflictId);
  if (at < 0) return null;
  const [conflict] = state.conflicts.splice(at, 1);
  const def = conflictDef(conflict.type);
  const playerDefends = conflict.defender === 'player';
  const other = rival(state, playerDefends ? conflict.attacker : conflict.defender);
  const playerWon = winner === 'player';
  if (conflict.type === 'investorLockout') funding.unlock(state, other.id);
  if (playerWon) {
    market.addCustomers(state, state.company.market.customers * TUNING.won.customers);
    other.share = round(clamp(other.share + TUNING.won.share, 0, 1), 4);
    other.relation = round(clamp(other.relation + TUNING.won.relation, -100, 100), 1);
    other.nextMoveWeek = Math.min(other.nextMoveWeek, state.week + TUNING.moveGap[0]); // they want revenge
    remember(other, state, 'beaten', { type: conflict.type });
    toast(state, `You came out on top of the ${def.name.toLowerCase()} with ${other.name}.`, 'good');
  } else {
    market.addCustomers(state, state.company.market.customers * TUNING.lost.customers);
    other.share = round(clamp(other.share + TUNING.lost.share, 0, 1), 4);
    remember(other, state, 'won', { type: conflict.type });
    toast(state, `${other.name} won the ${def.name.toLowerCase()}.`, 'bad');
  }
  const playerName = state.company.name;
  happen(state, 'conflict.ended', {
    id: conflict.id, conflictType: conflict.type, conflictName: def.name, rival: other.id, playerWon,
    attackerName: conflict.attacker === 'player' ? playerName : other.name, defenderName: playerDefends ? playerName : other.name,
    winnerName: playerWon ? playerName : other.name,
  });
  return conflict;
}

// ---------------------------------------------------------------- actions ---

function startMove(state, action) {
  const c = state.company;
  const r = rival(state, action.rival);
  const def = typeof action.move === 'string' && CONFLICT_TYPES.includes(action.move) ? conflictDef(action.move) : null;
  if (!def) return fail('That is not a competitive move.');
  if (!r || !r.active) return fail('You have no rival by that name yet.');
  if (c.stage < UNLOCKS.rivals) return fail('Pick fights once you are out of Pre-seed.');
  if (action.move === 'hostileAcquisition' && c.stage < UNLOCKS.acquisitions) return fail('Buying companies is for unicorns.');
  if (state.conflicts.some((x) => x.attacker === r.id || x.defender === r.id)) return fail(`You are already fighting ${r.name}.`);
  if (state.conflicts.length >= TUNING.maxConflicts + 1) return fail('You are fighting on enough fronts already.');
  const cost = Math.round(finance.weekOfMoney(state) * def.cost);
  if (!finance.spend(state, cost, 'marketing')) return fail(`A ${def.name.toLowerCase()} costs ${money(cost)} to start.`);
  const conflict = startConflict(state, { type: action.move, attacker: 'player', defender: r.id, weeks: Math.ceil(def.weeks / 2) });
  r.relation = round(clamp(r.relation + TUNING.attack.relation, -100, 100), 1);
  r.allied = false;
  remember(r, state, 'attacked', { type: action.move });
  if (action.move === 'talentPoach') scrutiny.addScrutiny(state, TUNING.attack.scrutiny, 'poaching');
  if (action.move === 'priceWar') scrutiny.addScrutiny(state, TUNING.attack.scrutiny / 2, 'priceWar');
  return ok({ conflict: conflict.id, cost });
}

function counter(state, action) {
  const conflict = state.conflicts.find((x) => x.id === action.conflict) ?? (action.conflict == null ? state.conflicts.find((x) => x.defender === 'player') : null);
  if (!conflict || conflict.defender !== 'player') return fail('There is nothing to counter.');
  const def = conflictDef(conflict.type);
  const option = def.counters.find((k) => k.id === action.counter);
  if (!option) return fail('That is not a way to answer this move.');
  if (conflict.tried.includes(option.id)) return fail('You tried that already. It did not work.');
  const cost = Math.round(finance.weekOfMoney(state) * option.costWeeks);
  if (!finance.spend(state, cost, conflict.type === 'patentFight' ? 'legal' : 'marketing')) return fail(`${option.label} costs ${money(cost)}.`);
  let odds = option.odds + (founder.stat(state, 'grit') - 5) * TUNING.counterStat;
  if (option.id === 'control') odds = funding.boardControl(state).founderControls ? 0.9 : 0.2;
  if (option.id === 'outlast') odds = finance.runwayWeeks(state) >= 20 ? 0.85 : 0.3;
  if (option.id === 'culture') odds = clamp(state.company.team.morale / 100, 0.1, 0.9);
  conflict.tried.push(option.id);
  conflict.counter = option.id;
  if (chance(state, clamp(odds, 0.05, 0.95))) {
    endConflict(state, conflict.id, 'player');
    return ok({ won: true, counter: option.id });
  }
  toast(state, `${option.label}: it did not end the ${def.name.toLowerCase()}.`, 'warn');
  return ok({ won: false, counter: option.id });
}

function ally(state, action) {
  const r = rival(state, action.rival);
  if (!r || !r.active) return fail('You have no rival by that name yet.');
  if (r.allied) return fail(`${r.name} is already on your side.`);
  if (state.conflicts.some((x) => x.attacker === r.id || x.defender === r.id)) return fail('End the fight first.');
  if (r.relation < TUNING.allyAt) return fail(`${r.founder} does not trust you enough. Do them a favour, or at least stop by.`);
  r.allied = true;
  r.relation = round(clamp(r.relation + 10, -100, 100), 1);
  remember(r, state, 'allied');
  happen(state, 'rival.allied', { id: r.id, rival: r.name });
  toast(state, `${r.name} and ${state.company.name} have a truce. For now.`, 'good');
  return ok({ rival: r.id });
}

export const actions = {
  /** `rival/startMove { rival, move }`: start one of the eight moves (a CONFLICT_TYPES id) against a rival → `{ conflict, cost }`. */
  'rival/startMove': startMove,
  /** `rival/counter { conflict?, counter }`: answer a move with one of its counters → `{ won, counter }`. */
  'rival/counter': counter,
  /** `rival/ally { rival }`: propose a truce (needs a good relation). */
  'rival/ally': ally,
};

/** Shipping during a feature race can end it. */
export function onHappenings(state, list) {
  for (const h of list) {
    if (h.type !== 'product.shipped') continue;
    const race = state.conflicts.find((x) => x.type === 'featureRace' && x.defender === 'player');
    if (race && chance(state, 0.5)) endConflict(state, race.id, 'player');
  }
}

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'rival/visit',
    group: 'meet',
    where: (state, v) => v.type === 'rival' || v.type === 'megacorp',
    describe: (state, v) => {
      const r = rival(state, v.rival ?? 'omnicorp');
      const fighting = state.conflicts.some((x) => x.attacker === r?.id || x.defender === r?.id);
      return {
        label: 'Pay a friendly visit',
        hint: 'Coffee with the enemy. Relations thaw a little.',
        cost: { energy: TUNING.visit.energy, cash: 0 },
        enabled: Boolean(r?.active) && !fighting,
        reason: !r?.active ? 'Reception has never heard of you.' : fighting ? 'Security remembers your face. End the fight first.' : undefined,
        tone: 'neutral',
        badge: r?.active ? `${r.relation >= 0 ? '+' : ''}${Math.round(r.relation)}` : undefined,
      };
    },
    run: (state, v) => {
      const r = rival(state, v.rival ?? 'omnicorp');
      changeRelation(state, r.id, TUNING.visit.relation + founder.stat(state, 'charisma') * 0.4);
      remember(r, state, 'visited');
      const line = rivalDef(r.id).lines[int(state, 0, rivalDef(r.id).lines.length - 1)];
      toast(state, `${r.founder}: ${line}`, 'info');
      return ok({ relation: r.relation });
    },
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['rival.appeared', 'rival.allied', 'conflict.started', 'conflict.ended'];

/** `setup(state, stage)`: the rivals a company at this stage has already met. */
export function setup(state, stage) {
  if (stage < UNLOCKS.rivals) return;
  for (const r of state.rivals) {
    const def = rivalDef(r.id);
    if (r.active || stage < def.appearStage) continue;
    r.active = true;
    r.appearedWeek = state.week;
    r.share = def.share;
    r.nextMoveWeek = state.week + TUNING.moveGap[0];
  }
}

/** Things the HUD should flag. */
export function alerts(state) {
  return state.conflicts.filter((x) => x.defender === 'player').map((x) => ({ id: `conflict.${x.id}`, tone: 'warn', text: `${rival(state, x.attacker)?.name ?? 'A rival'}: ${conflictDef(x.type).name.toLowerCase()}, ${x.weeksLeft} weeks left.`, app: 'rivals' }));
}

export const selectors = {
  /**
   * The Rivals app: `[{ id, name, founder, archetype, color, venue, blurb, active, allied, relation, valuation, share, stage,
   * fighting, canAlly, lab: { capability, alignment } | null, moves: [{ id, name, cost, enabled, reason? }] }]` (every rival; `moves` are the
   * attacks the player can start).
   */
  rivalsView(state) {
    const c = state.company;
    const week = c ? finance.weekOfMoney(state) : 0;
    return state.rivals.map((r) => {
      const def = rivalDef(r.id);
      const fighting = state.conflicts.some((x) => x.attacker === r.id || x.defender === r.id);
      const blocked = !c ? 'Found a company first.' : !r.active ? 'Not in your market yet.' : c.stage < UNLOCKS.rivals ? 'Pick fights once you are out of Pre-seed.' : fighting ? `You are already fighting ${r.name}.` : undefined;
      return {
        id: r.id, name: r.name, founder: r.founder, archetype: r.archetype, color: r.color, venue: def.venue, blurb: def.blurb,
        active: r.active, allied: r.allied, relation: r.relation, valuation: r.valuation, share: r.share, stage: r.stage, fighting,
        canAlly: r.active && !r.allied && !fighting && r.relation >= TUNING.allyAt,
        lab: r.lab ? { capability: r.lab.capability, alignment: r.lab.alignment } : null,
        moves: CONFLICTS.map((k) => {
          const cost = Math.round(week * k.cost);
          const reason = blocked ?? (k.type === 'hostileAcquisition' && c.stage < UNLOCKS.acquisitions ? 'Buying companies is for unicorns.' : !finance.canAfford(state, cost) ? 'Not enough cash.' : undefined);
          return { id: k.type, name: k.name, cost, enabled: !reason, reason };
        }),
      };
    });
  },
};

export const bot = {
  competent(state, api) {
    for (const conflict of state.conflicts) {
      if (conflict.defender !== 'player') continue;
      const def = conflictDef(conflict.type);
      const week = finance.weekOfMoney(state);
      const option = def.counters.filter((k) => !conflict.tried.includes(k.id)).sort((a, b) => b.odds - a.odds)[0];
      if (option && finance.canAfford(state, option.costWeeks * week * 4)) api.act({ type: 'rival/counter', conflict: conflict.id, counter: option.id });
    }
  },
};
