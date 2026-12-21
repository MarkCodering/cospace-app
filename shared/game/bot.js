// A scripted player. It answers every pending decision and duel and takes
// sensible (or deliberately poor) actions, so a whole career can run
// unattended: in tests, in balance runs and from the browser's dev tools.

import { act as engineAct, tick as engineTick, drainOutbox } from './engine.js';
import { INDUSTRIES, ROLES, UNLOCKS, LAB, LAB_POLICIES, CHANNELS } from './constants.js';
import { INVESTORS } from './data/investors.js';
import { conflictDef } from './data/rivals.js';
import { segment } from './data/industries.js';
import { suggestMove } from './duel.js';
import * as selectors from './selectors.js';
import * as teamSys from './systems/team.js';
import * as labSys from './systems/lab.js';
import * as marketSys from './systems/market.js';
import * as financeSys from './systems/finance.js';

export const POLICIES = ['competent', 'passive', 'reckless'];

/** How each policy leans (the rest is in the code below). */
export const TUNING = {
  competent: { runwayToHire: 40, runwayToRaise: 70, marketingShare: 0.35, safetyShare: 0.3, salary: 150_000, staff: [0, 2, 10, 60, 250, 900, 1400] },
  reckless: { runwayToHire: 8, runwayToRaise: 200, marketingShare: 0.9, safetyShare: 0, salary: 900_000, staff: [0, 4, 18, 110, 560, 4000, 6000] },
  passive: { runwayToHire: Infinity, runwayToRaise: 0, marketingShare: 0, safetyShare: 0.2, salary: 0, staff: [0, 0, 0, 0, 0, 0, 0] },
};

/**
 * Play a career forward.
 *
 * @param {import('./types.js').GameState} state the live state (in 'create' mode the bot founds a company first)
 * @param {object} [options]
 * @param {number} [options.weeks] how many weeks to play (default 480)
 * @param {'competent'|'passive'|'reckless'} [options.policy]
 * @param {import('./types.js').Env} [options.env] passed to every action and tick (direct mode only)
 * @param {(action: object) => object} [options.dispatch] use this instead of the engine's `act` (the browser passes the store's)
 * @param {() => any} [options.tick] use this instead of the engine's `tick`
 * @returns {{ weeks: number, week: number, stage: number, ending: string|null, reason: 'weeks'|'ended'|'stuck', policy: string,
 *   valuation: number, netWorth: number, actions: number, refused: number }}
 */
export function play(state, { weeks = 480, policy = 'competent', env = {}, dispatch, tick } = {}) {
  if (!POLICIES.includes(policy)) policy = 'competent';
  const direct = !dispatch;
  const bot = {
    state,
    policy,
    env,
    lean: TUNING[policy],
    actions: 0,
    refused: 0,
    do(type, fields = {}) {
      const action = { type, ...fields };
      const result = (dispatch ? dispatch(action) : engineAct(state, action, env)) ?? { ok: true };
      bot.actions += 1;
      if (result.ok === false) bot.refused += 1;
      return result;
    },
  };
  const advance = () => (tick ? tick() : engineTick(state, env));

  let played = 0;
  let reason = 'weeks';
  if (state.mode === 'create') found(bot);
  while (played < weeks) {
    if (state.mode !== 'play') {
      reason = 'ended';
      break;
    }
    settle(bot);
    if (state.mode === 'play') week(bot);
    settle(bot);
    if (state.mode !== 'play') {
      reason = 'ended';
      break;
    }
    const before = state.week;
    advance();
    if (direct) drainOutbox(state);
    if (state.week === before && state.mode === 'play') {
      reason = 'stuck';
      break;
    }
    played += 1;
  }
  if (state.mode === 'ended') reason = 'ended';
  return {
    weeks: played,
    week: state.week,
    stage: state.company?.stage ?? 0,
    ending: state.ending?.id ?? null,
    reason,
    policy,
    valuation: selectors.valuation(state),
    netWorth: selectors.netWorth(state),
    actions: bot.actions,
    refused: bot.refused,
  };
}

/** Found a company when the career has none yet. */
function found(bot) {
  const { state } = bot;
  const industry = INDUSTRIES[state.seed % INDUSTRIES.length];
  const spreads = {
    competent: { vision: 3, hustle: 4, charisma: 3, tech: 3, grit: 2 },
    passive: { vision: 3, hustle: 3, charisma: 3, tech: 3, grit: 3 },
    reckless: { vision: 5, hustle: 2, charisma: 5, tech: 2, grit: 1 },
  };
  bot.do('create/company', { industry, name: `Bot ${industry} Co`, tagline: 'Run by a script', background: 'dropout', stats: spreads[bot.policy] });
}

