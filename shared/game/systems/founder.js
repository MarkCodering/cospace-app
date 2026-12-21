// The founder: five stats that grow with use, energy and stress, the people
// who matter, and personal money (which is not the company's money).

import { STATS, START, CAPS } from '../constants.js';
import { BACKGROUNDS, HOMES, CARS, COLLECTIONS, CAUSES, ACTIVITIES, background, home, car, collection, activity } from '../data/lifestyle.js';
import { OUTER_AREAS } from '../data/districts.js';
import { clamp, round, happen, toast, show, fail, ok, uid as newId, int, chance, num, note, passWeeks, cleanText } from '../kit.js';
import { money } from '../format.js';
import * as product from './product.js';
import * as market from './market.js';
import * as team from './team.js';
import * as finance from './finance.js';
import * as scrutiny from './scrutiny.js';
import * as funding from './funding.js';

export const id = 'founder';

export const TUNING = {
  statMax: 10,
  /** XP needed to go from level n to n + 1 is `xpPerLevel × n`. */
  xpPerLevel: 30,
  /** Energy (G.5): at most `max`; every week brings `regen` + `perHustle` × Hustle + the home's bonus. */
  energy: { max: 100, regen: 24, perHustle: 2 },
  /** What activities cost, by weight: light (a coffee, a customer talk), medium (a hack sprint, recruiting), heavy (a pitch, a keynote, court). */
  cost: { light: 8, medium: 15, heavy: 25 },
  /** A rest (anything that gives energy back) ends the week: the clock moves on by this many weeks. */
  restWeeks: 1,
  stress: {
    relief: 2, // weekly, plus `perGrit` per point of Grit
    perGrit: 0.35,
    crunch: 3,
    lowRunway: 3, // runway under `lowRunwayWeeks`
    lowRunwayWeeks: 8,
    perConflict: 1.5,
    perScrutinyLevel: 1,
    /** From this much stress every week risks a burnout: chance = (stress − burnoutFrom) × burnoutPerPoint. */
    burnoutFrom: 80,
    burnoutPerPoint: 0.025,
    afterBurnout: 55,
    /** No burnout in the garage: the first ten minutes are safe (G.3). */
    burnoutMinStage: 2,
  },
  /** A burnout skips this many weeks at once. */
  burnoutWeeks: 3,
  /** Dinner with guests in the house (`env.guests`, multiplayer) does this much more for stress, per guest, up to three. */
  guestBonus: 2,
  /** Weeks without contact before a relationship starts to fade, and how fast. */
  neglect: { weeks: 8, fade: 1.5, warnAt: 25 },
  /** XP for things that happen (happening type → stat → points). */
  xp: {
    'pitch.won': { charisma: 14, vision: 10 },
    'pitch.lost': { grit: 8 },
    'round.closed': { vision: 8 },
    'product.built': { tech: 14 },
    'product.shipped': { tech: 8 },
    'product.launched': { vision: 10, charisma: 6 },
    'deal.won': { hustle: 14, charisma: 6 },
    'team.hired': { charisma: 4 },
    'conflict.ended': { grit: 10 },
    'insolvency.rescued': { grit: 18 },
    'stage.up': { vision: 10, grit: 6 },
    'duel.won': { charisma: 6 },
  },
  hack: { xp: 6 },
  sell: { xp: 6 },
  /** Public reputation from giving depends on everything given so far: rep = repPerLog × log10(total) − repOffset, never negative. */
  donate: { repPerLog: 2.5, repOffset: 4, min: 100 },
  angel: {
    resolveChance: 0.06,
    outcomes: [[0.55, 0], [0.25, 1.5], [0.15, 5], [0.05, 30]],
    min: 1000,
    /** Backing another human founder (H.9): the cheque, the most one founder can put into one peer, and what it pays when they move up. */
    peerCheque: 25_000,
    peerMax: 250_000,
    peerPays: [2, 5],
  },
  resale: 0.8,
  getaway: { energy: 100, stress: -45, friends: 8 },
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state, options) {
  const carry = options.carry ?? {};
  const stats = Object.fromEntries(STATS.map((s) => [s, clamp(Math.round(carry.stats?.[s] ?? 3), 1, TUNING.statMax)]));
  const xp = Object.fromEntries(STATS.map((s) => [s, Math.max(0, Math.round(carry.xp?.[s] ?? 0))]));
  state.founder = {
    name: state.founder.name,
    color: state.founder.color,
    background: carry.background ?? BACKGROUNDS[0].id,
    stats,
    xp,
    energy: 0,
    stress: 10,
    burnoutWeeks: 0,
    awayWeeks: 0,
    rests: 0,
    salary: 0,
    cash: Math.max(0, Math.round(carry.cash ?? START.personalCash)),
    assets: [],
    home: HOMES[0].id,
    car: CARS[0].id,
    relationships: { sam: 60, ray: 60, friends: 50 },
    neglect: { sam: 0, ray: 0, friends: 0 },
    angel: [],
    philanthropy: Math.max(0, Math.round(carry.philanthropy ?? 0)),
    companies: Math.max(0, Math.round(carry.companies ?? 0)),
    flags: carry.stats ? { veteran: true } : {},
  };
  state.founder.energy = maxEnergy(state);
}

