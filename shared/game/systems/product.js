// The product: the idea, the build queue, features, quality, bugs,
// product-market fit and launches.

import { TRADEOFFS, BUILD_KINDS, LAUNCH_VENUES, UNLOCKS } from '../constants.js';
import { industry, segment } from '../data/industries.js';
import { featuresFor, feature, MAX_FEATURE_LEVEL } from '../data/features.js';
import { makeRng } from '../rng.js';
import { BRANDS } from '../data/brands.js';
import { clamp, round, happen, toast, celebrate, fail, ok, uid as newId, pick, int, isText, note, cleanText, own } from '../kit.js';
import { money } from '../format.js';
import * as team from './team.js';
import * as market from './market.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as scrutiny from './scrutiny.js';

export const id = 'product';

export const TUNING = {
  /** The MVP is this many weeks of work in every industry; each hack sprint at the desk takes a week off (G.3). */
  mvpWeeks: 3,
  /** Building the first thing customers asked for is felt at once: PMF jumps by this much, once. */
  desireBonus: 15,
  /** What a founder's hack sprint adds once the MVP exists: build points. */
  hack: { points: 5, perTech: 1.4 },
  polishPoints: 40,
  bugfixPoints: 25,
  product2Points: 400,
  queueMax: 4,
  /** Build points per week: the founder's own, plus the engineers' output. */
  founderPoints: 1.2, // × Tech, while the team is tiny
  founderUntilTeam: 12,
  perEngSkill: 1.1,
  tradeoff: {
    speed: { points: 1.3, bugs: 6, quality: -1 },
    balanced: { points: 1, bugs: 3, quality: 0 },
    quality: { points: 0.75, bugs: 1, quality: 2 },
  },
  hours: { chill: 0.85, normal: 1, crunch: 1.2 },
  mvp: { quality: 30, perTech: 2, bugs: 14 },
  polish: 8,
  bugfix: 15,
  /** PMF target = quality × q + coverage × c + priceFit × p − bugs × b + base; PMF moves `speed` of the gap per week. */
  pmf: { quality: 0.35, coverage: 45, priceFit: 15, bugs: 0.3, base: 5, speed: 0.12 },
  bugsPerWeek: 0.25, // bugs creep in as customers find them
  launch: {
    social: { name: `A ${BRANDS.social.name} post`, cash: 0, energy: 8, awareness: 6, hype: 8, minStage: 1 },
    hackathon: { name: 'A hackathon demo', cash: 500, energy: 15, awareness: 10, hype: 14, minStage: 1 },
    keynote: { name: 'A Demo Dome keynote', cashWeeks: 2, energy: 25, awareness: 22, hype: 30, minStage: 3 },
  },
  relaunchWeeks: 12,
  talk: { energy: 8 },
  hackathon: { energy: 15, points: 20 },
};

// -------------------------------------------------------------- lifecycle ---

/**
 * A product name and one-line pitch from an idea. Pure: the same idea and seed give the same
 * name, so the creation wizard can preview it.
 * @param {string} industryId
 * @param {{ problem?: number|string, segment?: string, solution?: number|string }} idea indexes into
 *   the industry's `nameParts.problems` / `.solutions`, or free text
 * @param {number|string} seed
 * @returns {{ name: string, pitch: string, idea: { problem: string, segment: string, solution: string } }}
 */
export function makeIdea(industryId, idea = {}, seed = 1) {
  const ind = industry(industryId);
  const rng = makeRng(`idea:${industryId}:${seed}`);
  const parts = ind.nameParts;
  const text = (value, list) => (typeof value === 'number' ? list[Math.abs(Math.trunc(value)) % list.length] : isText(value, 120) ? value.trim() : pick(rng, list));
  const problem = text(idea.problem, parts.problems);
  const solution = text(idea.solution, parts.solutions);
  const seg = segment(industryId, idea.segment);
  const name = cleanText(idea.name, 28) ?? `${pick(rng, parts.prefixes)}${pick(rng, parts.suffixes)}`;
  return { name, pitch: `${name}: ${solution} for ${seg.name.toLowerCase()}, because ${problem}.`, idea: { problem, segment: seg.id, solution } };
}