// ------------------------------------------------------- decisions, duels ---

/** Answer every waiting decision and finish any duel. */
function settle(bot) {
  const { state } = bot;
  for (let guard = 0; guard < 40; guard++) {
    if (state.mode !== 'play') return;
    if (state.duel) {
      const move = suggestMove(state, bot.policy);
      const result = move ? bot.do('duel/move', { move }) : bot.do('duel/abandon');
      if (result.ok === false) bot.do('duel/abandon');
      continue;
    }
    const modal = state.events.pending.find((m) => !bot.skipped?.has(m.id));
    if (!modal) return;
    const choice = pickChoice(bot, modal);
    const result = bot.do('event/choose', { id: modal.id, choice });
    if (result.ok === false) {
      // Try the others once; a modal that refuses everything is left for its expiry.
      const other = modal.choices.find((c) => !c.disabled && c.id !== choice && bot.do('event/choose', { id: modal.id, choice: c.id }).ok !== false);
      if (!other) (bot.skipped ??= new Set()).add(modal.id);
    }
  }
}

function pickChoice(bot, modal) {
  const { state, policy } = bot;
  const open = modal.choices.filter((c) => !c.disabled);
  const has = (choiceId) => open.some((c) => c.id === choiceId);
  const first = (...ids) => ids.find(has) ?? open[0]?.id ?? modal.choices[0].id;
  switch (modal.handler) {
    case 'finance/rescue':
      if (policy === 'passive') return first('wait');
      if (policy === 'reckless') return first('bridge', 'ray', 'personal', 'wait');
      if (state.company.public) return first('bridge', 'personal', 'layoffs', 'wait');
      return first('ray', 'personal', 'bridge', 'layoffs', 'wait');
    case 'funding/termSheet':
      if (policy === 'passive') return first('decline');
      if (policy === 'reckless') return first('negotiate', 'accept');
      return first('accept');
    case 'funding/acquisition':
      return first('decline');
    case 'funding/coup':
      return policy === 'passive' ? first('later') : first('face');
    case 'funding/p2pOffer':
      return first('accept');
    case 'lab/final': {
      if (policy === 'reckless') return first('finish');
      if (policy === 'passive') return first('pause');
      const lab = state.company.lab;
      const rival = labSys.raceView(state).rivals[0];
      // Finish when it is safe, or when somebody less careful is about to get there first.
      return lab.alignment >= LAB.goldenAlignment || (rival && rival.capability >= 97) ? first('finish') : first('pause');
    }
    default: {
      const byTone = (...tones) => open.find((c) => tones.includes(c.tone))?.id;
      if (policy === 'passive') return open.at(-1)?.id ?? modal.choices.at(-1).id;
      if (policy === 'reckless') return byTone('bad', 'warn') ?? open[0]?.id ?? modal.choices[0].id;
      return byTone('good') ?? open.find((c) => c.tone !== 'bad' && c.tone !== 'warn')?.id ?? open[0]?.id ?? modal.choices[0].id;
    }
  }
}

// ---------------------------------------------------------------- the week ---

/** Go to a venue and do an activity there. Returns the result. */
function doAt(bot, venueId, activity, option) {
  const { state } = bot;
  if (state.location.at !== venueId) bot.do('travel/arrive', { to: venueId });
  const view = selectors.activitiesAt(state, venueId, bot.env).find((a) => a.id === activity);
  if (!view || !view.enabled) return { ok: false, error: view?.reason ?? 'Not available.' };
  if (option != null && view.options && view.options.find((o) => o.id === option)?.enabled === false) return { ok: false, error: 'Option not available.' };
  return bot.do('venue/do', option == null ? { activity } : { activity, option });
}