export function migrate(state) {
  const f = state.founder;
  f.awayWeeks ??= 0;
  f.rests ??= 0;
  f.companies ??= 1;
  f.flags ??= {};
  f.angel ??= [];
  f.assets ??= [];
}

/** Reasons the creation form is refused (called before anything is changed). */
export function checkCreate(state, payload) {
  if (payload.background != null && !background(payload.background)) return 'Pick one of the backgrounds on offer.';
  return null;
}

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state, payload = {}) {
  const f = state.founder;
  f.companies += 1;
  // A veteran (New Game+, founding again) keeps the stats they earned.
  if (!f.flags.veteran) {
    const bg = background(payload.background) ?? BACKGROUNDS[0];
    f.background = bg.id;
    for (const s of STATS) f.stats[s] = clamp((payload.stats?.[s] ?? 3) + (bg.stats[s] ?? 0), 1, TUNING.statMax);
    if (bg.id === 'bigtech') f.cash += 1500;
  }
  f.energy = maxEnergy(state);
}

/** What survives into the next career. */
export function carry(state, kind) {
  const f = state.founder;
  const wealth = personalWealth(state);
  // Founding again late in the decade does not start in the garage (G.14).
  const known = state.company ? scrutiny.rep(state, 'industry') >= 50 : false;
  const headStart = kind !== 'again' ? 1 : state.week >= 192 && known ? 3 : state.week >= 96 ? 2 : 1;
  return {
    headStart,
    stats: { ...f.stats },
    xp: { ...f.xp },
    background: f.background,
    cash: Math.round(kind === 'ngPlus' ? wealth * 0.25 : wealth),
    philanthropy: f.philanthropy,
    companies: f.companies,
  };
}

/** @param {import('../types.js').GameState} state */
export function tick(state, t) {
  const f = state.founder;
  const T = TUNING;
  f.rests = 0;

  // Stress: pressure in, resilience out.
  let stress = -(T.stress.relief + f.stats.grit * T.stress.perGrit) * (f.background === 'athlete' ? 1.25 : 1);
  if (state.company.team.culture.hours === 'crunch') stress += T.stress.crunch;
  if (state.company.stage >= 2 && finance.runwayWeeks(state) < T.stress.lowRunwayWeeks) stress += T.stress.lowRunway;
  stress += state.conflicts.length * T.stress.perConflict;
  stress += Math.max(0, scrutiny.level(state).level - 1) * T.stress.perScrutinyLevel;
  f.stress = round(clamp(f.stress + stress, 0, 100), 1);

  if (f.awayWeeks > 0) {
    f.awayWeeks -= 1;
    if (f.awayWeeks === 0) toast(state, 'You are back in the city, rested.', 'good');
  }
  if (stress > 0) note(state, 'stress', 'Pressure at work', stress);
  if (f.burnoutWeeks > 0) {
    f.burnoutWeeks -= 1;
    f.energy = 0;
    if (f.burnoutWeeks === 0) {
      f.energy = round(maxEnergy(state) * 0.6);
      toast(state, 'You are back on your feet. Maybe pace it this time.', 'good');
    }
  } else if (state.company.stage >= T.stress.burnoutMinStage && f.stress > T.stress.burnoutFrom && chance(state, (f.stress - T.stress.burnoutFrom) * T.stress.burnoutPerPoint)) {
    burnOut(state);
  } else {
    f.energy = round(clamp(f.energy + energyPerWeek(state), 0, maxEnergy(state)), 1);
  }

  // People drift away when you never show up.
  for (const who of Object.keys(f.neglect)) {
    f.neglect[who] += 1;
    if (f.neglect[who] > T.neglect.weeks) {
      const before = f.relationships[who];
      f.relationships[who] = round(clamp(before - T.neglect.fade, 0, 100), 1);
      if (before >= T.neglect.warnAt && f.relationships[who] < T.neglect.warnAt) happen(state, 'relationship.strained', { who });
    }
  }

  // Personal money: rent on the home, and angel bets that come good (or do not).
  const rent = home(f.home)?.rent ?? 0;
  if (rent > 0) f.cash = round(f.cash - Math.min(f.cash, rent));
  if (t.monthEnd) resolveAngels(state);
  resolvePeerAngels(state);
}

