// The team: named key people, anonymous departments, candidates, culture,
// morale, layoffs and poaching.

import { ROLES, CULTURE, UNLOCKS, CAPS } from '../constants.js';
import { makePerson, makeSam, BASE_SALARY, ROLE_NAMES, TRAITS } from '../data/people.js';
import { venue } from '../data/venues.js';
import { district } from '../data/districts.js';
import { rivalDef } from '../data/rivals.js';
import { clamp, round, happen, toast, fail, ok, num, uid as newId, chance, int, pick, peak, bump, capEnd } from '../kit.js';
import { money } from '../format.js';
import { startDuel } from '../duel.js';
import * as economy from './economy.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as scrutiny from './scrutiny.js';
import * as rivals from './rivals.js';

export const id = 'team';

export const TUNING = {
  weeksPerYear: 48,
  /** Skill of anonymous staff hired in batches. */
  staffSkill: 5,
  /** Cost of hiring: weeks of the person's salary (recruiters, laptops, the welcome hoodie). */
  hireCostWeeks: 2,
  batchMax: 50,
  jobBoard: { costWeeks: 0.5, minCost: 300, candidates: 3, cooldown: 2 },
  candidateWeeks: 10,
  /** A candidate turns up by themselves this often once hiring is unlocked (chance per week). */
  walkIn: 0.2,
  morale: {
    start: 70,
    base: 62,
    drift: 0.12,
    hours: { chill: 6, normal: 0, crunch: -10 },
    remote: { remote: 3, hybrid: 1, office: -1 },
    equity: { stingy: -5, standard: 0, generous: 5 },
    mission: { money: -2, product: 2, world: 4 },
    lowRunway: -8,
    lowRunwayWeeks: 8,
    perMentor: 2,
    crowded: -6,
  },
  /** Output multipliers of the culture settings. */
  output: { remote: { remote: 0.92, hybrid: 1, office: 1.06 }, moraleFloor: 0.6, moraleSpan: 0.6 },
  /** Equity pool the culture promises (fraction of the company set aside for employees). */
  equityPool: { stingy: 0.05, standard: 0.1, generous: 0.18 },
  loyalty: { drift: 0.6, quitBelow: 15, quitChance: 0.2 },
  retain: { bonusWeeks: 6, loyalty: 25 },
  layoff: { morale: -18, employer: -8, public: -4 },
  severanceWeeks: 2,
  poach: { energy: 20, scrutiny: 6 },
  scout: { energy: 10 },
  /** Executives hire this many people a week toward the plan of their department. */
  execHiresPerWeek: 3,
  execMoraleFloor: 45,
};

const ZERO = () => Object.fromEntries(ROLES.map((r) => [r, 0]));

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  state.company.team = {
    key: [],
    headcount: ZERO(),
    avgSkill: Object.fromEntries(ROLES.map((r) => [r, TUNING.staffSkill])),
    morale: TUNING.morale.start,
    culture: { remote: 'office', hours: 'normal', equity: 'standard', mission: 'product' },
    candidates: [],
    openRoles: ZERO(),
    jobBoardWeek: -99,
  };
}