/**
 * Three idea cards for the creation screen: `[{ name, pitch, idea: { problem, segment, solution } }]`.
 * Pure: the same game seed, industry and re-roll number always give the same three cards, so
 * nothing has to be stored while the player browses. Pass a card's `idea` (and `name` as
 * `productName`) to `create/company`.
 */
export function ideaCards(seed, industryId, reroll = 0) {
  const ind = industry(industryId);
  if (!ind) return [];
  const rng = makeRng(`cards:${industryId}:${seed}:${Math.max(0, Math.trunc(Number(reroll) || 0))}`);
  const parts = ind.nameParts;
  return ind.segments.map((seg, i) => {
    const problem = int(rng, 0, parts.problems.length - 1);
    const solution = int(rng, 0, parts.solutions.length - 1);
    return makeIdea(industryId, { problem, solution, segment: seg.id }, `${seed}:${reroll}:${i}`);
  });
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state, payload = {}) {
  const idea = payload.idea && typeof payload.idea === 'object' ? payload.idea : {};
  const made = makeIdea(state.company.industry, { ...idea, name: payload.productName ?? idea.name }, state.seed);
  state.company.product = {
    name: made.name,
    pitch: made.pitch,
    idea: made.idea,
    built: false,
    launched: false,
    launchWeek: null,
    desireBuilt: false,
    quality: 0,
    bugs: 0,
    features: {},
    queue: [],
    tradeoff: 'balanced',
    insights: {},
    pmf: 0,
  };
  state.company.products = [];
}

export function migrate(state) {
  const c = state.company;
  if (!c) return;
  c.products ??= [];
  c.product.launchWeek ??= c.product.launched ? 0 : null;
  c.product.desireBuilt ??= false;
  c.product.pitch ??= '';
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const p = state.company.product;
  // The MVP takes weeks, not points: one week of work per week, whatever the industry.
  if (p.queue[0]?.kind === 'mvp') workOnMvp(state, founder.unavailable(state) ? 0 : 1);
  else addBuildPoints(state, buildPointsPerWeek(state));
  if (p.built) {
    if (p.launched) p.bugs = round(clamp(p.bugs + TUNING.bugsPerWeek * (1 + state.company.market.customers / 50_000), 0, 100), 2);
    const target = pmfTarget(state);
    const step = round((target - p.pmf) * TUNING.pmf.speed, 2);
    p.pmf = round(clamp(p.pmf + step, 0, 100), 2);
    for (const part of pmfParts(state)) note(state, 'pmf', part.label, (part.value / Math.max(1, target)) * step);
  }
}

export const happenings = ['product.built', 'product.shipped', 'product.line', 'product.insight', 'product.launched'];

// ---------------------------------------------------------------- readers ---

/** Build points the team produces in a week (engineers, plus the founder while the team is tiny). */
export function buildPointsPerWeek(state) {
  const c = state.company;
  const T = TUNING;
  const eng = team.output(state, 'eng') * T.perEngSkill;
  const own = team.teamSize(state) < T.founderUntilTeam && !founder.unavailable(state) ? founder.stat(state, 'tech') * T.founderPoints : 0;
  const mood = 0.6 + (c.team.morale / 100) * 0.6;
  return round((eng + own) * mood * T.hours[c.team.culture.hours] * T.tradeoff[c.product.tradeoff].points, 2);
}

/** How well the shipped features cover what the chosen segment wants, 0..1. */
export function coverage(state) {
  const c = state.company;
  const seg = segment(c.industry, c.product.idea.segment);
  let want = 0;
  let have = 0;
  for (const [featureId, weight] of Object.entries(seg.desires)) {
    want += weight;
    have += weight * ((c.product.features[featureId] ?? 0) / MAX_FEATURE_LEVEL);
  }
  return want > 0 ? have / want : 0;
}

