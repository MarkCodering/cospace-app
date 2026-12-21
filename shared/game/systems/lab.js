// The frontier AI lab and the Race to Singularity: capability against
// alignment, compute bought on a tight market, incidents, the final choice,
// and the finish line (for the player or for a rival). The rivals' labs (the
// `lab` field of each rival record) are written here and nowhere else.

import { LAB, LAB_POLICIES, LAB_FINAL_CHOICES, UNLOCKS, TOTAL_WEEKS } from '../constants.js';
import { rivalDef } from '../data/rivals.js';
import { industry } from '../data/industries.js';
import { clamp, round, happen, toast, note, raise, dismiss, show, world, celebrate, fail, ok, num, chance, range } from '../kit.js';
import { money } from '../format.js';
import * as finance from './finance.js';
import * as team from './team.js';
import * as market from './market.js';
import * as scrutiny from './scrutiny.js';
import * as rivals from './rivals.js';
import * as funding from './funding.js';
import * as story from './story.js';

export const id = 'lab';

export const TUNING = {
  buildCost: 400_000_000,
  buildWeeks: 24,
  startAlignment: 60,
  startCompute: 5,
  /** Capability per week = k × √compute × (1 + research output)^researchExp × budget factor × … */
  k: 0.017,
  researchExp: 0.3,
  /** The budget at which the lab runs at full speed, in dollars per week per unit of compute. */
  budgetPerCompute: 150_000,
  budgetMax: 200_000_000,
  maxGain: 2.2,
  /** Compute: dollars per unit, rising with every unit bought in the quarter and with every rival lab. */
  compute: { price: 4_000_000, perUnitBought: 0.03, perRivalLab: 0.1, supplyPerQuarter: 40, upkeep: 60_000, max: 400 },
  /** How much of the weekly gain the safety share gives up, and what it buys in alignment. */
  safety: { slowdown: 0.6, alignment: 1.4 },
  policy: { audits: { alignment: 0.15, slowdown: 0.05 }, transparency: { alignment: 0.1, slowdown: 0.03 }, stagedRelease: { alignment: 0.15, slowdown: 0.06 } },
  /** Alignment lost per point of capability gained. */
  drag: 0.35,
  incident: { gap: 20, chancePerGap: 1 / 400, scrutiny: 12, pauseWeeks: 3, rep: -4 },
  pause: { weeks: 12, alignment: 15, max: 3 },
  finishBoost: 1.4,
  milestones: [25, 50, 75, 90],
  /** The rivals' labs (G.13): weekly wobble, how they answer the player's position, and when they may finish. */
  rival: { noise: 0.2, slowed: 0.4, sprintBehind: 10, sprint: 1.25, sprintAlignment: -0.5, coastAhead: 25, coast: 0.85, finishFrom: 400, heldAt: 99.5 },
  /** `setup`: the lab of a company that starts at stage 7. */
  setup: { capability: 20, compute: 40 },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  state.company.lab = null;
}

export function migrate(state) {
  const lab = state.company?.lab;
  if (!lab) return;
  lab.policies ??= Object.fromEntries(LAB_POLICIES.map((p) => [p, false]));
  lab.bought ??= 0;
  lab.finalChoice ??= null;
  lab.pauses ??= 0;
}

/** @param {import('../types.js').GameState} state */
export function tick(state, t) {
  const c = state.company;
  const lab = c.lab;
  if (lab && !lab.built) {
    lab.buildWeeksLeft -= 1;
    if (lab.buildWeeksLeft <= 0) {
      lab.built = true;
      lab.buildWeeksLeft = 0;
      happen(state, 'lab.built', {});
      world(state, 'lab', { venue: 'singularity-site' });
      toast(state, 'The lab is built. Open it at the Singularity Labs Site.', 'good');
    }
  } else if (lab && c.stage >= UNLOCKS.race) {
    race(state, lab, t);
  }

  tickRivals(state);

  // Somebody else may get there first.
  const leader = leadingRival(state);
  if (state.mode === 'play' && leader && leader.capability >= LAB.finish) {
    story.endGame(state, 'second', { winner: leader.name, winnerFounder: leader.founder, winnerAlignment: leader.alignment, reason: 'rivalFinished' });
  }
}