function burnOut(state) {
  const f = state.founder;
  f.burnoutWeeks = TUNING.burnoutWeeks;
  f.stress = TUNING.stress.afterBurnout;
  f.energy = 0;
  passWeeks(state, f.burnoutWeeks); // the weeks go by at once: the company runs without the founder
  team.changeMorale(state, -4);
  funding.changeConfidence(state, -6);
  happen(state, 'founder.burnout', { weeks: f.burnoutWeeks });
  show(state, {
    type: 'burnout',
    title: 'Burnout',
    body: `You hit the wall. The doctor says ${f.burnoutWeeks} weeks of actual rest: no pitching, no hacking, no "just one email". The company will have to run without you for a bit.`,
    art: 'burnout',
  });
}

/** Stakes in other human founders (H.9) pay when that founder moves up: 2× at their next stage, 5× two stages on. */
function resolvePeerAngels(state) {
  const f = state.founder;
  const [first, second] = TUNING.angel.peerPays;
  for (const bet of f.angel) {
    if (!bet.peer || bet.returns != null) continue;
    const peer = (state.peers ?? []).find((p) => p.id === bet.peer);
    if (!peer) continue;
    const up = peer.biz.stage - bet.stage;
    if (up >= 1 && !bet.paid) {
      bet.paid = round(bet.amount * first);
      f.cash += bet.paid;
      toast(state, `${bet.name} moved up a stage. Your stake pays ${money(bet.paid)}.`, 'good');
    }
    if (up >= 2) {
      const last = round(bet.amount * second);
      bet.returns = (bet.paid ?? 0) + last;
      f.cash += last;
      toast(state, `${bet.name} keeps climbing. Your stake pays ${money(last)} and is closed.`, 'good');
      happen(state, 'angel.resolved', { name: bet.name, amount: bet.amount, returns: bet.returns, peer: bet.peer });
    }
  }
}

function resolveAngels(state) {
  const f = state.founder;
  for (const bet of f.angel) {
    if (bet.returns != null || bet.peer) continue;
    if (!chance(state, TUNING.angel.resolveChance)) continue;
    let roll = int(state, 0, 99) / 100;
    let multiple = 0;
    for (const [p, m] of TUNING.angel.outcomes) {
      if (roll < p) {
        multiple = m;
        break;
      }
      roll -= p;
    }
    bet.returns = round(bet.amount * multiple);
    if (bet.returns > 0) {
      f.cash += bet.returns;
      toast(state, `${bet.name} got acquired. Your ${money(bet.amount)} came back as ${money(bet.returns)}.`, 'good');
    } else {
      toast(state, `${bet.name} shut down. Your ${money(bet.amount)} is now a lesson.`, 'bad');
    }
    happen(state, 'angel.resolved', { name: bet.name, amount: bet.amount, returns: bet.returns });
  }
}

/** @param {import('../types.js').GameState} state */
export function onHappenings(state, list) {
  for (const h of list) {
    const gains = TUNING.xp[h.type];
    if (!gains) continue;
    for (const [stat, n] of Object.entries(gains)) gainXp(state, stat, n);
  }
}

// ---------------------------------------------------------------- readers ---

/** The most energy the founder can hold. */
export function maxEnergy() {
  return TUNING.energy.max;
}