/** Where PMF is heading (0..100). */
export function pmfTarget(state) {
  const p = state.company.product;
  const P = TUNING.pmf;
  return clamp(p.quality * P.quality + coverage(state) * P.coverage + market.priceFit(state) * P.priceFit - p.bugs * P.bugs + P.base, 0, 100);
}

/** What PMF is made of right now: `[{ id, label, value }]` (the values add up to where PMF is heading, before clamping). */
export function pmfParts(state) {
  const p = state.company.product;
  const P = TUNING.pmf;
  return [
    { id: 'quality', label: 'Product quality', value: round(p.quality * P.quality, 1) },
    { id: 'coverage', label: 'Features customers want', value: round(coverage(state) * P.coverage, 1) },
    { id: 'price', label: 'Price fit', value: round(market.priceFit(state) * P.priceFit, 1) },
    { id: 'bugs', label: 'Bugs', value: round(-p.bugs * P.bugs, 1) },
    { id: 'base', label: 'Novelty', value: P.base },
  ];
}

/** Product-market fit, 0..100. */
export function pmf(state) {
  return state.company?.product?.pmf ?? 0;
}

/** Build points a queue item of this kind needs. */
export function pointsFor(state, kind, featureId) {
  const rd = industry(state.company.industry).rdWeeks;
  if (kind === 'mvp') return TUNING.mvpWeeks; // weeks of work, not build points
  if (kind === 'polish') return Math.round(TUNING.polishPoints * rd * (1 + state.company.product.quality / 60));
  if (kind === 'bugfix') return Math.round(TUNING.bugfixPoints * rd);
  if (kind === 'product2') return Math.round(TUNING.product2Points * rd * (1 + state.company.products.length));
  const f = feature(state.company.industry, featureId);
  const level = (state.company.product.features[featureId] ?? 0) + 1;
  return Math.round(f.points * level * rd);
}

/**
 * The feature tree for the interface: every feature with its level, whether the segment's wish
 * for it is known (`desire`: 0..1 once an insight revealed it, null before), and whether it can
 * be built now.
 */
export function featureViews(state) {
  const c = state.company;
  const p = c.product;
  const seg = segment(c.industry, p.idea.segment);
  return featuresFor(c.industry).map((f) => {
    const level = p.features[f.id] ?? 0;
    const queued = p.queue.some((q) => q.featureId === f.id);
    const missing = f.requires.filter((r) => !(p.features[r] > 0));
    let reason;
    if (!p.built) reason = 'Finish the MVP first.';
    else if (level >= MAX_FEATURE_LEVEL) reason = 'Fully built.';
    else if (queued) reason = 'Already in the queue.';
    else if (missing.length) reason = `Needs ${missing.map((r) => feature(c.industry, r).name).join(' and ')} first.`;
    return {
      id: f.id,
      name: f.name,
      blurb: f.blurb,
      level,
      maxLevel: MAX_FEATURE_LEVEL,
      requires: f.requires,
      points: level < MAX_FEATURE_LEVEL ? pointsFor(state, 'feature', f.id) : 0,
      desire: p.insights[f.id] ? seg.desires[f.id] ?? 0 : null,
      queued,
      available: !reason,
      reason,
    };
  });
}

/** Weeks until the queue is empty at the current pace (Infinity when nobody is building). */
export function queueWeeks(state) {
  const left = state.company.product.queue.reduce((sum, q) => sum + (q.need - q.done), 0);
  const pace = buildPointsPerWeek(state);
  return left <= 0 ? 0 : pace > 0 ? Math.ceil(left / pace) : Infinity;
}

// --------------------------------------------------------------- mutators ---

/** Do `weeks` weeks of work on the MVP at the head of the queue. */
function workOnMvp(state, weeks) {
  const p = state.company.product;
  const item = p.queue[0];
  if (item?.kind !== 'mvp' || !(weeks > 0)) return;
  item.done = round(Math.min(item.need, item.done + weeks), 2);
  if (item.done >= item.need) {
    p.queue.shift();
    finishItem(state, item);
  }
}