/** The rivals' labs open on their own schedule, whether or not the player has met the rival, and answer the player's position. */
function tickRivals(state) {
  const R = TUNING.rival;
  const mine = state.company?.lab?.built ? state.company.lab.capability : null;
  for (const r of state.rivals) {
    const def = rivalDef(r.id);
    if (!def?.lab || state.week < def.lab.fromWeek) continue;
    r.lab ??= { capability: 0, alignment: def.lab.alignment, slowed: 0 };
    let rate = def.lab.rate * state.difficulty * (1 + range(state, -R.noise, R.noise));
    if (r.lab.slowed > 0) {
      r.lab.slowed -= 1;
      rate *= R.slowed;
    }
    if (mine != null && r.lab.capability < mine - R.sprintBehind) {
      rate *= R.sprint;
      r.lab.alignment = round(clamp(r.lab.alignment + R.sprintAlignment, 0, 100), 2);
    } else if (mine != null && r.lab.capability > mine + R.coastAhead) rate *= R.coast;
    advanceRival(state, r.id, rate);
  }
}

function race(state, lab, t) {
  const c = state.company;
  if (t?.quarterEnd) lab.bought = 0;
  lab.researchers = c.team.headcount.research;
  lab.data = round(dataBonus(state), 3);

  if (lab.paused > 0) {
    lab.paused -= 1;
    if (lab.paused === 0) toast(state, 'The lab is running again.', 'info');
  } else {
    const before = lab.capability;
    const gain = weeklyGain(state);
    const ceiling = lab.finalChoice === 'finish' ? LAB.finish : LAB.finalChoiceAt;
    lab.capability = round(clamp(lab.capability + gain, 0, ceiling), 2);
    const gained = lab.capability - before;
    const alignedBefore = lab.alignment;
    let align = lab.safetyShare * TUNING.safety.alignment - gained * TUNING.drag;
    for (const p of LAB_POLICIES) if (lab.policies[p]) align += TUNING.policy[p].alignment;
    lab.alignment = round(clamp(lab.alignment + align, 0, 100), 2);
    if (gained) note(state, 'capability', 'Compute and research', round(gained, 2));
    if (lab.alignment !== alignedBefore) note(state, 'alignment', lab.alignment > alignedBefore ? 'Safety work' : 'Capability outruns safety', round(lab.alignment - alignedBefore, 2));
    for (const mark of TUNING.milestones) {
      if (before < mark && lab.capability >= mark) {
        happen(state, 'lab.milestone', { who: c.name, capability: mark, distance: mark >= 90 ? 'weeks away' : mark >= 50 ? 'closer than you think' : 'years away' });
      }
    }
    // Capability that outruns alignment misbehaves.
    const gap = lab.capability - lab.alignment - TUNING.incident.gap;
    if (gap > 0 && chance(state, gap * TUNING.incident.chancePerGap)) incident(state, lab);
  }

  if (lab.capability >= LAB.finish) {
    story.endGame(state, lab.alignment >= LAB.goldenAlignment ? 'golden' : 'gilded', { alignment: lab.alignment });
    return;
  }
  if (lab.capability >= LAB.finalChoiceAt && lab.finalChoice !== 'finish' && !(lab.paused > 0) && !state.events.pending.some((m) => m.handler === 'lab/final')) {
    raiseFinalChoice(state);
  }
}

function incident(state, lab) {
  const I = TUNING.incident;
  lab.incidents += 1;
  lab.paused = Math.max(lab.paused, I.pauseWeeks);
  scrutiny.addScrutiny(state, I.scrutiny, 'incident');
  scrutiny.changeRep(state, 'public', I.rep);
  happen(state, 'lab.incident', { incidents: lab.incidents });
  show(state, {
    type: 'event',
    title: 'Incident at the lab',
    body: `The model did something nobody asked it to. Nobody was hurt; several people were alarmed. Regulators have paused the lab for ${I.pauseWeeks} weeks. Capability is at ${Math.round(lab.capability)}, Alignment at ${Math.round(lab.alignment)}.`,
    art: 'lab',
  });
}