/** Energy that comes back every week: the base, Hustle, and the home's bonus, less when very stressed. */
export function energyPerWeek(state) {
  const f = state.founder;
  const T = TUNING.energy;
  return round(Math.max(5, T.regen + (f.stats?.hustle ?? 3) * T.perHustle + (home(f.home)?.energy ?? 0) - Math.max(0, f.stress - 60) * 0.3), 1);
}

/** A stat's level, 1..10. */
export function stat(state, key) {
  return state.founder.stats[key] ?? 1;
}

/** XP needed for the next level of a stat (null at the maximum). */
export function xpNeeded(state, key) {
  const level = stat(state, key);
  return level >= TUNING.statMax ? null : TUNING.xpPerLevel * level;
}

/** The founder's yearly pay from the company, dollars (finance checks the limits and pays it weekly). */
export function setSalary(state, salary) {
  state.founder.salary = Math.max(0, Math.round(num(salary)));
}

/** Is the founder out of action (burnout or a getaway)? Returns the reason or null. */
export function unavailable(state) {
  const f = state.founder;
  if (f.burnoutWeeks > 0) return `You are burned out for ${f.burnoutWeeks} more week${f.burnoutWeeks === 1 ? '' : 's'}.`;
  if (f.awayWeeks > 0) return `You are out of town for ${f.awayWeeks} more week${f.awayWeeks === 1 ? '' : 's'}.`;
  return null;
}

/** What an angel holding is worth today (peers' companies follow their public valuation). */
export function angelValue(state, bet) {
  if (bet.returns != null) return 0;
  if (bet.peer) {
    // Marked to that founder's latest public snapshot (their numbers never change this sim otherwise).
    const peer = (state.peers ?? []).find((p) => p.id === bet.peer);
    if (peer && bet.valuation > 0) return Math.round(clamp(bet.amount * (peer.biz.valuation / bet.valuation), 0, bet.amount * 100));
  }
  return bet.amount;
}

/** Personal cash plus everything the founder owns outside the company. */
export function personalWealth(state) {
  const f = state.founder;
  const assets = (f.assets ?? []).reduce((sum, a) => sum + a.value, 0);
  const angels = (f.angel ?? []).reduce((sum, bet) => sum + angelValue(state, bet), 0);
  return Math.round((f.cash ?? 0) + assets + angels);
}

/** How fast the founder's car is (1 = Uncle Ray's hatchback) and whether it drives itself. */
export function carInfo(state) {
  return car(state.founder.car) ?? CARS[0];
}

export function hasFlag(state, flag) {
  return Boolean(state.founder.flags[flag]);
}

// --------------------------------------------------------------- mutators ---

/** Spend energy on a personal action. Returns false (and spends nothing) when there is not enough. */
export function spendEnergy(state, n) {
  const f = state.founder;
  if (n <= 0) return true;
  if (unavailable(state) || f.energy < n) return false;
  f.energy = round(f.energy - n, 1);
  return true;
}

/**
 * Spend energy the way a determined founder does (G.5): what is there is used, and what is
 * missing is paid in stress ("push through"). Returns the shortfall.
 */
export function exert(state, n) {
  const f = state.founder;
  n = Math.max(0, num(n));
  const short = Math.max(0, n - f.energy);
  f.energy = round(Math.max(0, f.energy - n), 1);
  if (short > 0) addStress(state, short);
  return short;
}

export function restoreEnergy(state, n) {
  const f = state.founder;
  if (f.burnoutWeeks > 0) return;
  f.energy = round(clamp(f.energy + n, 0, maxEnergy(state)), 1);
}

/** Add XP to a stat; levels up (to 10 at most) when the bar fills. */
export function gainXp(state, key, n) {
  const f = state.founder;
  if (!STATS.includes(key) || !(n > 0)) return;
  f.xp[key] = round(f.xp[key] + n, 1);
  while (f.stats[key] < TUNING.statMax && f.xp[key] >= TUNING.xpPerLevel * f.stats[key]) {
    f.xp[key] = round(f.xp[key] - TUNING.xpPerLevel * f.stats[key], 1);
    f.stats[key] += 1;
    happen(state, 'founder.levelUp', { stat: key, level: f.stats[key] });
    toast(state, `${key[0].toUpperCase()}${key.slice(1)} is now ${f.stats[key]}.`, 'good');
  }
}