export function migrate(state) {
  const t = state.company?.team;
  if (!t) return;
  t.openRoles ??= ZERO();
  t.jobBoardWeek ??= -99;
  t.candidates ??= [];
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const c = state.company;
  const t = c.team;
  const M = TUNING.morale;

  // Morale drifts toward what the culture and the company's situation deserve.
  let target = M.base + M.hours[t.culture.hours] + M.remote[t.culture.remote] + M.equity[t.culture.equity] + M.mission[t.culture.mission];
  if (c.stage >= 2 && finance.runwayWeeks(state) < M.lowRunwayWeeks) target += M.lowRunway;
  if (teamSize(state) > finance.hqCapacity(state)) target += M.crowded;
  target += t.key.filter((p) => p.traits.includes('mentor')).length * M.perMentor;
  target += (scrutiny.rep(state, 'employer') - 50) * 0.15;
  if (ROLES.some((r) => hasExec(state, r))) target = Math.max(target, TUNING.execMoraleFloor);
  t.morale = round(clamp(t.morale + (target - t.morale) * M.drift, 0, 100), 2);

  // Named people: loyalty follows morale; the unhappy ones leave.
  for (const person of [...t.key]) {
    if (person.fixed) continue;
    const trait = person.traits.reduce((sum, tr) => sum + (TRAITS.find((x) => x.id === tr)?.effect.loyalty ?? 0), 0);
    person.morale = round(clamp(person.morale + (t.morale - person.morale) * 0.2, 0, 100), 1);
    person.loyalty = round(clamp(person.loyalty + ((t.morale - 55) / 25 + trait) * TUNING.loyalty.drift, 0, 100), 1);
    if (person.loyalty < TUNING.loyalty.quitBelow && chance(state, TUNING.loyalty.quitChance)) {
      removeKeyPerson(state, person.id, 'quit');
      toast(state, `${person.name} has quit.`, 'bad');
    }
  }

  // Candidates do not wait forever.
  t.candidates = t.candidates.filter((p) => state.week - p.week < TUNING.candidateWeeks);
  if (c.stage >= UNLOCKS.hires && t.candidates.length < 3 && chance(state, TUNING.walkIn)) addCandidate(state, { from: 'inbound' });

  // Executives hire toward the plan of their department.
  for (const role of ROLES) {
    if (t.openRoles[role] <= 0 || !hasExec(state, role)) continue;
    const room = Math.max(0, finance.hqCapacity(state) - teamSize(state));
    const n = Math.min(t.openRoles[role], TUNING.execHiresPerWeek, room);
    if (n > 0 && finance.spend(state, hireCost(state, role) * n, 'payroll')) {
      t.headcount[role] += n;
      t.openRoles[role] -= n;
    }
  }
  peak(state, 'peakTeam', teamSize(state));
}

// ---------------------------------------------------------------- readers ---

/** Everyone at the company, the founder included. */
export function teamSize(state) {
  return 1 + staffCount(state);
}

/** Everyone on the payroll (named people and departments), without the founder. */
export function staffCount(state) {
  const t = state.company?.team;
  if (!t) return 0;
  return t.key.length + ROLES.reduce((sum, r) => sum + t.headcount[r], 0);
}

/** Yearly market salary of an average person in a role, here and now. */
export function salaryFor(state, role) {
  const d = district(venue(state.company.hq)?.district ?? 'garage');
  return Math.round(BASE_SALARY[role] * economy.multiplier(state, 'salary') * d.salary);
}

/** What the team costs per week. */
export function payrollPerWeek(state) {
  const t = state.company?.team;
  if (!t) return 0;
  const named = t.key.reduce((sum, p) => sum + p.salary, 0);
  const staff = ROLES.reduce((sum, r) => sum + t.headcount[r] * salaryFor(state, r), 0);
  return Math.round((named + staff) / TUNING.weeksPerYear);
}

/** What it costs to bring one more person into a department. */
export function hireCost(state, role) {
  return Math.round((salaryFor(state, role) / TUNING.weeksPerYear) * TUNING.hireCostWeeks);
}

/**
 * What a department produces per week, in skill points: every named person's skill in the role
 * (their own department counts fully, the others a little) plus the anonymous staff, scaled by
 * morale and the remote setting.
 */
export function output(state, role) {
  const t = state.company?.team;
  if (!t) return 0;
  let points = 0;
  for (const p of t.key) {
    const trait = p.traits.reduce((m, tr) => m * (TRAITS.find((x) => x.id === tr)?.effect.output ?? 1), 1);
    points += (p.role === role ? p.skills[role] : p.skills[role] * 0.15) * trait;
  }
  points += t.headcount[role] * t.avgSkill[role] * 0.6;
  const O = TUNING.output;
  return round(points * O.remote[t.culture.remote] * (O.moraleFloor + (t.morale / 100) * O.moraleSpan), 2);
}