function raiseFinalChoice(state) {
  const lab = state.company.lab;
  raise(state, {
    type: 'story',
    title: 'The last mile',
    body: `Capability is at ${Math.round(lab.capability)}. Alignment is at ${Math.round(lab.alignment)}. From here the lab can reach the Singularity. Nova is waiting for your answer; so is everyone else.`,
    art: 'lab',
    handler: 'lab/final',
    sticky: true,
    fallback: 'pause',
    expiresWeek: state.week + 8,
    choices: [
      { id: 'finish', label: 'Finish the race', hint: lab.alignment >= LAB.goldenAlignment ? 'Alignment is high enough to trust what comes out.' : `Alignment is under ${LAB.goldenAlignment}. What comes out may not share your values.`, tone: lab.alignment >= LAB.goldenAlignment ? 'good' : 'warn' },
      { id: 'pause', label: 'Pause for safety', hint: `${TUNING.pause.weeks} weeks of nothing but alignment work. Rivals keep going.`, tone: 'neutral' },
      { id: 'open', label: 'Open-source it', hint: 'Give the model to everyone. Nobody wins; everybody shares.', tone: 'good' },
      { id: 'walkaway', label: 'Sell everything and leave', hint: 'Out of the race, rich and free.', tone: 'neutral' },
    ],
  });
}

// ---------------------------------------------------------------- readers ---

export function isBuilt(state) {
  return Boolean(state.company?.lab?.built);
}

/** How far the lab's construction is, 0..1 (0 when not started). */
export function buildProgress(state) {
  const lab = state.company?.lab;
  if (!lab) return 0;
  if (lab.built) return 1;
  return clamp(1 - lab.buildWeeksLeft / TUNING.buildWeeks, 0, 0.99);
}

/** What the lab costs per week (budget plus the upkeep of the compute). */
export function costPerWeek(state) {
  const lab = state.company?.lab;
  if (!lab?.built) return 0;
  return Math.round(lab.budgetPerWeek + lab.compute * TUNING.compute.upkeep);
}

/** What the player's own business feeds the lab (the industry's link to AI), 1 = nothing extra. */
export function dataBonus(state) {
  const c = state.company;
  const link = industry(c.industry).aiLink;
  return 1 + link.bonus * clamp(market.mrr(state) / 50_000_000, 0, 3);
}

/** Capability points the lab would gain this week when it is running. */
export function weeklyGain(state) {
  const lab = state.company?.lab;
  if (!lab?.built) return 0;
  const T = TUNING;
  const full = Math.max(1, lab.compute * T.budgetPerCompute);
  const budget = clamp(lab.budgetPerWeek / full, 0, 1.5) ** 0.5;
  let gain = T.k * Math.sqrt(lab.compute) * (1 + team.output(state, 'research')) ** T.researchExp * budget * dataBonus(state);
  gain *= 1 - lab.safetyShare * T.safety.slowdown;
  for (const p of LAB_POLICIES) if (lab.policies[p]) gain *= 1 - T.policy[p].slowdown;
  if (lab.finalChoice === 'finish') gain *= T.finishBoost;
  return round(clamp(gain, 0, T.maxGain), 3);
}

/** Price of one more unit of compute right now. */
export function computePrice(state) {
  const C = TUNING.compute;
  const bought = state.company?.lab?.bought ?? 0;
  return Math.round(C.price * (1 + bought * C.perUnitBought) * (1 + rivalLabs(state).length * C.perRivalLab));
}

/** Units of compute still for sale this quarter. */
export function computeLeft(state) {
  return Math.max(0, TUNING.compute.supplyPerQuarter - (state.company?.lab?.bought ?? 0));
}

/** What `units` more units of compute cost right now (each one dearer than the last). */
export function computeCost(state, units) {
  const C = TUNING.compute;
  const bought = state.company?.lab?.bought ?? 0;
  const base = C.price * (1 + rivalLabs(state).length * C.perRivalLab);
  let cost = 0;
  for (let i = 0; i < units; i++) cost += base * (1 + (bought + i) * C.perUnitBought);
  return Math.round(cost);
}