/** Set a stat directly by a number of levels (events, rewards). */
export function changeStat(state, key, d) {
  if (!STATS.includes(key)) return;
  state.founder.stats[key] = clamp(Math.round(state.founder.stats[key] + d), 1, TUNING.statMax);
}

export function addStress(state, n) {
  const f = state.founder;
  f.stress = round(clamp(f.stress + n, 0, 100), 1);
}

/** Change a relationship ('sam' | 'ray' | 'friends') and note that you showed up. */
export function changeRelationship(state, who, d) {
  const f = state.founder;
  if (f.relationships[who] == null) return;
  f.relationships[who] = round(clamp(f.relationships[who] + d, 0, 100), 1);
  if (d > 0) f.neglect[who] = 0;
}

export function earnPersonal(state, amount, why = 'other') {
  if (!(amount > 0)) return;
  state.founder.cash = Math.round(state.founder.cash + amount);
  if (why !== 'salary') happen(state, 'founder.paid', { amount, why });
}

/** Pay from personal cash. Returns false (and pays nothing) when there is not enough. */
export function spendPersonal(state, amount) {
  if (!(amount >= 0)) return false;
  if (state.founder.cash < amount) return false;
  state.founder.cash = Math.round(state.founder.cash - amount);
  return true;
}

export function setFlag(state, flag, value = true) {
  if (value) state.founder.flags[flag] = true;
  else delete state.founder.flags[flag];
}

/**
 * Record an angel investment paid from personal cash.
 * @param {{ name: string, amount: number, peer?: string, pct?: number }} spec
 * @returns {boolean} false when the founder cannot afford it
 */
export function addAngel(state, spec) {
  const list = state.founder.angel;
  // Keep the list bounded: the oldest settled bets go first.
  while (list.length >= CAPS.angels && list.some((b) => b.returns != null)) list.splice(list.findIndex((b) => b.returns != null), 1);
  if (list.length >= CAPS.angels) return false;
  const amount = Math.round(num(spec.amount));
  if (!(amount > 0) || !spendPersonal(state, amount)) return false;
  const bet = { id: newId(state, 'ang'), name: cleanText(spec.name, 40) ?? 'A stealth startup', amount, week: state.week };
  if (spec.peer) Object.assign(bet, { peer: String(spec.peer).slice(0, 40), stage: Math.round(num(spec.stage, 1)), valuation: Math.max(1, Math.round(num(spec.valuation, 1))) });
  list.push(bet);
  happen(state, 'angel.invested', { name: bet.name, amount });
  return true;
}

// ---------------------------------------------------------------- actions ---

/**
 * Do one of the personal activities of data/lifestyle.js. Shared by `founder/do` and the venue
 * activities; `prepaid` means the venue screen charges the energy (see venues.js), so it is not
 * checked or spent here.
 */
function doActivity(state, what, { prepaid = false, guests = 0 } = {}) {
  const def = activity(what);
  if (!def) return fail('That is not something you can do.');
  const f = state.founder;
  const away = unavailable(state);
  if (away) return fail(away);
  const restful = def.energy < 0;
  const company = state.company;
  if (what === 'hack' && company.product.built && company.product.queue.length === 0) return fail('Nothing is in the build queue. Start something in the Product app first.');
  if (what === 'hack' && !company.product.built && company.product.queue.length === 0) return fail('Start building your MVP first.');
  if (what === 'sell' && !company.product.built) return fail('There is nothing to sell yet. Finish the MVP first.');

  if (restful) {
    restoreEnergy(state, -def.energy);
  } else if (!prepaid) {
    // Too tired? Push through: the rest of the price is paid in stress (G.5).
    exert(state, def.energy);
  }
  addStress(state, def.stress);
  const result = { ok: true, what };
  if (what === 'hack') {
    Object.assign(result, product.founderHack(state));
    gainXp(state, 'tech', TUNING.hack.xp);
  } else if (what === 'sell') {
    Object.assign(result, market.founderSell(state));
    gainXp(state, 'hustle', TUNING.sell.xp);
  } else if (what === 'dinner') {
    changeRelationship(state, 'ray', 8);
    // Friends at the table (multiplayer) make it a better evening.
    const company_ = clamp(Math.round(num(guests)), 0, 3);
    if (company_ > 0) {
      addStress(state, -TUNING.guestBonus * company_);
      changeRelationship(state, 'friends', 2 * company_);
    }
  } else if (what === 'hangout') {
    changeRelationship(state, 'sam', 8);
  } else if (what === 'gym') {
    gainXp(state, 'grit', 3);
  } else if (what === 'drive') {
    changeRelationship(state, 'friends', 3);
  }
  happen(state, 'founder.did', { what, customers: result.customers, points: result.points });
  // A rest ends the week.
  if (restful) passWeeks(state, TUNING.restWeeks);
  return result;
}