/** Is there an executive running this department? */
export function hasExec(state, role) {
  return Boolean(state.company?.team?.key.some((p) => p.exec && p.role === role));
}

/** A named person on the team (undefined when not there). */
export function person(state, personId) {
  return state.company?.team?.key.find((p) => p.id === personId);
}

// --------------------------------------------------------------- mutators ---

/** Team morale, 0..100. */
export function changeMorale(state, d) {
  const t = state.company?.team;
  if (!t) return;
  t.morale = round(clamp(t.morale + num(d), 0, 100), 2);
}

/**
 * Put a candidate on the shortlist.
 * @param {{ role?: string, skill?: number, exec?: boolean, name?: string, from?: string }} [spec]
 * @returns {import('../types.js').Person}
 */
export function addCandidate(state, spec = {}) {
  const t = state.company.team;
  const exec = Boolean(spec.exec) && state.company.stage >= UNLOCKS.executives;
  // A better employer reputation attracts better people.
  const lift = Math.round((scrutiny.rep(state, 'employer') - 50) / 25);
  const skill = spec.skill ?? clamp(int(state, 3, 7) + lift, 1, 10);
  const candidate = makePerson(state, { ...spec, exec, skill, id: newId(state, 'p'), week: state.week });
  t.candidates.push(candidate);
  capEnd(t.candidates, CAPS.candidates);
  return candidate;
}

/** Add a named person to the team (hired, or joined through the story). */
export function addKeyPerson(state, newcomer) {
  const t = state.company.team;
  if (t.key.some((p) => p.id === newcomer.id)) return newcomer;
  t.key.push({ ...newcomer, week: state.week });
  happen(state, 'team.hired', { id: newcomer.id, name: newcomer.name, title: newcomer.title, role: newcomer.role });
  peak(state, 'peakTeam', teamSize(state));
  return newcomer;
}

/** Sam Park joins as co-founder (Act 1). */
export function addSam(state) {
  if (person(state, 'sam')) return;
  addKeyPerson(state, makeSam(state.week));
}

/** A named person leaves. `why`: 'fired' | 'quit' | 'poached' | 'layoff'. */
export function removeKeyPerson(state, personId, why = 'quit', data = {}) {
  const t = state.company.team;
  const at = t.key.findIndex((p) => p.id === personId);
  if (at < 0) return null;
  const [gone] = t.key.splice(at, 1);
  if (why === 'poached') happen(state, 'team.poached', { id: gone.id, name: gone.name, ...data });
  else if (why === 'quit') happen(state, 'team.quit', { id: gone.id, name: gone.name });
  return gone;
}

/**
 * Lay off a fraction of the team (anonymous staff first, then named people who are not fixed).
 * @returns {number} how many people left
 */
export function layoff(state, fraction) {
  const t = state.company.team;
  const L = TUNING.layoff;
  fraction = clamp(num(fraction), 0, 1);
  let target = Math.round(staffCount(state) * fraction);
  if (target <= 0) return 0;
  let count = 0;
  let severance = 0;
  // Largest departments first.
  while (target > 0) {
    const role = [...ROLES].sort((a, b) => t.headcount[b] - t.headcount[a])[0];
    if (t.headcount[role] <= 0) break;
    t.headcount[role] -= 1;
    severance += (salaryFor(state, role) / TUNING.weeksPerYear) * TUNING.severanceWeeks;
    target -= 1;
    count += 1;
  }
  while (target > 0) {
    const victim = [...t.key].filter((p) => !p.fixed).sort((a, b) => a.skills[a.role] - b.skills[b.role])[0];
    if (!victim) break;
    removeKeyPerson(state, victim.id, 'layoff');
    target -= 1;
    count += 1;
  }
  if (!count) return 0;
  finance.spend(state, severance, 'payroll', { force: true });
  for (const role of ROLES) t.openRoles[role] = 0;
  changeMorale(state, L.morale * clamp(fraction * 3, 0.4, 1.5));
  scrutiny.changeRep(state, 'employer', L.employer * clamp(fraction * 3, 0.4, 1.5));
  scrutiny.changeRep(state, 'public', L.public);
  bump(state, 'layoffs');
  happen(state, 'team.layoffs', { count });
  toast(state, `${count} ${count === 1 ? 'person was' : 'people were'} laid off.`, 'bad');
  return count;
}

