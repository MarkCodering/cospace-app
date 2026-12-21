// The story: five acts, the mission chain, moral choices, Nova, and the
// endings (every ending in the game goes through endGame here).

import { ACTS, ENDINGS as ENDING_IDS } from '../constants.js';
import { MISSIONS, missionDef, MORAL_CHOICES } from '../data/missions.js';
import { TIPS, MOODS } from '../data/nova.js';
import { endingDef } from '../data/endings.js';
import { clamp, round, happen, toast, raise, show, emit, fail, ok, num } from '../kit.js';
import { fill, money } from '../format.js';
import { applyEffects, check } from '../effects.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as funding from './funding.js';
import * as rivals from './rivals.js';

export const id = 'story';

export const TUNING = {
  /** Runway (weeks) under which Nova starts the "Seven Weeks of Runway" mission, and how long before it can come back. */
  sevenWeeks: { runway: 7, minStage: 3, cooldown: 60 },
  moral: { answerWeeks: 6, cooldown: 48 },
  warmthStart: 10,
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.story = {
    act: 1,
    missions: Object.fromEntries(MISSIONS.map((m) => [m.id, { state: 'locked', objectives: {}, startedWeek: null, deadlineWeek: null }])),
    choices: {},
    nova: { built: false, level: 0, warmth: TUNING.warmthStart },
    tutorialStep: 0,
    epilogue: false,
    moral: {},
  };
}

export function migrate(state) {
  const s = state.story;
  if (!s) return init(state);
  for (const m of MISSIONS) s.missions[m.id] ??= { state: 'locked', objectives: {}, startedWeek: null, deadlineWeek: null };
  s.moral ??= {};
  s.epilogue ??= false;
  s.choices ??= {};
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  startMission(state, 'mvp');
}

/** @param {import('../types.js').GameState} state */
export function tick(state, t) {
  const s = state.story;
  const c = state.company;
  const act = ACTS.filter((a) => c.stage >= a.fromStage).at(-1);
  if (act.act > s.act) {
    s.act = act.act;
    happen(state, 'story.act', { act: act.act, title: act.title });
    show(state, { type: 'story', title: `Act ${act.act}: ${act.title}`, body: actLine(act.act), art: 'act' });
  }
  if (s.nova.built) s.nova.level = c.stage;

  progress(state, t.env);

  // Missions that ran out of time.
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state === 'active' && m.deadlineWeek != null && state.week + 1 >= m.deadlineWeek) failMission(state, def, t.env);
    if (state.mode !== 'play') return;
  }

  // Nova notices when the money is nearly gone.
  const seven = s.missions['seven-weeks'];
  const S = TUNING.sevenWeeks;
  if (c.stage >= S.minStage && seven.state !== 'active' && finance.runwayWeeks(state) <= S.runway && (seven.startedWeek == null || state.week - seven.startedWeek >= S.cooldown)) {
    startMission(state, 'seven-weeks');
  }

  // The dilemmas that are not random.
  for (const def of MORAL_CHOICES) {
    const seen = s.moral[def.id];
    if (seen != null && state.week - seen < TUNING.moral.cooldown) continue;
    if (s.choices[def.id] && def.id !== 'layoffs') continue;
    if (state.events.pending.some((m) => m.handler === 'story/moral')) break;
    if (!check(state, def.when, t.env)) continue;
    s.moral[def.id] = state.week;
    raise(state, {
      type: 'story',
      title: def.title,
      body: def.body,
      art: 'moral',
      handler: 'story/moral',
      expiresWeek: state.week + TUNING.moral.answerWeeks,
      data: { choiceId: def.id },
      choices: def.options.map((o) => ({ id: o.id, label: o.label, hint: o.hint, tone: o.tone ?? 'neutral' })),
    });
    break;
  }
}