function buy(state, action) {
  const f = state.founder;
  const item = home(action.id) ?? car(action.id) ?? collection(action.id);
  if (!item) return fail('That is not for sale.');
  const kind = home(action.id) ? 'home' : car(action.id) ? 'car' : 'collection';
  if (kind === 'home' && f.home === item.id) return fail('You already live there.');
  if (kind === 'car' && f.car === item.id) return fail('You already drive that.');
  if (kind === 'collection' && f.assets.some((a) => a.id === item.id)) return fail('You already own one. Two would be showing off.');
  if (f.cash < item.price) return fail(`You need ${money(item.price)} of your own money for that.`);
  if (kind === 'home' && item.rent > f.cash) return fail(`The rent is ${money(item.rent)} a week and you could not cover the first one.`);
  spendPersonal(state, item.price);
  if (kind !== 'collection') {
    // Trading up: the old home or car is sold (owned ones return part of their price).
    const old = f.assets.findIndex((a) => a.kind === kind);
    if (old >= 0) {
      f.cash += Math.round(f.assets[old].value);
      f.assets.splice(old, 1);
    }
    f[kind] = item.id;
  }
  if (item.price > 0) f.assets.push({ id: item.id, kind, name: item.name, value: Math.round(item.price * TUNING.resale) });
  happen(state, 'life.bought', { id: item.id, kind, name: item.name, price: item.price });
  return ok({ id: item.id, kind });
}

/** Public reputation earned by having given `total` dollars so far. */
function givingRep(total) {
  const D = TUNING.donate;
  return total > 0 ? Math.max(0, Math.log10(total) * D.repPerLog - D.repOffset) : 0;
}

function donate(state, action) {
  const amount = Math.round(num(action.amount));
  if (!(amount >= TUNING.donate.min)) return fail(`The smallest gift the foundation takes is ${money(TUNING.donate.min)}.`);
  const cause = CAUSES.find((c) => c.id === action.cause) ?? CAUSES[0];
  if (!spendPersonal(state, amount)) return fail('You do not have that much of your own money.');
  // Reputation follows the lifetime total, so many small gifts earn exactly what one big gift does.
  const before = state.founder.philanthropy;
  state.founder.philanthropy = before + amount;
  if (state.company) scrutiny.changeRep(state, 'public', round(givingRep(before + amount) - givingRep(before), 2));
  happen(state, 'life.donated', { amount, cause: cause.name });
  return ok({ amount });
}

/**
 * `life/angel { peer, amount? }`: buy a paper stake in another human founder's company at their
 * current public valuation (H.9); or `{ amount, name? }` for a small local startup.
 */
function angelAction(state, action) {
  const A = TUNING.angel;
  if (action.peer != null) {
    const peer = (state.peers ?? []).find((p) => p.id === action.peer);
    if (!peer) return fail('That founder is not in the city right now.');
    const amount = Math.round(num(action.amount, A.peerCheque));
    if (!(amount >= A.min)) return fail(`Angel cheques start at ${money(A.min)}.`);
    const already = state.founder.angel.filter((b) => b.peer === peer.id).reduce((sum, b) => sum + b.amount, 0);
    if (already + amount > A.peerMax) return fail(`You can put at most ${money(A.peerMax)} into one founder.`);
    if (state.founder.cash < amount) return fail('You do not have that much of your own money.');
    if (!addAngel(state, { name: peer.biz.company, amount, peer: peer.id, stage: peer.biz.stage, valuation: peer.biz.valuation })) return fail('Your angel portfolio is full.');
    return ok({ amount, peer: peer.id });
  }
  const amount = Math.round(num(action.amount));
  if (!(amount >= A.min)) return fail(`Angel cheques start at ${money(A.min)}.`);
  if (state.founder.cash < amount) return fail('You do not have that much of your own money.');
  if (!addAngel(state, { name: cleanText(action.name, 40) ?? 'A stealth startup', amount })) return fail('Your angel portfolio is full.');
  return ok({ amount });
}

