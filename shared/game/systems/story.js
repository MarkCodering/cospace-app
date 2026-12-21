// The story: five acts, the mission chain, moral choices, Nova, and the
// endings (every ending in the game goes through endGame here).

import { ACTS, ENDINGS as ENDING_IDS, APPS, CAPS, LAB, TOTAL_WEEKS } from '../constants.js';
import { MISSIONS, missionDef, MORAL_CHOICES } from '../data/missions.js';
import { TIPS, MOODS } from '../data/nova.js';
import { endingDef } from '../data/endings.js';
import { clamp, round, happen, toast, sound, raise, dismiss, show, emit, fail, ok, num, own, capEnd } from '../kit.js';
import { fill, money } from '../format.js';
import { applyEffects, check, compare } from '../effects.js';
import { table, listOf } from '../registry.js';
import * as duel from '../duel.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as funding from './funding.js';
import * as lab from './lab.js';

export const id = 'story';

export const TUNING = {
  /** Runway (weeks) under which Nova starts the "Seven Weeks of Runway" mission, and how long before it can come back. */
  sevenWeeks: { runway: 7, minStage: 3, cooldown: 60 },
  moral: { answerWeeks: 6, cooldown: 48 },
  warmthStart: 10,
  /** The stage from which each phone app is on the home screen (G.4). Apps that depend on more than the stage are exported as `apps` by their system. */
  apps: { boardroom: 1, missions: 1, product: 1, money: 1, citymap: 1, inbox: 1, settings: 1, team: 2, life: 2, growth: 3, rivals: 3, news: 3, richlist: 3, corp: 5 },
  /** What goes on the timeline: happening type → the line (slots from the happening's data). */
  timeline: {
    'company.created': 'Founded {name}',
    'product.launched': 'Launched the product',
    'stage.up': 'Reached {stageName}',
    'round.closed': '{round} round: {amountText}',
    'company.public': 'Went public at {priceText}',
    'mission.done': '{title}',
    'conflict.ended': '{conflictName} with {winnerName} on top',
    'lab.built': 'The lab opened',
    'game.ended': '{title}',
  },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.story = {
    act: 1,
    missions: Object.fromEntries(MISSIONS.map((m) => [m.id, { state: 'locked', objectives: {}, startedWeek: null, deadlineWeek: null }])),
    choices: {},
    nova: { built: false, level: 0, warmth: TUNING.warmthStart, candor: 0 },
    timeline: [],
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
  s.timeline ??= [];
  s.nova.candor ??= 0;
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  startMission(state, 'mvp');
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const s = state.story;
  const c = state.company;
  const act = ACTS.filter((a) => c.stage >= a.fromStage).at(-1);
  if (act.act > s.act) {
    s.act = act.act;
    happen(state, 'story.act', { act: act.act, title: act.title });
    show(state, { type: 'story', title: `Act ${act.act}: ${act.title}`, body: actLine(act.act), art: 'act' });
  }
  // Nova grows with the company, and with the model the lab trains (G.11).
  if (s.nova.built) s.nova.level = c.stage + Math.floor((c.lab?.capability ?? 0) / 34);

  progress(state);

  // Missions that ran out of time.
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state === 'active' && m.deadlineWeek != null && state.week + 1 >= m.deadlineWeek) failMission(state, def);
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
    if (!check(state, def.when)) continue;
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
  const s = state.story;
  for (const h of list) {
    const line = own(TUNING.timeline, h.type);
    if (!line) continue;
    s.timeline.push({ week: h.week, type: h.type, text: fill(line, h.data) });
    capEnd(s.timeline, CAPS.timeline);
  }
  if (state.mode !== 'play') return;
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state !== 'active') continue;
    for (const objective of def.objectives) {
      if (!objective.count || m.objectives[objective.id] === true) continue;
      const hits = list.filter((h) => h.type === objective.count.type && Object.entries(objective.count.where ?? {}).every(([k, v]) => h.data[k] === v)).length;
      if (hits) m.objectives[objective.id] = Math.min(objective.count.n, (m.objectives[objective.id] || 0) + hits);
    }
  }
  progress(state);
}