function week(bot) {
  const { state, policy } = bot;
  const c = state.company;
  const f = state.founder;
  const away = f.burnoutWeeks > 0 || f.awayWeeks > 0;

  product(bot);
  if (policy !== 'passive') {
    money(bot);
    people(bot);
    marketing(bot);
    trouble(bot);
    endgame(bot);
  }
  if (away) return;

  // Rest before the tank is empty.
  const restAt = policy === 'reckless' ? 85 : 55;
  if (f.stress > restAt || f.energy < 20) {
    for (const what of ['hangout', 'dinner', 'sleep']) {
      if (f.rests >= 2) break;
      bot.do('founder/do', { what });
    }
  }
  if (policy !== 'passive') {
    stage(bot);
    if (state.mode !== 'play' || state.duel) return;
    if (c.product.built && c.stage <= 4 && Object.keys(c.product.insights).length < 4 && f.energy >= 30) doAt(bot, 'dots-diner', 'product/talkToCustomers');
    raise(bot);
    if (state.mode !== 'play' || state.duel) return;
  }

  // Whatever energy is left goes into the product and into selling it.
  const spare = policy === 'passive' ? 1 : 6;
  for (let i = 0; i < spare && f.energy >= 20; i++) {
    const hack = c.product.queue.length > 0 && (!c.product.built || (i % 2 === 1 && c.stage <= 3));
    const result = bot.do('founder/do', { what: hack ? 'hack' : c.product.built ? 'sell' : 'hack' });
    if (result.ok === false) break;
  }
}

function product(bot) {
  const { state, policy } = bot;
  const p = state.company.product;
  if (!p.built) {
    if (!p.queue.length) bot.do('product/startBuild', { kind: 'mvp' });
    return;
  }
  if (!p.launched) bot.do('product/launch', { venue: 'chirper' });
  const want = policy === 'reckless' ? 'speed' : 'balanced';
  if (p.tradeoff !== want) bot.do('product/setTradeoff', { tradeoff: want });
  if (p.queue.length || policy === 'passive') return;
  if (p.bugs > 25) {
    bot.do('product/startBuild', { kind: 'bugfix' });
    return;
  }
  const seg = segment(state.company.industry, p.idea.segment);
  const open = selectors.features(state).filter((x) => x.available);
  // Known wishes first, then whatever the segment is most likely to want.
  open.sort((a, b) => (b.desire ?? (seg.desires[b.id] ? 0.3 : 0)) - (a.desire ?? (seg.desires[a.id] ? 0.3 : 0)) || a.points - b.points);
  const next = open.find((x) => (x.desire ?? 0.3) > 0 || policy === 'reckless') ?? open[0];
  if (next && (next.desire == null || next.desire > 0 || p.quality > 90)) bot.do('product/startBuild', { kind: 'feature', feature: next.id });
  else if (p.quality < 96) bot.do('product/startBuild', { kind: 'polish' });
  else if (p.bugs > 5) bot.do('product/startBuild', { kind: 'bugfix' });
  else if (next) bot.do('product/startBuild', { kind: 'feature', feature: next.id });
}

/** Salary, rescue without a modal, and cutting when the money is nearly gone. */
/** Weeks of gross spending the bank balance covers (runway alone hides a thin balance when net is near zero). */
function cushion(state) {
  if (selectors.netPerWeek(state) >= 0 && state.company.cash > 0) return Infinity;
  return Math.max(0, state.company.cash) / Math.max(1, selectors.burnPerWeek(state));
}

function money(bot) {
  const { state, lean } = bot;
  const c = state.company;
  if (c.stage >= 3 && state.founder.salary !== lean.salary && selectors.runwayWeeks(state) > 30) bot.do('finance/setSalary', { salary: lean.salary });
  if (bot.policy === 'competent' && c.stage >= 3 && (selectors.runwayWeeks(state) < 8 || cushion(state) < 3) && state.offers.every((o) => o.kind !== 'termSheet') && teamSys.staffCount(state) >= 8) {
    bot.do('team/layoff', { fraction: 0.25 });
  }
  // Businesses that make things need somewhere to make them.
  if (c.product.launched && c.stage >= 2 && c.market.customers >= financeSys.opsCapacity(state) * 0.8) {
    const cost = financeSys.weekOfMoney(state) * financeSys.TUNING.facility.costWeeks;
    if (selectors.canAfford(state, cost * 2)) doAt(bot, 'factory', 'finance/facility');
  }
  for (const offer of state.offers) {
    if (offer.kind === 'termSheet' && !state.events.pending.some((m) => m.data?.offerId === offer.id)) bot.do('funding/acceptOffer', { id: offer.id });
  }
}