function getaway(state, action) {
  const place = OUTER_AREAS.find((a) => a.id === action.id);
  if (!place) return fail('There is no road to that place.');
  const away = unavailable(state);
  if (away) return fail(away);
  if (!spendPersonal(state, place.cost)) return fail(`${place.name} costs ${money(place.cost)} of your own money.`);
  const f = state.founder;
  f.energy = maxEnergy(state);
  passWeeks(state, place.weeks); // the weeks away go by at once
  addStress(state, TUNING.getaway.stress);
  changeRelationship(state, 'friends', TUNING.getaway.friends);
  happen(state, 'life.getaway', { id: place.id, name: place.name, weeks: place.weeks });
  return ok({ weeks: place.weeks });
}

export const actions = {
  /** `founder/do { what }`: one of the activity ids of data/lifestyle.js. */
  'founder/do': (state, action) => doActivity(state, action.what),
  /** `life/buy { id }`: a home, a car or a collection piece, paid from personal cash. */
  'life/buy': buy,
  /** `life/donate { amount, cause? }` */
  'life/donate': donate,
  /** `life/angel { peer, amount? }` (another human founder) or `{ amount, name? }` (a local startup): your own money. */
  'life/angel': angelAction,
  /** `life/getaway { id }`: 'fogcoast' | 'vineyard' | 'tahoe'. */
  'life/getaway': getaway,
};

// ------------------------------------------------------- venue activities ---

function describeActivity(state, def) {
  const restful = def.energy < 0;
  let reason = unavailable(state);
  if (!reason && def.id === 'sell' && !state.company.product.built) reason = 'Finish the MVP first.';
  if (!reason && def.id === 'hack' && state.company.product.queue.length === 0) reason = state.company.product.built ? 'Nothing is in the build queue.' : 'Start the MVP first.';
  return {
    label: def.name,
    hint: restful ? `${def.blurb} Ends the week.` : def.blurb,
    cost: { energy: restful ? 0 : def.energy, cash: 0 },
    gain: { energy: restful ? -def.energy : 0, stress: def.stress },
    enabled: !reason,
    reason: reason ?? undefined,
    tone: restful ? 'good' : 'neutral',
  };
}

const run = (what) => (state, venue, payload, env) => doActivity(state, what, { prepaid: true, guests: env?.guests });

const shopItems = { 'car-dealer': CARS, realtor: HOMES, gallery: COLLECTIONS };
const groupOf = (def) => (def.energy < 0 ? 'rest' : def.id === 'hack' || def.id === 'sell' ? 'work' : 'life');