/** Every rival lab, furthest first: `[{ id, name, founder, capability, alignment, slowed }]`. */
export function rivalLabs(state) {
  return state.rivals
    .filter((r) => r.lab)
    .map((r) => ({ id: r.id, name: r.name, founder: r.founder, capability: r.lab.capability, alignment: r.lab.alignment, slowed: r.lab.slowed ?? 0 }))
    .sort((a, b) => b.capability - a.capability);
}

/** The rival lab that is furthest along (`{ id, name, founder, capability, alignment, slowed }`), or null. */
export function leadingRival(state) {
  return rivalLabs(state)[0] ?? null;
}

/** Has the race started (G.13: from the first lab in the city, the player's or a rival's)? */
export function raceStarted(state) {
  return isBuilt(state) || state.rivals.some((r) => r.lab);
}

/** Roughly how many weeks a lab needs to reach the finish at this weekly rate (null: not moving). */
function weeksTo(capability, rate) {
  if (capability >= LAB.finish) return 0;
  return rate > 0 ? Math.ceil((LAB.finish - capability) / rate) : null;
}

/**
 * The race for the interface.
 * @returns {{ started: boolean, you: { capability: number, alignment: number, paused: number, finalChoice: string|null, weeklyGain: number } | null,
 *   rivals: { id: string, name: string, founder: string, capability: number, alignment: number, slowed: number }[], leader: 'you'|string|null,
 *   forecast: { you: number|null, rival: { id: string, name: string, weeks: number|null } | null } }}
 *   `forecast`: about how many weeks each side still needs ("You: about N weeks. Omnicorp: about M weeks").
 */
export function raceView(state) {
  const lab = state.company?.lab;
  const you = lab?.built ? { capability: lab.capability, alignment: lab.alignment, paused: lab.paused, finalChoice: lab.finalChoice, weeklyGain: weeklyGain(state) } : null;
  const others = rivalLabs(state);
  const best = others[0];
  const leader = you && (!best || you.capability >= best.capability) ? 'you' : best?.id ?? null;
  const rate = best ? rivalDef(best.id).lab.rate * state.difficulty : 0;
  let rivalWeeks = best ? weeksTo(best.capability, rate) : null;
  if (rivalWeeks != null) rivalWeeks = clamp(rivalWeeks, Math.max(0, TUNING.rival.finishFrom - state.week), Math.max(0, TOTAL_WEEKS - state.week));
  return {
    started: raceStarted(state),
    you,
    rivals: others,
    leader,
    forecast: { you: you ? weeksTo(you.capability, you.weeklyGain) : null, rival: best ? { id: best.id, name: best.name, weeks: rivalWeeks } : null },
  };
}

// --------------------------------------------------------------- mutators ---

/** Change capability and/or alignment directly (events, moral choices). */
export function change(state, { capability = 0, alignment = 0 } = {}) {
  const lab = state.company?.lab;
  if (!lab?.built) return;
  const ceiling = lab.finalChoice === 'finish' ? LAB.finish : Math.max(LAB.finalChoiceAt, lab.capability);
  lab.capability = round(clamp(lab.capability + num(capability), 0, ceiling), 2);
  lab.alignment = round(clamp(lab.alignment + num(alignment), 0, 100), 2);
}

/** Move a rival's lab capability by `d` points (negative: a setback). No rival finishes before week TUNING.rival.finishFrom. */
export function advanceRival(state, rivalId, d) {
  const r = rivals.rival(state, rivalId);
  if (!r?.lab) return 0;
  const before = r.lab.capability;
  const ceiling = state.week < TUNING.rival.finishFrom ? TUNING.rival.heldAt : LAB.finish;
  r.lab.capability = round(clamp(r.lab.capability + num(d), 0, Math.max(ceiling, Math.min(before, LAB.finish))), 2);
  for (const mark of TUNING.milestones) {
    if (before < mark && r.lab.capability >= mark) happen(state, 'lab.milestone', { who: r.name, rival: r.id, capability: mark, distance: mark >= 90 ? 'weeks away' : mark >= 50 ? 'closer than you think' : 'years away' });
  }
  return r.lab.capability;
}