function people(bot) {
  const { state, lean, policy } = bot;
  const c = state.company;
  if (c.stage < UNLOCKS.hires) return;
  const culture = c.team.culture;
  if (policy === 'reckless' && culture.hours !== 'crunch') bot.do('team/setCulture', { hours: 'crunch', equity: 'stingy', mission: 'money' });
  if (policy === 'competent' && culture.mission !== 'world') bot.do('team/setCulture', { mission: 'world', equity: 'generous' });
  const runway = selectors.runwayWeeks(state);
  if (runway < lean.runwayToHire) return;
  // Do not let payroll outgrow the business (the lab years excepted, when cash is what counts).
  if (policy === 'competent' && c.stage >= 4 && selectors.payrollPerWeek(state) > selectors.revenuePerWeek(state) * 0.35 && (runway < 150 || c.stage >= 5)) return;
  const room = () => selectors.hqCapacity(state) - selectors.teamSize(state);
  const target = lean.staff[c.stage - 1];
  if (teamSys.staffCount(state) >= target || room() <= 0) return;
  // Named people first (a couple of engineers, then one of everything).
  if (c.team.key.length < Math.min(6, 1 + c.stage * 2)) {
    if (!c.team.candidates.length) bot.do('team/jobBoard', { role: c.team.key.length < 3 ? 'eng' : undefined });
    const best = [...c.team.candidates].sort((a, b) => b.skills[b.role] - a.skills[a.role] || (a.role === 'eng' ? -1 : 1))[0];
    if (best && !(best.exec && c.stage < UNLOCKS.executives)) bot.do('team/hire', { id: best.id });
  }
  if (c.stage >= UNLOCKS.batchHiring) {
    const mix = { eng: 0.4, design: 0.08, sales: 0.2, marketing: 0.14, ops: 0.1, research: c.stage >= 6 ? 0.2 : 0.02 };
    const missing = Math.min(room(), target - teamSys.staffCount(state), Math.max(2, Math.ceil(target * 0.08)), 50);
    for (const role of ROLES) {
      const count = Math.min(Math.round(missing * mix[role]), room());
      if (count >= 1 && selectors.canAfford(state, teamSys.hireCost(state, role) * count * 3)) bot.do('team/hireBatch', { role, count });
    }
  }
}

function marketing(bot) {
  const { state, lean } = bot;
  const c = state.company;
  if (c.stage < UNLOCKS.channels || !c.product.launched) return;
  const revenue = selectors.revenuePerWeek(state);
  const runway = selectors.runwayWeeks(state);
  let spend = marketSys.marketingSpendPerWeek(state);
  // Spend a share of revenue, or of a fat bank balance; never more than the company can carry.
  let budget = Math.max(revenue * lean.marketingShare, runway > 60 && (c.stage <= 4 || bot.policy !== 'competent') ? c.cash / 150 : 0);
  if (bot.policy === 'competent' && runway < 40) budget = Math.min(budget, spend + Math.max(0, selectors.netPerWeek(state)));
  if ((runway < 12 || cushion(state) < 6) && bot.policy === 'competent') {
    // Cut the most expensive channel first.
    const on = CHANNELS.filter((ch) => c.market.channels[ch].level > 0).sort((a, b) => c.market.channels[b].spendPerWeek - c.market.channels[a].spendPerWeek)[0];
    if (on) bot.do('market/setChannel', { channel: on, level: 0 });
    return;
  }
  // Raise the cheapest next step while the budget allows: a level up, or the same level at this stage's scale.
  for (let i = 0; i < 3; i++) {
    const steps = CHANNELS.filter((ch) => c.market.channels[ch].level < 3 || marketSys.channelStale(state, ch))
      .map((ch) => {
        const now = c.market.channels[ch];
        const level = marketSys.channelStale(state, ch) ? Math.max(1, now.level - 1) : now.level + 1;
        return { ch, level, extra: marketSys.channelCost(state, ch, level) - now.spendPerWeek };
      })
      .sort((a, b) => a.extra - b.extra);
    const next = steps[0];
    if (!next || spend + next.extra > budget) return;
    if (bot.do('market/setChannel', { channel: next.ch, level: next.level }).ok === false) return;
    spend += next.extra;
  }
}

/** Conflicts and scrutiny. */
function trouble(bot) {
  const { state, policy } = bot;
  for (const conflict of selectors.conflicts(state)) {
    if (!conflict.playerDefends) continue;
    const def = conflictDef(conflict.type);
    const option = def.counters.filter((k) => !conflict.counters.find((x) => x.id === k.id)?.tried).sort((a, b) => b.odds - a.odds)[0];
    if (option && selectors.canAfford(state, conflict.counters.find((x) => x.id === option.id).cost * 4)) bot.do('rival/counter', { conflict: conflict.id, counter: option.id });
  }
  const s = state.company.scrutiny;
  if (policy === 'competent' && s.level >= 2) {
    if (bot.do('scrutiny/respond', { option: 'fix' }).ok === false && bot.do('scrutiny/respond', { option: 'apologise' }).ok === false) bot.do('scrutiny/respond', { option: 'layLow' });
  }
}