/**
 * The founder's own hack sprint (founder.js calls this and spends the energy): a week off the
 * MVP, or build points for whatever is at the head of the queue.
 * @returns {{ points: number, weeks: number }}
 */
export function founderHack(state) {
  const p = state.company.product;
  if (p.queue[0]?.kind === 'mvp') {
    workOnMvp(state, 1);
    return { points: 0, weeks: 1 };
  }
  const bonus = state.founder.background === 'dropout' ? 1.15 : 1;
  const points = round((TUNING.hack.points + founder.stat(state, 'tech') * TUNING.hack.perTech) * bonus, 1);
  addBuildPoints(state, points);
  return { points, weeks: 0 };
}

/** Put build points into the queue (the weekly work, founder hacking, hackathons). The MVP only moves by weeks of work. */
export function addBuildPoints(state, points) {
  const p = state.company.product;
  let left = points;
  if (p.queue[0]?.kind === 'mvp') return workOnMvp(state, Math.min(1, points / 20));
  while (left > 0 && p.queue.length) {
    const item = p.queue[0];
    const used = Math.min(left, item.need - item.done);
    item.done = round(item.done + used, 2);
    left -= used;
    if (item.done >= item.need - 1e-6) {
      p.queue.shift();
      finishItem(state, item);
    }
  }
}

function finishItem(state, item) {
  const c = state.company;
  const p = c.product;
  const trade = TUNING.tradeoff[p.tradeoff];
  if (item.kind === 'mvp') {
    p.built = true;
    p.quality = clamp(TUNING.mvp.quality + founder.stat(state, 'tech') * TUNING.mvp.perTech + trade.quality * 3, 0, 100);
    p.bugs = clamp(TUNING.mvp.bugs + trade.bugs, 0, 100);
    happen(state, 'product.built', { product: p.name });
    toast(state, `${p.name} works. Mostly. The MVP is done.`, 'good');
  } else if (item.kind === 'feature') {
    const f = feature(c.industry, item.featureId);
    p.features[item.featureId] = item.level;
    if (p.insights[item.featureId] && !p.desireBuilt) {
      // The first time you build what customers asked for, they notice at once.
      p.desireBuilt = true;
      p.pmf = round(clamp(p.pmf + TUNING.desireBonus, 0, 100), 2);
      note(state, 'pmf', `Built what customers asked for: ${f.name}`, TUNING.desireBonus);
      toast(state, `Customers asked for ${f.name} and got it: product-market fit +${TUNING.desireBonus}.`, 'good');
    }
    p.quality = round(clamp(p.quality + f.quality + trade.quality, 0, 100), 1);
    p.bugs = round(clamp(p.bugs + trade.bugs, 0, 100), 1);
    happen(state, 'product.shipped', { feature: f.name, featureId: f.id, level: item.level });
    toast(state, `Shipped: ${f.name}${item.level > 1 ? ` (level ${item.level})` : ''}.`, 'good');
  } else if (item.kind === 'polish') {
    p.quality = round(clamp(p.quality + TUNING.polish + trade.quality, 0, 100), 1);
    toast(state, `${p.name} got a coat of polish.`, 'good');
  } else if (item.kind === 'bugfix') {
    p.bugs = round(clamp(p.bugs - TUNING.bugfix, 0, 100), 1);
    toast(state, 'A pile of bugs is gone.', 'good');
  } else if (item.kind === 'product2') {
    addLine(state, {});
  }
}

/**
 * Add a product line (a second product, or one that came with an acquisition).
 * @param {{ name?: string, pitch?: string, quality?: number }} spec
 */
export function addLine(state, spec = {}) {
  const c = state.company;
  const made = makeIdea(c.industry, { name: spec.name }, `${state.seed}:${c.products.length + 2}`);
  const line = { name: made.name, pitch: spec.pitch ?? made.pitch, quality: round(clamp(spec.quality ?? c.product.quality * 0.8, 0, 100)), launched: true };
  c.products.push(line);
  happen(state, 'product.line', { product: line.name });
  toast(state, `A new product line is live: ${line.name}.`, 'good');
  return line;
}