/** Rivals poach: the least loyal named person leaves for `rivalId` (returns them, or null). */
export function poach(state, rivalId) {
  const t = state.company.team;
  const target = [...t.key].filter((p) => !p.fixed).sort((a, b) => a.loyalty - b.loyalty)[0];
  if (!target) {
    // Nobody named to take: some of the staff go instead.
    const role = [...ROLES].sort((a, b) => t.headcount[b] - t.headcount[a])[0];
    const n = Math.min(t.headcount[role], Math.max(1, Math.round(t.headcount[role] * 0.1)));
    t.headcount[role] -= n;
    if (n > 0) changeMorale(state, -3);
    return null;
  }
  changeMorale(state, -4);
  return removeKeyPerson(state, target.id, 'poached', { rival: rivalDef(rivalId)?.name ?? 'a rival' });
}

// ---------------------------------------------------------------- actions ---

function room(state, n = 1) {
  return teamSize(state) + n <= finance.hqCapacity(state);
}

function hire(state, action) {
  const c = state.company;
  const t = c.team;
  if (c.stage < UNLOCKS.hires) return fail('The garage has room for you and a co-founder. Hiring starts at Pre-seed.');
  const at = t.candidates.findIndex((p) => p.id === action.id);
  if (at < 0) return fail('That candidate is no longer on your shortlist.');
  const candidate = t.candidates[at];
  if (candidate.exec && c.stage < UNLOCKS.executives) return fail('Executives join from Series A.');
  if (!room(state)) return fail(`${venue(c.hq).name} is full (${finance.hqCapacity(state)} people). Move to a bigger HQ first.`);
  const cost = Math.round((candidate.salary / TUNING.weeksPerYear) * TUNING.hireCostWeeks);
  if (!finance.spend(state, cost, 'payroll')) return fail(`Hiring ${candidate.name} costs ${money(cost)} up front.`);
  t.candidates.splice(at, 1);
  addKeyPerson(state, candidate);
  toast(state, `${candidate.name} joins as ${candidate.title}.`, 'good');
  return ok({ id: candidate.id });
}

function fire(state, action) {
  const target = person(state, action.id);
  if (!target) return fail('Nobody by that name works here.');
  if (target.fixed) return fail(`You cannot fire ${target.name}. You can only lose him.`);
  finance.spend(state, (target.salary / TUNING.weeksPerYear) * TUNING.severanceWeeks, 'payroll', { force: true });
  removeKeyPerson(state, target.id, 'fired');
  changeMorale(state, -3);
  scrutiny.changeRep(state, 'employer', -1);
  return ok({ id: target.id });
}

function hireBatch(state, action) {
  const c = state.company;
  const t = c.team;
  const role = action.role;
  const count = Math.trunc(num(action.count, 0));
  if (!ROLES.includes(role)) return fail('Pick a department.');
  if (c.stage < UNLOCKS.batchHiring) return fail('Departments open at the Seed stage. Until then you hire people one by one.');
  if (count < 1 || count > TUNING.batchMax) return fail(`Hire between 1 and ${TUNING.batchMax} people at a time.`);
  // With an executive the department hires to plan by itself, even beyond today's room.
  if (hasExec(state, role) && action.plan) {
    t.openRoles[role] = clamp(t.openRoles[role] + count, 0, 5000);
    return ok({ role, planned: t.openRoles[role] });
  }
  if (!room(state, count)) return fail(`There are only ${Math.max(0, finance.hqCapacity(state) - teamSize(state))} free desks at ${venue(c.hq).name}.`);
  const cost = hireCost(state, role) * count;
  if (!finance.spend(state, cost, 'payroll')) return fail(`Hiring ${count} in ${ROLE_NAMES[role]} costs ${money(cost)} up front.`);
  t.headcount[role] += count;
  peak(state, 'peakTeam', teamSize(state));
  happen(state, 'team.grew', { role, count });
  return ok({ role, count });
}