function actLine(act) {
  return {
    2: 'The garage is behind you. Now there are investors, hires and, somewhere out there, people who want what you have.',
    3: 'Product-market fit. Everything that was hard is now hard and fast.',
    4: 'A billion dollars. The board is larger, the stakes are public and the knives are polite.',
    5: 'The lab is open. From here on it is about what you build, and what it becomes.',
  }[act] ?? 'A workbench, a laptop and a big idea.';
}

/** @param {import('../types.js').GameState} state */
export function onHappenings(state, list) {
  if (state.mode !== 'play') return;
  const s = state.story;
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state !== 'active') continue;
    for (const objective of def.objectives) {
      if (!objective.count || m.objectives[objective.id] === true) continue;
      const hits = list.filter((h) => h.type === objective.count.type && Object.entries(objective.count.where ?? {}).every(([k, v]) => h[k] === v)).length;
      if (hits) m.objectives[objective.id] = Math.min(objective.count.n, (m.objectives[objective.id] || 0) + hits);
    }
  }
  progress(state, {});
}

/** Start what can start, tick off what is done, finish what is complete. */
function progress(state, env) {
  const s = state.story;
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state === 'locked' && !def.manual && (def.after ?? []).every((dep) => s.missions[dep]?.state === 'done') && check(state, def.when, env)) startMission(state, def.id);
    if (m.state !== 'active') continue;
    let all = true;
    for (const objective of def.objectives) {
      if (m.objectives[objective.id] === true) continue;
      const done = objective.count ? (m.objectives[objective.id] || 0) >= objective.count.n : check(state, objective.check, env);
      if (done) m.objectives[objective.id] = true;
      else all = false;
    }
    if (all) completeMission(state, def, env);
    if (state.mode !== 'play') return;
  }
}

function completeMission(state, def, env) {
  const m = state.story.missions[def.id];
  m.state = 'done';
  m.doneWeek = state.week;
  emit(state, { kind: 'mission', id: def.id, state: 'done' });
  happen(state, 'mission.done', { id: def.id, title: def.title });
  toast(state, `Mission complete: ${def.title}`, 'good');
  applyEffects(state, def.reward, env);
}

function failMission(state, def, env) {
  const m = state.story.missions[def.id];
  m.state = 'failed';
  emit(state, { kind: 'mission', id: def.id, state: 'failed' });
  happen(state, 'mission.failed', { id: def.id, title: def.title });
  toast(state, `Mission failed: ${def.title}`, 'bad');
  applyEffects(state, def.fail, env);
}

// ---------------------------------------------------------------- readers ---

function objectiveView(def, m, objective) {
  const value = m.objectives[objective.id];
  return {
    id: objective.id,
    text: objective.text,
    done: value === true,
    venue: objective.venue ?? null,
    progress: objective.count ? { n: value === true ? objective.count.n : value || 0, of: objective.count.n } : null,
  };
}

/**
 * The active missions for the HUD, newest first.
 * @returns {{ id: string, title: string, brief: string, giver: string, act: number, weeksLeft: number|null,
 *   objectives: { id: string, text: string, done: boolean, venue: string|null, progress: { n: number, of: number }|null }[] }[]}
 */
export function objectives(state) {
  const s = state.story;
  if (!s || state.mode === 'create') return [];
  return MISSIONS.filter((def) => s.missions[def.id].state === 'active')
    .sort((a, b) => s.missions[b.id].startedWeek - s.missions[a.id].startedWeek)
    .map((def) => {
      const m = s.missions[def.id];
      return {
        id: def.id,
        title: def.title,
        brief: def.brief,
        giver: def.giver,
        act: def.act,
        weeksLeft: m.deadlineWeek == null ? null : Math.max(0, m.deadlineWeek - state.week),
        objectives: def.objectives.map((o) => objectiveView(def, m, o)),
      };
    });
}

/** Every mission with its state, for the missions app. */
export function missionViews(state) {
  const s = state.story;
  return MISSIONS.map((def) => {
    const m = s.missions[def.id];
    return { id: def.id, act: def.act, title: def.title, brief: def.brief, giver: def.giver, state: m.state, startedWeek: m.startedWeek, deadlineWeek: m.deadlineWeek, objectives: def.objectives.map((o) => objectiveView(def, m, o)) };
  });
}