/** Slow a rival's lab for a number of weeks (regulators, lawsuits, lost researchers). */
export function slowRival(state, rivalId, weeks) {
  const r = rivals.rival(state, rivalId);
  if (r?.lab) r.lab.slowed = Math.max(r.lab.slowed ?? 0, Math.round(num(weeks)));
}

/** Move a rival lab's alignment by `d` points (shared safety research, a pact, a scandal). */
export function changeRivalAlignment(state, rivalId, d) {
  const r = rivals.rival(state, rivalId);
  if (r?.lab) r.lab.alignment = round(clamp(r.lab.alignment + num(d), 0, 100), 2);
}

/** Create the lab finished and opened (debug tools, tests). */
export function buildNow(state) {
  state.company.lab = freshLab();
  state.company.lab.built = true;
  state.company.lab.buildWeeksLeft = 0;
  world(state, 'lab', { venue: 'singularity-site' });
}

function freshLab() {
  return {
    built: false,
    buildWeeksLeft: TUNING.buildWeeks,
    capability: 0,
    alignment: TUNING.startAlignment,
    compute: TUNING.startCompute,
    researchers: 0,
    data: 1,
    budgetPerWeek: TUNING.startCompute * TUNING.budgetPerCompute,
    safetyShare: 0.2,
    policies: Object.fromEntries(LAB_POLICIES.map((p) => [p, false])),
    incidents: 0,
    paused: 0,
    bought: 0,
    pauses: 0,
    finalChoice: null,
  };
}

// ---------------------------------------------------------------- actions ---

function buildCheck(state) {
  const c = state.company;
  if (c.lab) return c.lab.built ? 'The lab is already built.' : 'The lab is under construction.';
  if (c.stage < UNLOCKS.lab) return 'A frontier lab is for Titans. Go public or reach a $10B valuation first.';
  if (!finance.canAfford(state, TUNING.buildCost)) return `The lab costs ${money(TUNING.buildCost)} to build.`;
  return null;
}

function build(state) {
  const refusal = buildCheck(state);
  if (refusal) return fail(refusal);
  finance.spend(state, TUNING.buildCost, 'compute');
  state.company.lab = freshLab();
  happen(state, 'lab.started', { weeks: TUNING.buildWeeks });
  world(state, 'lab', { venue: 'singularity-site' });
  toast(state, `Ground is broken. The lab will take ${TUNING.buildWeeks} weeks to build.`, 'good');
  return ok({ weeks: TUNING.buildWeeks });
}

function setBudget(state, action) {
  const lab = state.company.lab;
  if (!lab?.built) return fail('There is no lab to fund yet.');
  // Check everything first: a refusal changes nothing.
  const budget = action.budgetPerWeek == null ? null : round(num(action.budgetPerWeek, -1));
  const safety = action.safetyShare == null ? null : round(num(action.safetyShare, -1), 2);
  if (budget != null && (budget < 0 || budget > TUNING.budgetMax)) return fail(`The lab budget can be anything from $0 to ${money(TUNING.budgetMax)} a week.`);
  if (safety != null && (safety < 0 || safety > 1)) return fail('The safety share is a fraction between 0 and 1.');
  if (budget == null && safety == null) return fail('Set the budget, the safety share, or both.');
  if (budget != null) lab.budgetPerWeek = budget;
  if (safety != null) lab.safetyShare = safety;
  return ok({ budgetPerWeek: lab.budgetPerWeek, safetyShare: lab.safetyShare });
}

function buyCompute(state, action) {
  const lab = state.company.lab;
  const units = Math.trunc(num(action.units, 0));
  if (!lab?.built) return fail('There is no lab to put the chips in.');
  if (units < 1) return fail('Buy at least one unit.');
  if (units > computeLeft(state)) return fail(computeLeft(state) ? `Only ${computeLeft(state)} units are left in the city this quarter.` : 'The city is sold out of compute until next quarter.');
  if (lab.compute + units > TUNING.compute.max) return fail('The site cannot power any more than that.');
  const cost = computeCost(state, units);
  if (!finance.spend(state, cost, 'compute')) return fail(`${units} units of compute cost ${money(cost)}.`);
  lab.compute += units;
  lab.bought += units;
  // Keep the lab fully funded unless the player has throttled it.
  if (lab.budgetPerWeek >= (lab.compute - units) * TUNING.budgetPerCompute) lab.budgetPerWeek = Math.min(TUNING.budgetMax, lab.compute * TUNING.budgetPerCompute);
  return ok({ units, cost, compute: lab.compute });
}