function layoffAction(state, action) {
  const t = state.company.team;
  if (ROLES.includes(action.role)) {
    const count = Math.min(t.headcount[action.role], Math.trunc(num(action.count, 0)));
    if (count < 1) return fail('There is nobody to let go in that department.');
    return ok({ count: layoff(state, count / Math.max(1, staffCount(state))) });
  }
  const fraction = num(action.fraction, 0);
  if (!(fraction > 0 && fraction <= 0.9)) return fail('Say how much of the team to cut (up to 90%).');
  const count = layoff(state, fraction);
  if (!count) return fail('There is nobody to lay off.');
  return ok({ count });
}

function setCulture(state, action) {
  const culture = state.company.team.culture;
  let changed = 0;
  for (const key of Object.keys(CULTURE)) {
    if (action[key] == null) continue;
    if (!CULTURE[key].includes(action[key])) return fail(`"${action[key]}" is not an option for ${key}.`);
  }
  for (const key of Object.keys(CULTURE)) {
    if (action[key] == null || culture[key] === action[key]) continue;
    culture[key] = action[key];
    changed += 1;
  }
  if (!changed) return fail('Nothing would change.');
  return ok({ culture: { ...culture } });
}

function retain(state, action) {
  const target = person(state, action.id);
  if (!target) return fail('Nobody by that name works here.');
  if (target.fixed) return fail(`${target.name} is not going anywhere.`);
  const cost = Math.round((target.salary / TUNING.weeksPerYear) * TUNING.retain.bonusWeeks);
  if (!finance.spend(state, cost, 'payroll')) return fail(`A retention bonus for ${target.name} costs ${money(cost)}.`);
  target.loyalty = clamp(target.loyalty + TUNING.retain.loyalty, 0, 100);
  target.morale = clamp(target.morale + 10, 0, 100);
  return ok({ id: target.id, loyalty: target.loyalty });
}

/** What the job board costs right now. */
export function jobBoardCost(state) {
  return Math.max(TUNING.jobBoard.minCost, Math.round(finance.weekOfMoney(state) * TUNING.jobBoard.costWeeks));
}

function jobBoard(state, action) {
  const c = state.company;
  const J = TUNING.jobBoard;
  if (c.stage < UNLOCKS.jobBoard) return fail('Nobody answers a job ad from a garage. Reach Pre-seed first.');
  if (action.role != null && !ROLES.includes(action.role)) return fail('Pick a department.');
  if (state.week - c.team.jobBoardWeek < J.cooldown) return fail('Your last ad is still running.');
  const cost = jobBoardCost(state);
  if (!finance.spend(state, cost, 'payroll')) return fail(`A job ad costs ${money(cost)}.`);
  c.team.jobBoardWeek = state.week;
  const found = [];
  for (let i = 0; i < J.candidates; i++) found.push(addCandidate(state, { role: action.role, exec: Boolean(action.exec), from: 'jobBoard' }).id);
  return ok({ candidates: found });
}