/** Start what can start, tick off what is done, finish what is complete. */
function progress(state) {
  const s = state.story;
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (m.state === 'locked' && !def.manual && (def.after ?? []).every((dep) => s.missions[dep]?.state === 'done') && check(state, def.when)) startMission(state, def.id);
    if (m.state !== 'active') continue;
    let all = true;
    for (const objective of def.objectives) {
      if (m.objectives[objective.id] === true) continue;
      const done = objective.count ? (m.objectives[objective.id] || 0) >= objective.count.n : check(state, objective.check);
      if (done) m.objectives[objective.id] = true;
      else all = false;
    }
    if (all) completeMission(state, def);
    if (state.mode !== 'play') return;
  }
}

function completeMission(state, def) {
  const m = state.story.missions[def.id];
  m.state = 'done';
  m.doneWeek = state.week;
  emit(state, { kind: 'mission', id: def.id, state: 'done' });
  happen(state, 'mission.done', { id: def.id, title: def.title });
  toast(state, `Mission complete: ${def.title}`, 'good');
  applyEffects(state, def.reward);
}

function failMission(state, def) {
  const m = state.story.missions[def.id];
  m.state = 'failed';
  emit(state, { kind: 'mission', id: def.id, state: 'failed' });
  happen(state, 'mission.failed', { id: def.id, title: def.title });
  toast(state, `Mission failed: ${def.title}`, 'bad');
  applyEffects(state, def.fail);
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
  if (!s || state.mode !== 'play') return [];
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

/** What Nova would say right now: `{ id, text, app, venue }`, or null before she is built. Tips: data/nova.js plus every system's `tips` export. */
export function novaTip(state) {
  if (!state.story?.nova.built || !state.company) return null;
  let best = null;
  for (const tip of [...TIPS, ...listOf('tips').map((x) => x.value)]) {
    if ((!best || tip.priority > best.priority) && check(state, tip.when)) best = tip;
  }
  return best ? { id: best.id, text: best.text, app: best.app ?? null, venue: best.venue ?? null } : null;
}

/**
 * The phone apps on the home screen right now (ids of APPS, in that order). The rule of an app is
 * its stage in TUNING.apps, or the `apps = { id: stage | (state) => boolean }` export of the system that owns it.
 */
export function appsUnlocked(state) {
  if (!state?.company) return [];
  const rules = table('apps');
  return APPS.filter((app) => {
    const rule = rules.get(app)?.value;
    return typeof rule === 'function' ? Boolean(rule(state)) : state.company.stage >= (rule ?? Infinity);
  });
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

/** Nova's warmth, −100..100: how the founder treats people. */
export function changeWarmth(state, d) {
  const nova = state.story.nova;
  nova.warmth = round(clamp(nova.warmth + num(d), -100, 100), 1);
}

/** Nova's candor, −100..100: honest choices raise it, shady ones lower it. */
export function changeCandor(state, d) {
  const nova = state.story.nova;
  nova.candor = round(clamp(nova.candor + num(d), -100, 100), 1);
}

/** Record a story choice (`choiceId` → `optionId`). */
export function setChoice(state, choiceId, optionId) {
  if (typeof choiceId === 'string') state.story.choices[choiceId] = optionId;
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
    candor: state.story.nova.candor,
    weeksLeft: Math.max(0, TOTAL_WEEKS - state.week),
    rivalForecast: lab.raceView(state).forecast.rival,
    capability: c?.lab?.capability ?? 0,
    alignment: c?.lab?.alignment ?? 0,
    missions: Object.values(state.story.missions).filter((m) => m.state === 'done').length,
    companies: state.founder.companies,
  };
}

/**
 * End the career. Every ending goes through here.
 * @param {import('../types.js').EndingId} endingId
 * @param {{ winner?: string, winnerAlignment?: number, buyer?: string, price?: number, payout?: number, reason?: string }} [extra]
 *   `reason: 'timeUp'`: the decade ran out with nobody across the line
 * @returns {object|null} `state.ending`, or null when the game had already ended
 */
export function endGame(state, endingId, extra = {}) {
  if (state.mode === 'ended' || typeof endingId !== 'string' || !ENDING_IDS.includes(endingId)) return null;
  const def = endingDef(endingId);
  const leader = lab.leadingRival(state);
  const timeUp = extra.reason === 'timeUp';
  const company = state.company?.name ?? 'the company';
  const winner = extra.winner ?? (endingId === 'second' ? leader?.name ?? 'Omnicorp' : state.company?.name);
  const stats = endingStats(state, endingId);
  let text = fill(def.text, { founder: state.founder.name, company, winner, netWorth: money(stats.netWorth) });
  if (endingId === 'second') {
    const careful = (extra.winnerAlignment ?? leader?.alignment ?? 30) >= LAB.goldenAlignment;
    // Nobody finished: say who was ahead, not who "reached the Singularity first".
    if (timeUp) text = `Ten years, and nobody crossed the line. ${winner} was closest when the decade ended, and the world that follows leans their way. ${company} is still a very good company. It is just no longer the story.`;
    text += careful ? ' They were careful, at least. The future is somebody else\u2019s, and it is mostly kind.' : ' They were not careful. The future is somebody else\u2019s, and it is in a hurry.';
  } else if (timeUp) text = `The decade ran out with ${company} in front, and that turned out to be enough. ${text}`;
  if (endingId === 'walkaway' && extra.price) text += ` The price was ${money(extra.price)}; your share came to ${money(extra.payout ?? 0)}.`;
  if (state.story.nova.built) text += ` ${novaMood(state).text}`;
  state.ending = { id: endingId, week: state.week, title: def.title, text, stats, winner: winner ?? null, tone: def.tone, win: def.win, reason: extra.reason ?? null };
  state.mode = 'ended';
  dismiss(state);
  // An open duel screen is told to close.
  duel.cancel(state);
  happen(state, 'game.ended', { id: endingId, title: def.title });
  sound(state, 'ending');
  const late = stats.weeksLeft < 200;
  const again = { id: 'foundAgain', label: late ? 'Found an epilogue venture' : 'Found a new company', hint: 'Same founder, same city, a new idea.', action: { type: 'game/foundAgain' } };
  const plus = { id: 'newGamePlus', label: 'New Game+', hint: 'Keep your stats and some of your wealth. The rivals get harder.', action: { type: 'game/newGamePlus' } };
  const canAgain = def.failure || endingId === 'walkaway';
  // With little of the decade left, starting over is the main offer (G.14).
  const choices = canAgain ? (late ? [plus, again] : [again, plus]) : [plus];
  choices.push({ id: 'epilogue', label: endingId === 'walkaway' ? 'Walk away' : 'Keep exploring the city', hint: 'The clock stays stopped.', action: { type: 'game/epilogue' } });
  show(state, { type: 'ending', title: def.title, body: text, art: `ending-${endingId}`, tone: def.tone, blocking: true, data: { ending: endingId, stats }, choices });
  emit(state, { kind: 'save' });
  return state.ending;
}

/**
 * The company was sold (`funding.sellCompany`, an accepted acquisition, a fire sale): the founder
 * has the money and no company. The ending screen offers "Found again" and "Walk away".
 * @param {{ buyer: string, price: number, payout: number }} outcome
 */
export function afterSale(state, outcome = {}) {
  return endGame(state, 'walkaway', { ...outcome, reason: 'sold' });
}

/**
 * Week 480: ten years are up. Whoever leads the race takes it: the player's lab when it is
 * ahead of every rival (golden or gilded by its alignment), otherwise the leading rival.
 */
export function timeUp(state) {
  const mine = state.company?.lab?.built ? state.company.lab : null;
  const leader = lab.leadingRival(state);
  if (mine && mine.capability > 0 && (!leader || mine.capability >= leader.capability)) {
    return endGame(state, mine.alignment >= LAB.goldenAlignment ? 'golden' : 'gilded', { alignment: mine.alignment, reason: 'timeUp' });
  }
  return endGame(state, 'second', { winner: leader?.name, winnerAlignment: leader?.alignment, reason: 'timeUp' });
}

/** `game/epilogue`: roam the city after the ending. */
export function startEpilogue(state) {
  state.story.epilogue = true;
  return ok({ epilogue: true });
}

// ---------------------------------------------------------------- actions ---

function resolveMoral(state, choiceId, optionId) {
  const def = MORAL_CHOICES.find((c) => c.id === choiceId);
  const option = def?.options.find((o) => o.id === optionId);
  if (!option) return fail('That is not one of the options.');
  setChoice(state, def.id, option.id);
  applyEffects(state, option.effects);
  happen(state, 'story.chose', { choice: def.id, option: option.id });
  return ok({ choice: def.id, option: option.id });
}

// Every story decision is a pending modal, answered like any other: { type: 'event/choose', id, choice }.
export const choiceHandlers = {
  'story/moral': (state, modal, optionId) => resolveMoral(state, modal.data.choiceId, optionId),
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'story/nova',
    group: 'story',
    spot: 'nova',
    where: (state, v) => Boolean(v.home) && state.story.nova.built,
    describe: (state) => ({ label: 'Ask Nova', hint: novaTip(state)?.text ?? '', cost: { energy: 0, cash: 0 }, enabled: true, tone: 'neutral' }),
    run: (state) => {
      const tip = novaTip(state);
      if (tip) toast(state, `Nova: ${tip.text}`, 'info');
      return ok({ tip });
    },
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['story.act', 'story.chose', 'mission.started', 'mission.done', 'mission.failed', 'nova.built', 'game.ended'];

/** The apps that open by stage alone (see TUNING.apps), and Nova's once she is built. */
export const apps = { ...TUNING.apps, nova: (state) => Boolean(state.story?.nova.built) && state.company.stage >= 2 };

/** `{ candor: n }` moves Nova's candor (`{ warmth: n }` is a basic key of effects.js). */
export const effects = {
  /** `{ candor: n }` Nova's candor, −100..100. */
  candor: (state, n) => changeCandor(state, n),
};

/** `{ candor: { gte: 20 } }`, `{ warmth: { lt: 0 } }`: Nova's two scores, −100..100. */
export const conditions = {
  candor: (state, rule) => compare(state.story?.nova.candor ?? 0, rule),
  warmth: (state, rule) => compare(state.story?.nova.warmth ?? 0, rule),
};

/** `setup(state, stage)`: the story of a company at this stage (Nova built, the act set, missions of earlier acts closed). */
export function setup(state, stage) {
  const s = state.story;
  const act = ACTS.filter((a) => stage >= a.fromStage).at(-1).act;
  if (stage >= 2 && !s.nova.built) {
    s.nova.built = true;
    s.nova.level = stage;
  }
  s.act = Math.max(s.act, act);
  for (const def of MISSIONS) {
    const m = s.missions[def.id];
    if (def.manual || def.act >= act || m.state === 'done') continue;
    Object.assign(m, { state: 'done', objectives: Object.fromEntries(def.objectives.map((o) => [o.id, true])), startedWeek: m.startedWeek ?? state.week, deadlineWeek: null, doneWeek: state.week });
  }
}

export const selectors = {
  /** See story.appsUnlocked: the ids of the phone apps on the home screen. */
  appsUnlocked,
  /** The company's history in a few lines, oldest first: `[{ week, type, text }]` (at most CAPS.timeline). */
  timeline: (state) => (state.story?.timeline ?? []).map((row) => ({ ...row })),
  /** Nova for the interface: `{ built, level, warmth, candor, mood: { id, text }, tip }`. */
  nova: (state) => ({ ...(state.story?.nova ?? { built: false, level: 0, warmth: 0, candor: 0 }), mood: novaMood(state), tip: state.story ? novaTip(state) : null }),
};

export const bot = {
  answers: {
    /** Moral choices: the careful take the first option that is not marked bad, the reckless the shady one. */
    'story/moral': (state, modal, policy) => {
      const open = modal.choices.filter((ch) => !ch.disabled);
      if (policy === 'reckless') return (open.find((ch) => ch.tone === 'bad' || ch.tone === 'warn') ?? open[0])?.id;
      if (policy === 'passive') return open.at(-1)?.id;
      return (open.find((ch) => ch.tone === 'good') ?? open.find((ch) => ch.tone !== 'bad' && ch.tone !== 'warn') ?? open[0])?.id;
    },
  },
};