function setPolicy(state, action) {
  const lab = state.company.lab;
  if (!lab?.built) return fail('There is no lab to set policies for.');
  if (typeof action.policy !== 'string' || !LAB_POLICIES.includes(action.policy)) return fail('That is not a lab policy.');
  lab.policies[action.policy] = Boolean(action.on);
  return ok({ policy: action.policy, on: lab.policies[action.policy] });
}

function finalChoice(state, action) {
  const c = state.company;
  const lab = c.lab;
  if (typeof action.choice !== 'string' || !LAB_FINAL_CHOICES.includes(action.choice)) return fail('That is not one of the four choices.');
  if (!lab?.built || lab.capability < LAB.finalChoiceAt) return fail(`The final choice opens at Capability ${LAB.finalChoiceAt}.`);
  if (lab.finalChoice === 'finish') return fail('You have already decided to finish the race.');
  if (action.choice === 'pause' && lab.paused > 0) return fail(`The lab is already paused for ${lab.paused} more weeks.`);
  if (action.choice === 'pause' && lab.pauses >= TUNING.pause.max) return fail('The board will not sit through another pause. Finish, open it, or walk away.');
  dismiss(state, 'lab/final');
  if (action.choice === 'finish') {
    lab.finalChoice = 'finish';
    lab.paused = 0;
    toast(state, 'Full speed. Whatever is at the end of this, you will be the first to meet it.', 'warn');
  } else if (action.choice === 'pause') {
    lab.finalChoice = 'pause';
    lab.pauses += 1;
    lab.paused = TUNING.pause.weeks;
    lab.alignment = round(clamp(lab.alignment + TUNING.pause.alignment, 0, 100), 2);
    scrutiny.changeRep(state, 'public', 4);
    toast(state, `The lab pauses for ${TUNING.pause.weeks} weeks of safety work.`, 'info');
  } else if (action.choice === 'open') {
    lab.finalChoice = 'open';
    story.endGame(state, 'open', { alignment: lab.alignment });
  } else {
    lab.finalChoice = 'walkaway';
    return funding.sellCompany(state, { price: finance.valuation(state), buyer: 'a consortium' });
  }
  celebrate(state, 'choice', { choice: action.choice });
  return ok({ choice: action.choice });
}

export const actions = {
  /** `lab/setBudget { budgetPerWeek?, safetyShare? }` → `{ budgetPerWeek, safetyShare }` (both checked before either is written). */
  'lab/setBudget': setBudget,
  /** `lab/buyCompute { units }`: the quarterly compute market → `{ units, cost, compute }`. */
  'lab/buyCompute': buyCompute,
  /** `lab/setPolicy { policy, on }`: 'audits' | 'transparency' | 'stagedRelease'. */
  'lab/setPolicy': setPolicy,
  /** `lab/finalChoice { choice }`: 'finish' | 'pause' | 'open' | 'walkaway' (from Capability 90). */
  'lab/finalChoice': finalChoice,
};