export const actions = {
  /** `team/hire { id }`: hire a candidate from the shortlist. */
  'team/hire': hire,
  /** `team/fire { id }`: let a named person go. */
  'team/fire': fire,
  /** `team/hireBatch { role, count, plan? }`: add anonymous staff to a department (`plan`: let its executive hire them over time). */
  'team/hireBatch': hireBatch,
  /** `team/layoff { fraction }` or `{ role, count }`. */
  'team/layoff': layoffAction,
  /** `team/setCulture { remote?, hours?, equity?, mission? }`. */
  'team/setCulture': setCulture,
  /** `team/retain { id }`: pay a retention bonus. */
  'team/retain': retain,
  /** `team/jobBoard { role?, exec? }`: pay for three candidates. */
  'team/jobBoard': jobBoard,
};

// ------------------------------------------------------------------ duels ---

export const duelHandlers = {
  /** Recruiting someone from a rival's happy hour. */
  'team/recruit': (state, duel, result) => {
    const rivalId = duel.context.rival;
    if (result.grade === 'fail') {
      rivals.changeRelation(state, rivalId, -3);
      return { text: 'They finish their drink, thank you politely and go back to their desk.' };
    }
    const skill = { pass: 7, strong: 8, legendary: 10 }[result.grade];
    const candidate = addCandidate(state, { role: duel.context.role, skill, from: `poached:${rivalId}` });
    scrutiny.addScrutiny(state, TUNING.poach.scrutiny, 'poaching');
    rivals.changeRelation(state, rivalId, -8);
    founder.gainXp(state, 'charisma', 6);
    return { text: `${candidate.name} is in. They are on your shortlist, waiting for an offer.` };
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'team/scout',
    where: (state, v) => ['cafe', 'cowork', 'university'].includes(v.type) || v.id === 'research-institute',
    describe: (state) => ({
      label: 'Look for talent',
      hint: 'Meet someone worth hiring. They join your shortlist.',
      cost: { energy: TUNING.scout.energy, cash: 0 },
      enabled: state.company.stage >= UNLOCKS.hires,
      reason: state.company.stage >= UNLOCKS.hires ? undefined : 'You cannot pay anyone yet. Reach Pre-seed first.',
      tone: 'neutral',
    }),
    run: (state, v) => {
      const candidate = addCandidate(state, { role: v.type === 'university' ? pick(state, ['eng', 'research']) : v.type === 'lab' ? 'research' : undefined, from: v.id });
      toast(state, `You met ${candidate.name}, ${candidate.title.toLowerCase()}. They are on your shortlist.`, 'good');
      return ok({ candidate: candidate.id });
    },
  },
  {
    id: 'team/poach',
    where: (state, v) => v.type === 'rival' || v.type === 'megacorp',
    describe: (state, v) => {
      const rivalId = v.rival ?? 'omnicorp';
      const active = rivals.rival(state, rivalId)?.active;
      const open = state.company.stage >= UNLOCKS.rivals;
      return {
        label: 'Work their happy hour',
        hint: 'Talk one of their best people into leaving. They will notice.',
        cost: { energy: TUNING.poach.energy, cash: 0 },
        enabled: Boolean(active) && open,
        reason: !open ? 'You have nothing to offer their people yet.' : active ? undefined : 'Nobody here knows who you are yet.',
        tone: 'warn',
      };
    },
    run: (state, v) => {
      const rivalId = v.rival ?? 'omnicorp';
      const def = rivalDef(rivalId);
      const role = pick(state, ['eng', 'eng', 'research', 'sales', 'design']);
      return startDuel(state, {
        kind: 'recruit',
        handler: 'team/recruit',
        title: `Poaching from ${def.name}`,
        venue: v.id,
        opponent: { id: `talent:${rivalId}`, name: 'A star in a branded fleece', role: `${ROLE_NAMES[role]}, ${def.name}`, portrait: int(state, 1, 1_000_000),
          tastes: { growth: 0.8, revenue: 0.4, pmf: 0.8, hype: 0.8, team: 1.5, vision: 1.5 }, toughness: 5, patience: 4 },
        stakes: 'A star hire',
        context: { rival: rivalId, role },
      });
    },
  },
];
