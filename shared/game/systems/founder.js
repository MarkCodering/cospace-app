// The founder: five stats that grow with use, energy and stress, the people
// who matter, and personal money (which is not the company's money).

import { STATS } from '../constants.js';
import { BACKGROUNDS, HOMES, CARS, COLLECTIONS, CAUSES, ACTIVITIES, background, home, car, collection, activity } from '../data/lifestyle.js';
import { OUTER_AREAS } from '../data/districts.js';
import { clamp, round, happen, toast, show, fail, ok, id as newId, int, chance, num } from '../kit.js';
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
  energy: { base: 60, perHustle: 4, max: 100, recovery: 38, burnoutRecovery: 0 },
  /** Restful activities (the ones that give energy back) allowed per week. */
  restsPerWeek: 2,
  stress: {
    relief: 2, // weekly, plus `perGrit` per point of Grit
    perGrit: 0.35,
    crunch: 3,
    lowRunway: 3, // runway under `lowRunwayWeeks`
    lowRunwayWeeks: 8,
    perConflict: 1.5,
    perScrutinyLevel: 1,
    burnoutAt: 100,
    afterBurnout: 55,
  },
  burnoutWeeks: [2, 3],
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
  hack: { points: 5, perTech: 1.4, xp: 6 },
  sell: { base: 2, perHustle: 0.6, perCharisma: 0.3, xp: 6, stageScale: [1, 1.5, 3, 6, 12, 25, 40] },
  donate: { repPerLog: 2.5 },
  angel: { resolveChance: 0.06, outcomes: [[0.55, 0], [0.25, 1.5], [0.15, 5], [0.05, 30]] },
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
    cash: Math.max(0, Math.round(carry.cash ?? 500)),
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
  return {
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
  if (f.burnoutWeeks > 0) {
    f.burnoutWeeks -= 1;
    f.energy = 0;
    if (f.burnoutWeeks === 0) {
      f.energy = round(maxEnergy(state) * 0.6);
      toast(state, 'You are back on your feet. Maybe pace it this time.', 'good');
    }
  } else if (f.stress >= T.stress.burnoutAt) {
    burnOut(state);
  } else {
    const rest = T.energy.recovery + (home(f.home)?.energy ?? 0) - Math.max(0, f.stress - 60) * 0.3;
    f.energy = round(clamp(f.energy + rest, 0, maxEnergy(state)), 1);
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
}

function burnOut(state) {
  const f = state.founder;
  f.burnoutWeeks = int(state, TUNING.burnoutWeeks[0], TUNING.burnoutWeeks[1]);
  f.stress = TUNING.stress.afterBurnout;
  f.energy = 0;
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

/** The most energy the founder can hold (Hustle raises it). */
export function maxEnergy(state) {
  const T = TUNING.energy;
  return Math.min(T.max, T.base + (state.founder.stats?.hustle ?? 3) * T.perHustle);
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
  if (bet.peer && bet.pct) {
    const peer = state.city?.peers?.find((p) => p.id === bet.peer);
    if (peer) return Math.round(peer.valuation * bet.pct);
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
  const amount = Math.round(num(spec.amount));
  if (!(amount > 0) || !spendPersonal(state, amount)) return false;
  const bet = { id: newId(state, 'ang'), name: String(spec.name).slice(0, 40), amount, week: state.week };
  if (spec.peer) Object.assign(bet, { peer: String(spec.peer).slice(0, 40), pct: clamp(num(spec.pct), 0, 1) });
  state.founder.angel.push(bet);
  happen(state, 'angel.invested', { name: bet.name, amount });
  return true;
}

// ---------------------------------------------------------------- actions ---

/**
 * Do one of the personal activities of data/lifestyle.js. Shared by `founder/do` and the venue
 * activities; `prepaid` means the venue screen charges the energy (see venues.js), so it is not
 * checked or spent here.
 */
function doActivity(state, what, { prepaid = false } = {}) {
  const def = activity(what);
  if (!def) return fail('That is not something you can do.');
  const f = state.founder;
  const away = unavailable(state);
  if (away) return fail(away);
  const restful = def.energy < 0;
  if (restful && f.rests >= TUNING.restsPerWeek) return fail('You have rested enough for one week. The week has to move on.');
  if (!restful && !prepaid && f.energy < def.energy) return fail('You are too tired for that. Rest, or wait for next week.');
  const company = state.company;
  if (what === 'hack' && company.product.built && company.product.queue.length === 0) return fail('Nothing is in the build queue. Start something in the Product app first.');
  if (what === 'hack' && !company.product.built && company.product.queue.length === 0) return fail('Start building your MVP first.');
  if (what === 'sell' && !company.product.built) return fail('There is nothing to sell yet. Finish the MVP first.');

  if (restful) {
    f.rests += 1;
    restoreEnergy(state, -def.energy);
  } else if (!prepaid) {
    spendEnergy(state, def.energy);
  }
  addStress(state, def.stress);
  const result = { ok: true, what };
  if (what === 'hack') {
    const bonus = f.background === 'dropout' ? 1.15 : 1;
    result.points = round((TUNING.hack.points + f.stats.tech * TUNING.hack.perTech) * bonus, 1);
    product.addBuildPoints(state, result.points);
    gainXp(state, 'tech', TUNING.hack.xp);
  } else if (what === 'sell') {
    const S = TUNING.sell;
    const bonus = f.background === 'hustler' ? 1.25 : 1;
    const base = (S.base + f.stats.hustle * S.perHustle + f.stats.charisma * S.perCharisma) * bonus;
    result.customers = Math.max(1, Math.round(base * S.stageScale[company.stage - 1] * (0.7 + 0.6 * int(state, 0, 100) / 100) * (0.5 + company.product.quality / 100)));
    market.addCustomers(state, result.customers);
    gainXp(state, 'hustle', S.xp);
  } else if (what === 'dinner') {
    changeRelationship(state, 'ray', 8);
  } else if (what === 'hangout') {
    changeRelationship(state, 'sam', 8);
  } else if (what === 'gym') {
    gainXp(state, 'grit', 3);
  } else if (what === 'drive') {
    changeRelationship(state, 'friends', 3);
  }
  happen(state, 'founder.did', { what, ...(result.customers ? { customers: result.customers } : {}) });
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

function donate(state, action) {
  const amount = Math.round(num(action.amount));
  if (!(amount >= 100)) return fail('The smallest gift the foundation takes is $100.');
  const cause = CAUSES.find((c) => c.id === action.cause) ?? CAUSES[0];
  if (!spendPersonal(state, amount)) return fail('You do not have that much of your own money.');
  state.founder.philanthropy += amount;
  scrutiny.changeRep(state, 'public', round(Math.log10(amount) * TUNING.donate.repPerLog - 4, 1));
  happen(state, 'life.donated', { amount, cause: cause.name });
  return ok({ amount });
}

function angelAction(state, action) {
  const amount = Math.round(num(action.amount));
  if (!(amount >= 1000)) return fail('Angel cheques start at $1,000.');
  if (state.founder.cash < amount) return fail('You do not have that much of your own money.');
  addAngel(state, { name: typeof action.name === 'string' && action.name.trim() ? action.name.trim() : 'A stealth startup', amount });
  return ok({ amount });
}

function getaway(state, action) {
  const place = OUTER_AREAS.find((a) => a.id === action.id);
  if (!place) return fail('There is no road to that place.');
  const away = unavailable(state);
  if (away) return fail(away);
  if (!spendPersonal(state, place.cost)) return fail(`${place.name} costs ${money(place.cost)} of your own money.`);
  const f = state.founder;
  f.awayWeeks = place.weeks;
  f.energy = maxEnergy(state);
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
  /** `life/angel { amount, name? }`: back another founder with your own money. */
  'life/angel': angelAction,
  /** `life/getaway { id }`: 'fogcoast' | 'vineyard' | 'tahoe'. */
  'life/getaway': getaway,
};

// ------------------------------------------------------- venue activities ---

function describeActivity(state, def) {
  const f = state.founder;
  const restful = def.energy < 0;
  let reason = unavailable(state);
  if (!reason && restful && f.rests >= TUNING.restsPerWeek) reason = 'You have rested enough this week.';
  if (!reason && def.id === 'sell' && !state.company.product.built) reason = 'Finish the MVP first.';
  if (!reason && def.id === 'hack' && state.company.product.queue.length === 0) reason = state.company.product.built ? 'Nothing is in the build queue.' : 'Start the MVP first.';
  return {
    label: def.name,
    hint: def.blurb,
    cost: { energy: restful ? 0 : def.energy, cash: 0 },
    gain: { energy: restful ? -def.energy : 0, stress: def.stress },
    enabled: !reason,
    reason: reason ?? undefined,
    tone: restful ? 'good' : 'neutral',
    spot: def.spot,
  };
}

const PREPAID = { prepaid: true };

const shopItems = { 'car-dealer': CARS, realtor: HOMES, gallery: COLLECTIONS };

export const venueActivities = [
  // At home: one activity per entry of ACTIVITIES, each at its spot in the house.
  ...ACTIVITIES.map((def) => ({
    id: `founder/${def.id}`,
    where: (state, venue) => Boolean(venue.home),
    describe: (state) => describeActivity(state, def),
    run: (state) => doActivity(state, def.id, PREPAID),
  })),
  {
    id: 'founder/workout',
    where: (state, venue) => venue.id === 'gym',
    describe: (state) => ({ ...describeActivity(state, activity('gym')), spot: undefined }),
    run: (state) => doActivity(state, 'gym', PREPAID),
  },
  {
    id: 'founder/meal',
    where: (state, venue) => venue.id === 'ramen-bar' || venue.type === 'cafe',
    describe: (state) => ({ ...describeActivity(state, activity('eat')), label: 'Eat something real', spot: undefined }),
    run: (state) => doActivity(state, 'eat', PREPAID),
  },
  {
    id: 'founder/view',
    where: (state, venue) => venue.type === 'landmark',
    describe: (state) => ({ ...describeActivity(state, activity('drive')), label: 'Take in the view', hint: 'Five quiet minutes with the whole bay in front of you.', spot: undefined }),
    run: (state) => doActivity(state, 'drive', PREPAID),
  },
  {
    id: 'life/shop',
    where: (state, venue) => Boolean(shopItems[venue.id]),
    describe: (state, venue) => ({
      label: 'Browse',
      hint: 'Paid from your own money, not the company\u2019s.',
      cost: { energy: 0, cash: 0 },
      enabled: true,
      tone: 'neutral',
      options: shopItems[venue.id].map((item) => {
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