/** What Nova would say right now: `{ id, text, app?, venue? }`, or null before she is built. */
export function novaTip(state, env = {}) {
  if (!state.story?.nova.built || !state.company) return null;
  let best = null;
  for (const tip of TIPS) {
    if ((!best || tip.priority > best.priority) && check(state, tip.when, env)) best = tip;
  }
  return best ? { id: best.id, text: best.text, app: best.app ?? null, venue: best.venue ?? null } : null;
}

/** How Nova feels about the founder: `{ id: 'warm'|'neutral'|'cold', text }`. */
export function novaMood(state) {
  const warmth = state.story?.nova.warmth ?? 0;
  const mood = MOODS.find((m) => warmth >= m.min) ?? MOODS.at(-1);
  return { id: mood.id, text: mood.text };
}

// --------------------------------------------------------------- mutators ---

/** Start a mission (also used for the ones marked `manual`). Returns false when it cannot start. */
export function startMission(state, missionId) {
  const def = missionDef(missionId);
  const m = state.story.missions[missionId];
  if (!def || !m || m.state === 'active') return false;
  if (m.state === 'done' && !def.manual) return false;
  m.state = 'active';
  m.objectives = {};
  m.startedWeek = state.week;
  m.deadlineWeek = def.deadline ? state.week + def.deadline : null;
  emit(state, { kind: 'mission', id: def.id, state: 'active' });
  happen(state, 'mission.started', { id: def.id, title: def.title });
  return true;
}

/** Nova's warmth, −100..100. */
export function changeWarmth(state, d) {
  const nova = state.story.nova;
  nova.warmth = round(clamp(nova.warmth + num(d), -100, 100), 1);
}

/** Record a story choice (`choiceId` → `optionId`). */
export function setChoice(state, choiceId, optionId) {
  state.story.choices[choiceId] = optionId;
}

/** Nova comes online (Act 1). */
export function buildNova(state) {
  const nova = state.story.nova;
  if (nova.built) return;
  nova.built = true;
  nova.level = state.company?.stage ?? 1;
  happen(state, 'nova.built', {});
}

/** The numbers shown on the ending screen. */
function endingStats(state, endingId) {
  const c = state.company;
  const owns = c && endingId !== 'walkaway' && endingId !== 'bankrupt';
  const valuation = c ? finance.valuation(state) : 0;
  return {
    weeks: state.week,
    stage: c?.stage ?? 0,
    valuation: endingId === 'bankrupt' ? 0 : valuation,
    netWorth: Math.round(founder.personalWealth(state) + (owns ? funding.founderStake(state) * valuation : 0)),
    peakValuation: c?.stats.peakValuation ?? 0,
    peakMrr: c?.stats.peakMrr ?? 0,
    peakCustomers: c?.stats.peakCustomers ?? 0,
    peakTeam: c?.stats.peakTeam ?? 0,
    raised: c?.raisedTotal ?? 0,
    philanthropy: state.founder.philanthropy,
    warmth: state.story.nova.warmth,
    capability: c?.lab?.capability ?? 0,
    alignment: c?.lab?.alignment ?? 0,
    missions: Object.values(state.story.missions).filter((m) => m.state === 'done').length,
    companies: state.founder.companies,
  };
}

/**
 * End the career. Every ending goes through here.
 * @param {import('../types.js').EndingId} endingId
 * @param {{ winner?: string, winnerAlignment?: number, buyer?: string, price?: number, reason?: string }} [extra]
 * @returns {object|null} `state.ending`, or null when the game had already ended
 */