/** Sign the lease for the next stage when its gate is passed. */
function stage(bot) {
  const { state } = bot;
  const gate = selectors.stageProgress(state);
  if (gate.ready && selectors.canAfford(state, gate.deposit)) doAt(bot, gate.venue, 'finance/lease');
}

/** Meet investors and pitch them. */
function raise(bot) {
  const { state, lean } = bot;
  const c = state.company;
  const f = state.founder;
  if (c.stage < UNLOCKS.angels || c.public) return;
  if (state.offers.some((o) => o.kind === 'termSheet')) return;
  const needsGate = c.stage === 2 && c.raisedTotal < 2_000_000;
  if (!needsGate && selectors.runwayWeeks(state) > lean.runwayToRaise && c.stage < 4) return;
  const views = INVESTORS.map((def) => selectors.investors(state).find((v) => v.id === def.id)).filter((v) => v && v.canMeet && v.round);
  // Biggest cheque first.
  views.sort((a, b) => b.cheque[1] - a.cheque[1]);
  const ready = views.find((v) => v.canPitch);
  const night = Boolean(bot.env?.night);
  if (ready && f.energy >= 25 && (ready.venue !== 'rooftop-bar' || night)) {
    doAt(bot, ready.venue, 'funding/pitch', ready.id);
    return;
  }
  const stranger = views.find((v) => (!v.met || v.relation < 25) && state.week >= v.passedUntil && (v.venue !== 'rooftop-bar' || night));
  if (stranger && f.energy >= 8) doAt(bot, stranger.venue, 'funding/coffee', stranger.id);
}

/** The IPO, the lab and the race. */
function endgame(bot) {
  const { state, lean, policy } = bot;
  const c = state.company;
  if (c.stage >= UNLOCKS.ipo && !c.public && state.founder.energy >= 30) doAt(bot, 'exchange', 'funding/ipo');
  if (state.mode !== 'play') return;
  const burn = Math.max(0, -selectors.netPerWeek(state));
  const reserve = policy === 'reckless' ? burn * 8 : burn * 80 + selectors.burnPerWeek(state) * 8;
  if (c.stage >= UNLOCKS.lab && !c.lab && c.cash >= labSys.TUNING.buildCost + reserve) doAt(bot, 'singularity-site', 'lab/build');
  const lab = c.lab;
  if (!lab?.built || c.stage < UNLOCKS.race) return;
  if (lab.safetyShare !== lean.safetyShare) bot.do('lab/setBudget', { safetyShare: lean.safetyShare });
  if (policy === 'competent') {
    for (const p of LAB_POLICIES) if (!lab.policies[p]) bot.do('lab/setPolicy', { policy: p, on: true });
  }
  if (policy === 'competent') {
    // Fund the lab fully while the bank can take it; throttle it before it sinks the company.
    const full = lab.compute * labSys.TUNING.budgetPerCompute;
    const weeksLeft = c.cash / Math.max(1, -(selectors.netPerWeek(state) + lab.budgetPerWeek - full));
    const want = Math.round(weeksLeft > 40 || selectors.netPerWeek(state) + lab.budgetPerWeek - full >= 0 ? full : full * 0.25);
    if (lab.budgetPerWeek !== want) bot.do('lab/setBudget', { budgetPerWeek: want });
  }
  const price = labSys.computePrice(state);
  const units = Math.min(labSys.computeLeft(state), policy === 'reckless' ? 10 : 5);
  // Compute is a weekly bill as well as a purchase: the careful policies only buy what the business can carry.
  const perUnit = labSys.TUNING.budgetPerCompute + labSys.TUNING.compute.upkeep;
  const carry = selectors.netPerWeek(state) + selectors.costs(state).compute + c.cash / 150;
  const sustainable = policy === 'reckless' || (lab.compute + units) * perUnit <= carry;
  if (units >= 1 && sustainable && c.cash > price * units * 1.3 + reserve) bot.do('lab/buyCompute', { units });
  if (lab.capability >= LAB.finalChoiceAt && lab.finalChoice !== 'finish' && !(lab.paused > 0) && !state.events.pending.some((m) => m.handler === 'lab/final')) {
    bot.do('lab/finalChoice', { choice: policy === 'reckless' || lab.alignment >= LAB.goldenAlignment ? 'finish' : 'pause' });
  }
}