/** Give the product a feature at a level without building it (an acquisition, an event). */
export function grantFeature(state, featureId, level = 1) {
  const c = state.company;
  const f = feature(c.industry, featureId);
  if (!f) return false;
  c.product.features[featureId] = clamp(Math.max(c.product.features[featureId] ?? 0, Math.round(level)), 0, MAX_FEATURE_LEVEL);
  return true;
}

/** Reveal what the segment wants: `n` hidden desires become insights. Returns the features revealed. */
export function addInsight(state, n = 1) {
  const c = state.company;
  const seg = segment(c.industry, c.product.idea.segment);
  const revealed = [];
  for (let i = 0; i < n; i++) {
    const hidden = featuresFor(c.industry).filter((f) => !c.product.insights[f.id]);
    if (!hidden.length) break;
    // Customers talk most about what they want most: no dice, always the strongest wish still hidden.
    hidden.sort((a, b) => (seg.desires[b.id] ?? 0) - (seg.desires[a.id] ?? 0) || (a.id < b.id ? -1 : 1));
    const found = hidden[0];
    c.product.insights[found.id] = true;
    revealed.push(found.id);
    happen(state, 'product.insight', { featureId: found.id, feature: found.name, desire: seg.desires[found.id] ?? 0 });
  }
  return revealed;
}

export function changeQuality(state, d) {
  const p = state.company.product;
  p.quality = round(clamp(p.quality + d, 0, 100), 1);
}

export function addBugs(state, d) {
  const p = state.company.product;
  p.bugs = round(clamp(p.bugs + d, 0, 100), 1);
}

// ---------------------------------------------------------------- actions ---

function startBuild(state, action) {
  const c = state.company;
  const p = c.product;
  const kind = action.kind;
  if (!BUILD_KINDS.includes(kind)) return fail('That is not something the team can build.');
  if (p.queue.length >= TUNING.queueMax) return fail(`The queue holds ${TUNING.queueMax} things. Finish or cancel one first.`);
  if (kind === 'mvp') {
    if (p.built) return fail('The MVP is already built.');
    if (p.queue.some((q) => q.kind === 'mvp')) return fail('The MVP is already being built.');
  } else if (!p.built) {
    return fail('Build the MVP first.');
  }
  // Everything is checked before anything is written (also the id counter).
  const item = { id: null, kind, need: 0, done: 0 };
  if (kind === 'feature') {
    const view = typeof action.feature === 'string' ? featureViews(state).find((f) => f.id === action.feature) : null;
    if (!view) return fail('That feature is not on the roadmap.');
    if (!view.available) return fail(view.reason);
    item.featureId = view.id;
    item.level = view.level + 1;
    item.name = view.name;
  } else if (kind === 'bugfix' && p.bugs < 1) {
    return fail('There are no bugs worth a sprint. Enjoy it.');
  } else if (kind === 'polish' && p.quality >= 100) {
    return fail('It cannot get any shinier.');
  } else if (kind === 'product2') {
    if (c.stage < UNLOCKS.secondProduct) return fail('A second product line is for companies with product-market fit (stage 4).');
    if (p.queue.some((q) => q.kind === 'product2')) return fail('A new product line is already in the works.');
  }
  item.need = pointsFor(state, kind, item.featureId);
  item.id = newId(state, 'b');
  p.queue.push(item);
  return ok({ id: item.id, need: item.need });
}

function cancelBuild(state, action) {
  const p = state.company.product;
  const at = p.queue.findIndex((q) => q.id === action.id);
  if (at < 0) return fail('That is not in the build queue.');
  p.queue.splice(at, 1);
  return ok();
}

function setTradeoff(state, action) {
  if (!TRADEOFFS.includes(action.tradeoff)) return fail('Pick speed, balanced or quality.');
  state.company.product.tradeoff = action.tradeoff;
  return ok();
}