export const choiceHandlers = {
  'lab/final': (state, modal, choiceId) => finalChoice(state, { choice: choiceId }),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    // Breaking ground is only done here, in person (there is no direct action).
    id: 'lab/build',
    group: 'company',
    where: (state, v) => v.type === 'site' && !state.company.lab,
    describe: (state) => {
      const refusal = buildCheck(state);
      // The activity pays for itself (the cost is too large to treat as an activity fee).
      return { label: 'Break ground on the lab', hint: `${money(TUNING.buildCost)} and ${TUNING.buildWeeks} weeks of construction.`, cost: { energy: 0, cash: 0 }, enabled: !refusal, reason: refusal ?? undefined, tone: 'good' };
    },
    run: (state) => build(state),
  },
  {
    id: 'lab/compute',
    group: 'company',
    where: (state, v) => v.type === 'datacenter',
    describe: (state) => {
      const built = isBuilt(state);
      const left = computeLeft(state);
      const price = computePrice(state);
      const room = TUNING.compute.max - (state.company.lab?.compute ?? 0);
      return {
        label: 'Buy compute',
        hint: built ? `${money(price)} a unit right now. ${left} units left in the city this quarter.` : 'Racks of chips, sold by the quarter to whoever pays most.',
        cost: { energy: 0, cash: 0 },
        enabled: built && left > 0,
        reason: !built ? 'You have no lab to put them in.' : left > 0 ? undefined : 'Sold out until next quarter.',
        tone: 'neutral',
        needsOption: true,
        // Each option is enabled by the same test the purchase applies.
        options: [1, 5, 10, 20].map((n) => {
          const cost = computeCost(state, n);
          const reason = !built ? 'You have no lab to put them in.' : n > left ? 'Not that many left this quarter.' : n > room ? 'The site cannot power that many.' : !finance.canAfford(state, cost) ? `${n} unit${n === 1 ? '' : 's'} of compute cost ${money(cost)}.` : undefined;
          return { id: String(n), label: `${n} unit${n === 1 ? '' : 's'}`, hint: money(cost), cost: { energy: 0, cash: cost, personal: 0 }, enabled: !reason, reason };
        }),
      };
    },
    run: (state, v, payload) => buyCompute(state, { units: Number(payload.option ?? 1) }),
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['lab.started', 'lab.built', 'lab.milestone', 'lab.incident'];

/** The Lab app: from the stage a lab can be built, or earlier (read-only) once any rival has one (G.4). */
export const apps = { lab: (state) => state.company.stage >= UNLOCKS.lab || state.rivals.some((r) => r.lab) };

/** `setup(state, stage)`: rival labs whose opening week has passed; at stage 7 the player's own lab, built and running. */
export function setup(state, stage) {
  for (const r of state.rivals) {
    const def = rivalDef(r.id);
    if (!def?.lab || state.week < def.lab.fromWeek || r.lab) continue;
    r.lab = { capability: round(clamp((state.week - def.lab.fromWeek) * def.lab.rate * state.difficulty, 0, TUNING.rival.heldAt), 2), alignment: def.lab.alignment, slowed: 0 };
  }
  if (stage < UNLOCKS.race || state.company.lab?.built) return;
  const lab = freshLab();
  lab.built = true;
  lab.buildWeeksLeft = 0;
  lab.capability = TUNING.setup.capability;
  lab.compute = TUNING.setup.compute;
  lab.budgetPerWeek = lab.compute * TUNING.budgetPerCompute;
  state.company.lab = lab;
}

/** Things the HUD should flag. */
export function alerts(state) {
  const lab = state.company?.lab;
  const out = [];
  if (lab?.built && lab.paused > 0) out.push({ id: 'lab.paused', tone: 'warn', text: `The lab is paused for ${lab.paused} more weeks.`, app: 'lab' });
  const leader = leadingRival(state);
  if (leader && leader.capability >= 90) out.push({ id: 'lab.rival', tone: 'bad', text: `${leader.name} is weeks from the Singularity.`, app: 'lab' });
  return out;
}

export const selectors = {
  /**
   * The Lab app: `{ exists, built, buildWeeksLeft, buildCost, canBuild, buildReason?, capability, alignment, compute, computeMax,
   * computePrice, computeLeft, researchers, budgetPerWeek, budgetFull, budgetMax, safetyShare, policies, incidents, paused,
   * pausesLeft, finalChoice, finalChoiceAt, weeklyGain, costPerWeek, race }` (`race`: see `selectors.race`). Null without a company.
   */
  labView(state) {
    const c = state.company;
    if (!c) return null;
    const lab = c.lab;
    const refusal = lab ? (lab.built ? 'The lab is already built.' : 'The lab is under construction.') : buildCheck(state);
    return {
      exists: Boolean(lab),
      built: Boolean(lab?.built),
      buildWeeksLeft: lab?.buildWeeksLeft ?? TUNING.buildWeeks,
      buildCost: TUNING.buildCost,
      canBuild: !refusal,
      buildReason: refusal ?? undefined,
      capability: lab?.capability ?? 0,
      alignment: lab?.alignment ?? 0,
      compute: lab?.compute ?? 0,
      computeMax: TUNING.compute.max,
      computePrice: computePrice(state),
      computeLeft: computeLeft(state),
      researchers: lab?.researchers ?? 0,
      budgetPerWeek: lab?.budgetPerWeek ?? 0,
      budgetFull: (lab?.compute ?? 0) * TUNING.budgetPerCompute,
      budgetMax: TUNING.budgetMax,
      safetyShare: lab?.safetyShare ?? 0,
      policies: { ...(lab?.policies ?? {}) },
      incidents: lab?.incidents ?? 0,
      paused: lab?.paused ?? 0,
      pausesLeft: TUNING.pause.max - (lab?.pauses ?? 0),
      finalChoice: lab?.finalChoice ?? null,
      finalChoiceAt: LAB.finalChoiceAt,
      weeklyGain: weeklyGain(state),
      costPerWeek: costPerWeek(state),
      race: raceView(state),
    };
  },
};

function botRace(state, api, policy) {
  const c = state.company;
  const lab = c.lab;
  if (c.stage >= UNLOCKS.lab && !lab) {
    const burn = Math.max(0, -finance.netPerWeek(state));
    const reserve = policy === 'reckless' ? burn * 8 : burn * 80 + finance.burnPerWeek(state) * 8;
    if (c.cash >= TUNING.buildCost + reserve) api.go('singularity-site', 'lab/build');
    return;
  }
  if (!lab?.built || c.stage < UNLOCKS.race) return;
  const safety = policy === 'reckless' ? 0 : 0.3;
  if (lab.safetyShare !== safety) api.act({ type: 'lab/setBudget', safetyShare: safety });
  if (policy !== 'reckless') for (const p of LAB_POLICIES) if (!lab.policies[p]) api.act({ type: 'lab/setPolicy', policy: p, on: true });
  const net = finance.netPerWeek(state);
  if (policy !== 'reckless') {
    // Fund the lab fully while the bank can take it; throttle it before it sinks the company.
    const full = lab.compute * TUNING.budgetPerCompute;
    const atFull = net + lab.budgetPerWeek - full;
    const want = Math.round(atFull >= 0 || c.cash / Math.max(1, -atFull) > 40 ? full : full * 0.25);
    if (lab.budgetPerWeek !== want) api.act({ type: 'lab/setBudget', budgetPerWeek: want });
  }
  const units = Math.min(computeLeft(state), TUNING.compute.max - lab.compute, policy === 'reckless' ? 10 : 5);
  const perUnit = TUNING.budgetPerCompute + TUNING.compute.upkeep;
  const carry = net + finance.costs(state).compute + c.cash / 150;
  const burn = Math.max(0, -net);
  const reserve = policy === 'reckless' ? burn * 8 : burn * 80 + finance.burnPerWeek(state) * 8;
  if (units >= 1 && (policy === 'reckless' || (lab.compute + units) * perUnit <= carry) && c.cash > computeCost(state, units) * 1.3 + reserve) api.act({ type: 'lab/buyCompute', units });
}

export const bot = {
  competent: (state, api) => botRace(state, api, 'competent'),
  reckless: (state, api) => botRace(state, api, 'reckless'),
  bootstrap: (state, api) => botRace(state, api, 'bootstrap'),
  answers: {
    'lab/final': (state, modal, policy) => {
      const open = modal.choices.filter((ch) => !ch.disabled).map((ch) => ch.id);
      const first = (...ids) => ids.find((x) => open.includes(x)) ?? open[0];
      if (policy === 'reckless') return first('finish');
      if (policy === 'passive') return first('pause', 'finish');
      const lab = state.company.lab;
      const rival = leadingRival(state);
      // Finish when it is safe, or when somebody less careful is about to get there first.
      return lab.alignment >= LAB.goldenAlignment || (rival && rival.capability >= 97) ? first('finish') : first('pause', 'finish');
    },
  },
};