export const venueActivities = [
  // At home: one activity per entry of ACTIVITIES that has a spot in the house.
  ...ACTIVITIES.filter((def) => def.spot).map((def) => ({
    id: `founder/${def.id}`,
    group: groupOf(def),
    spot: def.spot,
    where: (state, venue) => Boolean(venue.home),
    describe: (state) => describeActivity(state, def),
    run: run(def.id),
  })),
  {
    id: 'founder/workout',
    group: 'life',
    where: (state, venue) => venue.id === 'gym',
    describe: (state) => describeActivity(state, activity('gym')),
    run: run('gym'),
  },
  {
    id: 'founder/meal',
    group: 'rest',
    where: (state, venue) => venue.id === 'ramen-bar' || venue.type === 'cafe',
    describe: (state) => ({ ...describeActivity(state, activity('eat')), label: 'Eat something real' }),
    run: run('eat'),
  },
  {
    id: 'founder/view',
    group: 'rest',
    where: (state, venue) => venue.type === 'landmark',
    describe: (state) => ({ ...describeActivity(state, activity('drive')), label: 'Take in the view', hint: 'Five quiet minutes with the whole bay in front of you. Ends the week.' }),
    run: run('drive'),
  },
  {
    id: 'life/shop',
    group: 'life',
    where: (state, venue) => Object.hasOwn(shopItems, venue.id),
    describe: (state, venue) => ({
      label: 'Browse',
      hint: 'Paid from your own money, not the company\u2019s.',
      cost: { energy: 0, cash: 0 },
      enabled: true,
      tone: 'neutral',
      options: shopItems[venue.id].filter((item) => item.id !== 'ownbrand' || state.company?.industry === 'hardware').map((item) => {
        const owned = state.founder.home === item.id || state.founder.car === item.id || state.founder.assets.some((a) => a.id === item.id);
        const afford = state.founder.cash >= item.price;
        return {
          id: item.id,
          label: item.name,
          hint: `${item.blurb} ${item.price ? money(item.price) : item.rent ? `${money(item.rent)}/week` : 'Free'}`,
          enabled: !owned && afford,
          reason: owned ? 'You have this.' : afford ? undefined : `You need ${money(item.price)}.`,
        };
      }),
    }),
    run: (state, venue, payload) => buy(state, { id: payload.option }),
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['founder.burnout', 'founder.did', 'founder.levelUp', 'founder.paid', 'relationship.strained', 'angel.invested', 'angel.resolved', 'life.bought', 'life.donated', 'life.getaway'];

/** `setup(state, stage)`: a founder who got this far has grown and has paid themselves a little. */
export function setup(state, stage, options = {}) {
  const f = state.founder;
  if (options.headStart) return;
  for (const s of STATS) f.stats[s] = clamp(Math.max(f.stats[s], 2 + Math.ceil(stage / 2)), 1, TUNING.statMax);
  f.cash = Math.max(f.cash, [2000, 3000, 20_000, 150_000, 2_000_000, 40_000_000, 120_000_000][stage - 1]);
  f.energy = maxEnergy(state);
  f.stress = Math.min(f.stress, 30);
}

export function alerts(state) {
  const f = state.founder;
  if (f.burnoutWeeks > 0) return [{ id: 'burnout', tone: 'bad', text: `Burned out for ${f.burnoutWeeks} more weeks` }];
  if (f.stress >= TUNING.stress.burnoutFrom) return [{ id: 'stress', tone: 'warn', text: 'Stress is in the red: rest before it costs you weeks', venue: 'home' }];
  return [];
}

export const selectors = {
  /**
   * The founder for the Life app: `{ name, background, stats, xp, xpNeeded, energy, maxEnergy, energyPerWeek,
   * stress, burnoutRisk, cash, salary, home, car, assets, relationships, angel: [{ …bet, value }], philanthropy, unavailable }`.
   */
  founderView(state) {
    const f = state.founder;
    const T = TUNING.stress;
    return {
      name: f.name,
      background: f.background,
      stats: { ...f.stats },
      xp: { ...f.xp },
      xpNeeded: Object.fromEntries(STATS.map((s) => [s, xpNeeded(state, s)])),
      energy: f.energy,
      maxEnergy: maxEnergy(state),
      energyPerWeek: energyPerWeek(state),
      stress: f.stress,
      burnoutRisk: round(clamp((f.stress - T.burnoutFrom) * T.burnoutPerPoint, 0, 1), 3),
      cash: f.cash,
      salary: f.salary,
      home: home(f.home) ?? null,
      car: carInfo(state),
      assets: f.assets.map((a) => ({ ...a })),
      relationships: { ...f.relationships },
      angel: f.angel.map((bet) => ({ ...bet, value: angelValue(state, bet) })),
      philanthropy: f.philanthropy,
      unavailable: unavailable(state),
    };
  },
  /** What the shops sell: `{ homes, cars, collections, causes, getaways }` (data/lifestyle.js and the outer areas). */
  lifestyleCatalog: () => ({ homes: HOMES, cars: CARS, collections: COLLECTIONS, causes: CAUSES, getaways: OUTER_AREAS }),
};

export const bot = {
  /** Every policy looks after the founder: rest at home when tired or frayed. */
  spare(state, api) {
    const f = state.founder;
    if (unavailable(state)) return;
    if (f.energy < 20 || f.stress > 70) api.act({ type: 'founder/do', what: f.stress > 70 ? 'gym' : 'sleep' });
  },
};