/** What a launch would cost and whether it can happen now. */
export function launchOption(state, where) {
  const c = state.company;
  const def = own(TUNING.launch, where);
  if (!def) return { id: where, name: '', cash: 0, energy: 0, enabled: false, reason: 'That is not a way to launch.' };
  const cash = def.cashWeeks ? Math.round(finance.weekOfMoney(state) * def.cashWeeks) : def.cash;
  let reason;
  if (!c.product.built) reason = 'There is nothing to launch yet.';
  else if (c.stage < def.minStage) reason = 'The Demo Dome does not book garage startups. Reach the Seed stage.';
  else if (c.product.launched && state.week - c.product.launchWeek < TUNING.relaunchWeeks) reason = 'You launched recently. Let the last one breathe.';
  else if (where === 'keynote' && state.location.at !== 'demo-dome') reason = 'A keynote happens on stage at the Demo Dome.';
  else if (where === 'hackathon' && !['mission-cowork', 'standup-works', 'university'].includes(state.location.at)) reason = 'Hackathons run at co-working spaces and the university.';
  else if (!finance.canAfford(state, cash)) reason = `It costs ${money(cash)}.`;
  return { id: where, name: def.name, cash, energy: def.energy, enabled: !reason, reason };
}

function launch(state, action) {
  const c = state.company;
  const p = c.product;
  const where = action.venue ?? 'social';
  if (!LAUNCH_VENUES.includes(where)) return fail(`Launch with a ${BRANDS.social.name} post, at a hackathon or with a keynote.`);
  const option = launchOption(state, where);
  if (!option.enabled) return fail(option.reason);
  const def = TUNING.launch[where];
  founder.exert(state, def.energy);
  finance.spend(state, option.cash, 'marketing');
  const first = !p.launched;
  const showmanship = 0.6 + founder.stat(state, 'charisma') * 0.06 + (state.founder.background === 'designer' ? 0.1 : 0);
  const substance = 0.4 + p.quality / 100;
  const score = round(showmanship * substance * (first ? 1 : 0.6) * (0.85 + int(state, 0, 30) / 100), 2);
  p.launched = true;
  p.launchWeek = state.week;
  market.addAwareness(state, def.awareness * score);
  market.addHype(state, def.hype * score);
  scrutiny.changeRep(state, 'industry', where === 'keynote' ? 3 * score : score);
  happen(state, 'product.launched', { product: p.name, venue: where, score, first });
  if (first) celebrate(state, 'launch', { venue: where });
  toast(state, first ? `${p.name} is live. The world can sign up now.` : `${p.name} is back in the news.`, 'good');
  return ok({ score, first });
}

