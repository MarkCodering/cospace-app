// The product: the idea, the build queue, features, quality, bugs,
// product-market fit and launches.

import { TRADEOFFS, BUILD_KINDS, LAUNCH_VENUES, UNLOCKS } from '../constants.js';
import { industry, segment } from '../data/industries.js';
import { featuresFor, feature, MAX_FEATURE_LEVEL } from '../data/features.js';
import { makeRng } from '../rng.js';
import { clamp, round, happen, toast, celebrate, fail, ok, id as newId, pick, int, isText } from '../kit.js';
import { money } from '../format.js';
import * as team from './team.js';
import * as market from './market.js';
import * as finance from './finance.js';
import * as founder from './founder.js';
import * as scrutiny from './scrutiny.js';

export const id = 'product';

export const TUNING = {
  /** Build points an MVP needs, before the industry's R&D multiplier. */
  mvpPoints: 60,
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
    chirper: { name: 'A Chirper post', cash: 0, energy: 10, awareness: 6, hype: 8, minStage: 1 },
    hackathon: { name: 'A hackathon demo', cash: 500, energy: 20, awareness: 10, hype: 14, minStage: 1 },
    keynote: { name: 'A Demo Dome keynote', cashWeeks: 2, energy: 30, awareness: 22, hype: 30, minStage: 3 },
  },
  relaunchWeeks: 12,
  talk: { energy: 10 },
  hackathon: { energy: 25, points: 20 },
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
  const name = `${pick(rng, parts.prefixes)}${pick(rng, parts.suffixes)}`;
  return { name, pitch: `${name}: ${solution} for ${seg.name.toLowerCase()}, because ${problem}.`, idea: { problem, segment: seg.id, solution } };
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state, payload = {}) {
  const made = makeIdea(state.company.industry, payload.idea, state.seed);
  state.company.product = {
    name: isText(payload.productName, 28) ? payload.productName.trim() : made.name,
    pitch: made.pitch,
    idea: made.idea,
    built: false,
    launched: false,
    launchWeek: null,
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
  c.product.pitch ??= '';
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const p = state.company.product;
  addBuildPoints(state, buildPointsPerWeek(state));
  if (p.built) {
    if (p.launched) p.bugs = round(clamp(p.bugs + TUNING.bugsPerWeek * (1 + state.company.market.customers / 50_000), 0, 100), 2);
    const target = pmfTarget(state);
    p.pmf = round(clamp(p.pmf + (target - p.pmf) * TUNING.pmf.speed, 0, 100), 2);
  }
}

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

/** Product-market fit, 0..100. */
export function pmf(state) {
  return state.company?.product?.pmf ?? 0;
}

/** Build points a queue item of this kind needs. */
export function pointsFor(state, kind, featureId) {
  const rd = industry(state.company.industry).rdWeeks;
  if (kind === 'mvp') return Math.round(TUNING.mvpPoints * rd);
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

/** Put build points into the queue (the weekly work, founder hacking, hackathons). */
export function addBuildPoints(state, points) {
  const p = state.company.product;
  let left = points;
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
    const made = makeIdea(c.industry, {}, `${state.seed}:${c.products.length + 2}`);
    c.products.push({ name: made.name, pitch: made.pitch, quality: round(p.quality * 0.8), launched: true });
    happen(state, 'product.line', { product: made.name });
    toast(state, `A new product line is live: ${made.name}.`, 'good');
  }
}

/** Reveal what the segment wants: `n` hidden desires become insights. Returns the features revealed. */
export function addInsight(state, n = 1) {
  const c = state.company;
  const seg = segment(c.industry, c.product.idea.segment);
  const revealed = [];
  for (let i = 0; i < n; i++) {
    const hidden = featuresFor(c.industry).filter((f) => !c.product.insights[f.id]);
    if (!hidden.length) break;
    // Customers talk most about what they want most.
    hidden.sort((a, b) => (seg.desires[b.id] ?? 0) - (seg.desires[a.id] ?? 0));
    const found = hidden[int(state, 0, Math.min(1, hidden.length - 1))];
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
  const item = { id: newId(state, 'b'), kind, need: 0, done: 0 };
  if (kind === 'feature') {
    const view = featureViews(state).find((f) => f.id === action.feature);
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
  const def = TUNING.launch[where];
  const cash = def.cashWeeks ? Math.round(finance.weekOfMoney(state) * def.cashWeeks) : def.cash;
  let reason;
  if (!c.product.built) reason = 'There is nothing to launch yet.';
  else if (c.stage < def.minStage) reason = 'The Demo Dome does not book garage startups. Reach the Seed stage.';
  else if (c.product.launched && state.week - c.product.launchWeek < TUNING.relaunchWeeks) reason = 'You launched recently. Let the last one breathe.';
  else if (where === 'keynote' && state.location.at !== 'demo-dome') reason = 'A keynote happens on stage at the Demo Dome.';
  else if (where === 'hackathon' && !['mission-cowork', 'the-hive', 'university'].includes(state.location.at)) reason = 'Hackathons run at co-working spaces and the university.';
  else if (!finance.canAfford(state, cash)) reason = `It costs ${money(cash)}.`;
  else if (state.founder.energy < def.energy) reason = 'You are too tired to go on stage.';
  return { id: where, name: def.name, cash, energy: def.energy, enabled: !reason, reason };
}

function launch(state, action) {
  const c = state.company;
  const p = c.product;
  const where = action.venue ?? 'chirper';
  if (!LAUNCH_VENUES.includes(where)) return fail('Launch with a Chirper post, at a hackathon or with a keynote.');
  const option = launchOption(state, where);
  if (!option.enabled) return fail(option.reason);
  const def = TUNING.launch[where];
  founder.spendEnergy(state, def.energy);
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
  /** `product/launch { venue }`: 'chirper' (anywhere) | 'hackathon' (at a co-working space) | 'keynote' (at the Demo Dome). */
  'product/launch': launch,
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'product/build',
    where: (state, v) => Boolean(v.home) && !state.company.product.built,
    describe: (state) => {
      const queued = state.company.product.queue.some((q) => q.kind === 'mvp');
      return {
        label: 'Start building the MVP',
        hint: `About ${pointsFor(state, 'mvp')} build points. Hack on it at the desk to go faster.`,
        cost: { energy: 0, cash: 0 },
        enabled: !queued,
        reason: queued ? 'Already under way.' : undefined,
        tone: 'good',
        spot: 'desk',
      };
    },
    run: (state) => startBuild(state, { kind: 'mvp' }),
  },
  {
    id: 'product/talkToCustomers',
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
    where: (state, v) => ['mission-cowork', 'the-hive', 'university'].includes(v.id),
    describe: (state) => {
      const o = launchOption(state, 'hackathon');
      // The launch action spends the energy and cash itself.
      return { label: 'Launch with a hackathon demo', hint: `Awareness and hype from a friendly crowd. ${money(o.cash)}, ${o.energy} energy.`, cost: { energy: 0, cash: 0 }, enabled: o.enabled, reason: o.reason, tone: 'good' };
    },
    run: (state) => launch(state, { venue: 'hackathon' }),
  },
  {
    id: 'product/launchKeynote',
    where: (state, v) => v.id === 'demo-dome',
    describe: (state) => {
      const o = launchOption(state, 'keynote');
      return { label: 'Give a keynote', hint: `The biggest stage in the city. ${money(o.cash)}, ${o.energy} energy.`, cost: { energy: 0, cash: 0 }, enabled: o.enabled, reason: o.reason, tone: 'good' };
    },
    run: (state) => launch(state, { venue: 'keynote' }),
  },
];
