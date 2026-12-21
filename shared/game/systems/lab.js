// The frontier AI lab and the Race to Singularity: capability against
// alignment, compute bought on a tight market, incidents, the final choice,
// and the finish line (for the player or for a rival).

import { LAB, LAB_POLICIES, LAB_FINAL_CHOICES, UNLOCKS } from '../constants.js';
import { industry } from '../data/industries.js';
import { clamp, round, happen, toast, raise, show, world, celebrate, fail, ok, num, chance } from '../kit.js';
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
  pause: { weeks: 12, alignment: 15 },
  finishBoost: 1.4,
  milestones: [25, 50, 75, 90],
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

  // Somebody else may get there first.
  const leader = rivals.leadingLab(state);
  if (state.mode === 'play' && leader && leader.capability >= LAB.finish) {
    story.endGame(state, 'second', { winner: leader.name, winnerFounder: leader.founder, winnerAlignment: leader.alignment, reason: 'rivalFinished' });
  }
}

function race(state, lab, t) {
  const c = state.company;
  if (t.quarterEnd) lab.bought = 0;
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
    let align = lab.safetyShare * TUNING.safety.alignment - gained * TUNING.drag;
    for (const p of LAB_POLICIES) if (lab.policies[p]) align += TUNING.policy[p].alignment;
    lab.alignment = round(clamp(lab.alignment + align, 0, 100), 2);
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
  return Math.round(C.price * (1 + bought * C.perUnitBought) * (1 + rivals.labs(state).length * C.perRivalLab));
}

/** Units of compute still for sale this quarter. */
export function computeLeft(state) {
  return Math.max(0, TUNING.compute.supplyPerQuarter - (state.company?.lab?.bought ?? 0));
}

/**
 * The race for the interface.
 * @returns {{ you: { capability: number, alignment: number, paused: number, finalChoice: string|null } | null,
 *   rivals: { id: string, name: string, capability: number, alignment: number }[], leader: 'you'|string|null }}
 */
export function raceView(state) {
  const lab = state.company?.lab;
  const you = lab?.built ? { capability: lab.capability, alignment: lab.alignment, paused: lab.paused, finalChoice: lab.finalChoice } : null;
  const others = rivals.labs(state);
  const best = others[0];
  const leader = you && (!best || you.capability >= best.capability) ? 'you' : best?.id ?? null;
  return { you, rivals: others, leader };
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
    finalChoice: null,
  };
}

// ---------------------------------------------------------------- actions ---

function buildCheck(state) {
  const c = state.company;
  if (c.lab) return c.lab.built ? 'The lab is already built.' : 'The lab is under construction.';
  if (c.stage < UNLOCKS.lab) return 'A frontier lab is for Titans. Go public or reach a $10B valuation first.';
  if (state.location.at !== 'singularity-site') return 'Break ground at the Singularity Labs Site in Oakline.';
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
  if (action.budgetPerWeek != null) {
    const budget = Math.round(num(action.budgetPerWeek, -1));
    if (budget < 0 || budget > TUNING.budgetMax) return fail(`The lab budget can be anything from $0 to ${money(TUNING.budgetMax)} a week.`);
    lab.budgetPerWeek = budget;
  }
  if (action.safetyShare != null) {
    const safety = num(action.safetyShare, -1);
    if (safety < 0 || safety > 1) return fail('The safety share is a fraction between 0 and 1.');
    lab.safetyShare = round(safety, 2);
  }
  return ok({ budgetPerWeek: lab.budgetPerWeek, safetyShare: lab.safetyShare });
}

function buyCompute(state, action) {
  const lab = state.company.lab;
  const units = Math.trunc(num(action.units, 0));
  if (!lab?.built) return fail('There is no lab to put the chips in.');
  if (units < 1) return fail('Buy at least one unit.');
  if (units > computeLeft(state)) return fail(computeLeft(state) ? `Only ${computeLeft(state)} units are left in the city this quarter.` : 'The city is sold out of compute until next quarter.');
  if (lab.compute + units > TUNING.compute.max) return fail('The site cannot power any more than that.');
  let cost = 0;
  const C = TUNING.compute;
  const base = C.price * (1 + rivals.labs(state).length * C.perRivalLab);
  for (let i = 0; i < units; i++) cost += base * (1 + (lab.bought + i) * C.perUnitBought);
  cost = Math.round(cost);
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
  if (!LAB_POLICIES.includes(action.policy)) return fail('That is not a lab policy.');
  lab.policies[action.policy] = Boolean(action.on);
  return ok({ policy: action.policy, on: lab.policies[action.policy] });
}

function finalChoice(state, action) {
  const c = state.company;
  const lab = c.lab;
  if (!LAB_FINAL_CHOICES.includes(action.choice)) return fail('That is not one of the four choices.');
  if (!lab?.built || lab.capability < LAB.finalChoiceAt) return fail(`The final choice opens at Capability ${LAB.finalChoiceAt}.`);
  if (lab.finalChoice === 'finish') return fail('You have already decided to finish the race.');
  const pending = state.events.pending.findIndex((m) => m.handler === 'lab/final');
  if (pending >= 0) state.events.pending.splice(pending, 1);
  if (action.choice === 'finish') {
    lab.finalChoice = 'finish';
    lab.paused = 0;
    toast(state, 'Full speed. Whatever is at the end of this, you will be the first to meet it.', 'warn');
  } else if (action.choice === 'pause') {
    lab.finalChoice = 'pause';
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
  /** `lab/build`: break ground at the Singularity Labs Site (stage 6+). */
  'lab/build': build,
  /** `lab/setBudget { budgetPerWeek?, safetyShare? }` */
  'lab/setBudget': setBudget,
  /** `lab/buyCompute { units }`: the quarterly compute market. */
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
    id: 'lab/build',
    where: (state, v) => v.type === 'site' && !state.company.lab,
    describe: (state) => {
      const refusal = buildCheck(state);
      // The action pays for itself (the cost is too large to treat as an activity fee).
      return { label: 'Break ground on the lab', hint: `${money(TUNING.buildCost)} and ${TUNING.buildWeeks} weeks of construction.`, cost: { energy: 0, cash: 0 }, enabled: !refusal, reason: refusal ?? undefined, tone: 'good' };
    },
    run: (state) => build(state),
  },
  {
    id: 'lab/compute',
    where: (state, v) => v.type === 'datacenter',
    describe: (state) => {
      const built = isBuilt(state);
      const left = computeLeft(state);
      const price = computePrice(state);
      return {
        label: 'Buy compute',
        hint: built ? `${money(price)} a unit right now. ${left} units left in the city this quarter.` : 'Racks of chips, sold by the quarter to whoever pays most.',
        cost: { energy: 0, cash: 0 },
        enabled: built && left > 0,
        reason: !built ? 'You have no lab to put them in.' : left > 0 ? undefined : 'Sold out until next quarter.',
        tone: 'neutral',
        options: [1, 5, 10, 20].map((n) => ({ id: String(n), label: `${n} unit${n === 1 ? '' : 's'}`, hint: `About ${money(price * n)}`, enabled: built && n <= left, reason: n <= left ? undefined : 'Not that many left.' })),
      };
    },
    run: (state, v, payload) => buyCompute(state, { units: Number(payload.option ?? 1) }),
  },
];