export const actions = {
  /** `product/startBuild { kind, feature? }`: 'mvp' | 'feature' (+ feature id) | 'polish' | 'bugfix' | 'product2'. */
  'product/startBuild': startBuild,
  /** `product/cancelBuild { id }`: remove a queue item (its progress is lost). */
  'product/cancelBuild': cancelBuild,
  /** `product/setTradeoff { tradeoff }`: 'speed' | 'balanced' | 'quality'. */
  'product/setTradeoff': setTradeoff,
  /** `product/launch { venue }`: 'social' (anywhere) | 'hackathon' (at a co-working space) | 'keynote' (at the Demo Dome). */
  'product/launch': launch,
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'product/build',
    group: 'work',
    spot: 'desk',
    where: (state, v) => Boolean(v.home) && !state.company.product.built,
    describe: (state) => {
      const queued = state.company.product.queue.some((q) => q.kind === 'mvp');
      return {
        label: 'Start building the MVP',
        hint: `About ${pointsFor(state, 'mvp')} weeks of work. Every hack sprint at the desk takes a week off.`,
        cost: { energy: 0, cash: 0 },
        enabled: !queued,
        reason: queued ? 'Already under way.' : undefined,
        tone: 'good',
      };
    },
    run: (state) => startBuild(state, { kind: 'mvp' }),
  },
  {
    id: 'product/talkToCustomers',
    group: 'work',
    where: (state, v) => ['cafe', 'landmark', 'cowork'].includes(v.type),
    describe: (state) => {
      const built = state.company.product.built;
      const left = featuresFor(state.company.industry).some((f) => !state.company.product.insights[f.id]);
      return {
        label: 'Talk to customers',
        hint: 'Find out what they actually want. Reveals a feature they wish for.',
        cost: { energy: TUNING.talk.energy, cash: 0 },
        enabled: built && left,
        reason: !built ? 'Build something to show them first.' : left ? undefined : 'You know everything they want. Now build it.',
        tone: 'good',
      };
    },
    run: (state) => {
      const revealed = addInsight(state, 1);
      founder.gainXp(state, 'hustle', 4);
      const f = feature(state.company.industry, revealed[0]);
      toast(state, f ? `Insight: they keep asking about ${f.name}.` : 'Nothing new this time.', 'info');
      return ok({ revealed });
    },
  },
  {
    id: 'product/hackathon',
    group: 'work',
    where: (state, v) => v.type === 'cowork' || v.type === 'university',
    describe: (state) => ({
      label: 'Join the hackathon',
      hint: `A burst of ${TUNING.hackathon.points} build points and some Tech practice.`,
      cost: { energy: TUNING.hackathon.energy, cash: 0 },
      enabled: state.company.product.queue.length > 0,
      reason: state.company.product.queue.length > 0 ? undefined : 'Nothing is in your build queue.',
      tone: 'neutral',
    }),
    run: (state) => {
      addBuildPoints(state, TUNING.hackathon.points);
      founder.gainXp(state, 'tech', 8);
      return ok();
    },
  },
  {
    id: 'product/launchHackathon',
    group: 'company',
    where: (state, v) => ['mission-cowork', 'standup-works', 'university'].includes(v.id),
    describe: (state) => {
      const o = launchOption(state, 'hackathon');
      // The launch action spends the energy and cash itself.
      return { label: 'Launch with a hackathon demo', hint: `Awareness and hype from a friendly crowd. ${money(o.cash)}, ${o.energy} energy.`, cost: { energy: 0, cash: 0 }, enabled: o.enabled, reason: o.reason, tone: 'good' };
    },
    run: (state) => launch(state, { venue: 'hackathon' }),
  },
  {
    id: 'product/launchKeynote',
    group: 'company',
    where: (state, v) => v.id === 'demo-dome',
    describe: (state) => {
      const o = launchOption(state, 'keynote');
      return { label: 'Give a keynote', hint: `The biggest stage in the city. ${money(o.cash)}, ${o.energy} energy.`, cost: { energy: 0, cash: 0 }, enabled: o.enabled, reason: o.reason, tone: 'good' };
    },
    run: (state) => launch(state, { venue: 'keynote' }),
  },
];

// ------------------------------------------------------------- extensions ---

/** `setup(state, stage)`: a product as far along as a company at this stage has one. */
export function setup(state, stage) {
  const c = state.company;
  const p = c.product;
  const shape = [
    { quality: 0, pmf: 0, features: 0 },
    { quality: 40, pmf: 30, features: 0 },
    { quality: 55, pmf: 48, features: 1 },
    { quality: 76, pmf: 74, features: 2 },
    { quality: 84, pmf: 80, features: 3 },
    { quality: 88, pmf: 82, features: 3 },
    { quality: 90, pmf: 84, features: 3 },
  ][stage - 1];
  if (stage < 2) return;
  p.built = true;
  p.queue = [];
  p.launched = true;
  p.launchWeek ??= state.week;
  p.quality = Math.max(p.quality, shape.quality);
  p.pmf = Math.max(p.pmf, shape.pmf);
  p.bugs = Math.min(p.bugs, 8);
  for (const f of featuresFor(c.industry)) {
    const level = Math.min(MAX_FEATURE_LEVEL, Math.max(p.features[f.id] ?? 0, shape.features));
    if (level > 0) p.features[f.id] = level;
    if (shape.features) p.insights[f.id] = true;
  }
  if (shape.features) p.desireBuilt = true;
}