export function endGame(state, endingId, extra = {}) {
  if (state.mode === 'ended' || !ENDING_IDS.includes(endingId)) return null;
  const def = endingDef(endingId);
  const leader = rivals.leadingLab(state);
  const winner = extra.winner ?? (endingId === 'second' ? leader?.name ?? 'Omnicorp' : state.company?.name);
  const stats = endingStats(state, endingId);
  let text = fill(def.text, { founder: state.founder.name, company: state.company?.name ?? 'the company', winner, netWorth: money(stats.netWorth) });
  if (endingId === 'second') {
    const careful = (extra.winnerAlignment ?? leader?.alignment ?? 30) >= 70;
    text += careful ? ' They were careful, at least. The future is somebody else\u2019s, and it is mostly kind.' : ' They were not careful. The future is somebody else\u2019s, and it is in a hurry.';
  }
  if (endingId === 'walkaway' && extra.price) text += ` The price was ${money(extra.price)}; your share came to ${money(extra.payout ?? 0)}.`;
  if (state.story.nova.built) text += ` ${novaMood(state).text}`;
  state.ending = { id: endingId, week: state.week, title: def.title, text, stats, winner: winner ?? null, tone: def.tone, win: def.win };
  state.mode = 'ended';
  state.events.pending = [];
  state.duel = null;
  state.conflicts = state.conflicts ?? [];
  happen(state, 'game.ended', { id: endingId, title: def.title });
  const choices = [{ id: 'newGamePlus', label: 'New Game+', hint: 'Keep your stats and some of your wealth. The rivals get harder.', action: { type: 'game/newGamePlus' } }];
  if (def.failure || endingId === 'walkaway') choices.push({ id: 'foundAgain', label: 'Found a new company', hint: 'Same founder, same city, a new idea.', action: { type: 'game/foundAgain' } });
  choices.push({ id: 'epilogue', label: 'Keep exploring the city', hint: 'The clock stays stopped.', action: { type: 'game/epilogue' } });
  show(state, { type: 'ending', title: def.title, body: text, art: `ending-${endingId}`, tone: def.tone, data: { ending: endingId, stats }, choices });
  emit(state, { kind: 'save' });
  return state.ending;
}

/** `game/epilogue`: roam the city after the ending. */
export function startEpilogue(state) {
  state.story.epilogue = true;
  return ok({ epilogue: true });
}

// ---------------------------------------------------------------- actions ---

function resolveMoral(state, choiceId, optionId, env) {
  const def = MORAL_CHOICES.find((c) => c.id === choiceId);
  const option = def?.options.find((o) => o.id === optionId);
  if (!option) return fail('That is not one of the options.');
  setChoice(state, def.id, option.id);
  applyEffects(state, option.effects, env);
  happen(state, 'story.chose', { choice: def.id, option: option.id });
  return ok({ choice: def.id, option: option.id });
}

function choose(state, action, env) {
  const at = state.events.pending.findIndex((m) => m.handler === 'story/moral' && m.data?.choiceId === action.id);
  if (at < 0) return fail('That decision is not in front of you.');
  const result = resolveMoral(state, action.id, action.option, env);
  if (result.ok) {
    const still = state.events.pending.findIndex((m) => m.handler === 'story/moral' && m.data?.choiceId === action.id);
    if (still >= 0) state.events.pending.splice(still, 1);
  }
  return result;
}

export const actions = {
  /** `story/choose { id, option }`: answer a moral choice ('layoffs', 'unsafeRelease') by its id. */
  'story/choose': choose,
};

export const choiceHandlers = {
  'story/moral': (state, modal, optionId, env) => resolveMoral(state, modal.data.choiceId, optionId, env),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'story/nova',
    where: (state, v) => Boolean(v.home) && state.story.nova.built,
    describe: (state, v, env) => ({ label: 'Ask Nova', hint: novaTip(state, env)?.text ?? '', cost: { energy: 0, cash: 0 }, enabled: true, tone: 'neutral', spot: 'nova' }),
    run: (state, v, payload, env) => {
      const tip = novaTip(state, env);
      if (tip) emit(state, { kind: 'toast', text: `Nova: ${tip.text}`, tone: 'info' });
      return ok({ tip });
    },
  },
];