export function alerts(state) {
  const p = state.company.product;
  if (p.built && p.queue.length === 0) return [{ id: 'idle', tone: 'info', text: 'Nothing is being built', app: 'product' }];
  return [];
}

export const selectors = {
  /** A product name and pitch for an idea (creation preview): see product.makeIdea. */
  ideaPreview: (state, industryId, idea, seed) => makeIdea(industryId, idea, seed ?? state.seed),
  /** Three idea cards for the creation screen: see product.ideaCards. `reroll` 0, 1, 2… gives other cards. */
  ideaCards: (state, industryId, reroll = 0) => ideaCards(state.seed, industryId, reroll),
  /**
   * The Product app in one call: `{ name, pitch, built, launched, quality, bugs, pmf, pmfTarget, pmfParts,
   * coverage, tradeoff, queue: [{ id, kind, name, need, done, weeks }], queueWeeks, pointsPerWeek,
   * launches: [{ id, name, cash, energy, enabled, reason }], lines }`. Null without a company.
   */
  productView(state) {
    if (!state.company) return null;
    const p = state.company.product;
    const pace = buildPointsPerWeek(state);
    return {
      name: p.name,
      pitch: p.pitch,
      built: p.built,
      launched: p.launched,
      quality: p.quality,
      bugs: p.bugs,
      pmf: p.pmf,
      pmfTarget: p.built ? round(pmfTarget(state), 1) : 0,
      pmfParts: p.built ? pmfParts(state) : [],
      coverage: round(coverage(state), 3),
      tradeoff: p.tradeoff,
      queue: p.queue.map((q) => ({ id: q.id, kind: q.kind, name: q.name ?? q.kind, featureId: q.featureId, level: q.level, need: q.need, done: q.done, weeks: q.kind === 'mvp' ? Math.ceil(q.need - q.done) : pace > 0 ? Math.ceil((q.need - q.done) / pace) : null })),
      queueWeeks: queueWeeks(state),
      pointsPerWeek: pace,
      launches: LAUNCH_VENUES.map((where) => launchOption(state, where)),
      lines: state.company.products.map((line) => ({ ...line })),
    };
  },
};

export const bot = {
  /** Start the MVP, hack on it, then keep the queue busy with what customers want. */
  spare(state, api) {
    const p = state.company.product;
    if (!p.built && !p.queue.length) api.act({ type: 'product/startBuild', kind: 'mvp' });
    for (let i = 0; i < 4 && !p.built && p.queue.length && state.founder.energy >= 35; i++) if (api.go('home', 'founder/hack').ok === false) break;
  },
  competent(state, api) {
    const p = state.company.product;
    if (!p.built) return;
    if (!p.launched) api.act({ type: 'product/launch', venue: 'social' });
    if (p.queue.length < 2) {
      const wanted = featureViews(state).filter((f) => f.available).sort((a, b) => (b.desire ?? 0.3) - (a.desire ?? 0.3) || a.points - b.points)[0];
      if (p.bugs > 30) api.act({ type: 'product/startBuild', kind: 'bugfix' });
      else if (wanted) api.act({ type: 'product/startBuild', kind: 'feature', feature: wanted.id });
      else if (p.quality < 95) api.act({ type: 'product/startBuild', kind: 'polish' });
    }
  },
  reckless(state, api) {
    const p = state.company.product;
    if (!p.built) return;
    if (p.tradeoff !== 'speed') api.act({ type: 'product/setTradeoff', tradeoff: 'speed' });
    if (!p.launched) api.act({ type: 'product/launch', venue: 'social' });
    const wanted = featureViews(state).find((f) => f.available);
    if (p.queue.length < 2 && wanted) api.act({ type: 'product/startBuild', kind: 'feature', feature: wanted.id });
  },
  bootstrap(state, api) {
    bot.competent(state, api);
  },
};
