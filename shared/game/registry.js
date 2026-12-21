// The ordered list of systems, and the tables collected from what they export.
// This is the one extension point of the simulation: a system adds an action,
// an effect, a selector, a duel kind… by exporting it (see SystemModule in
// types.js); nothing in a frozen file has to change.
//
// Nothing here is read at module load (F.10): the tables are built on first
// use, so any file of shared/game can be imported on its own, in any order.

import { registerHappenings } from './kit.js';
import * as economy from './systems/economy.js';
import * as founder from './systems/founder.js';
import * as product from './systems/product.js';
import * as market from './systems/market.js';
import * as team from './systems/team.js';
import * as finance from './systems/finance.js';
import * as ops from './systems/ops.js';
import * as corp from './systems/corp.js';
import * as funding from './systems/funding.js';
import * as rivals from './systems/rivals.js';
import * as scrutiny from './systems/scrutiny.js';
import * as lab from './systems/lab.js';
import * as events from './systems/events.js';
import * as story from './systems/story.js';
import * as news from './systems/news.js';
import * as venues from './systems/venues.js';
import * as debug from './debug.js';

/**
 * Every system, in tick order: economy → founder → product → market → team → finance → ops →
 * corp → funding → rivals → scrutiny → lab → events → story → news → venues.
 * @type {import('./types.js').SystemModule[]}
 */
export const SYSTEMS = [economy, founder, product, market, team, finance, ops, corp, funding, rivals, scrutiny, lab, events, story, news, venues];

/** The ids of the systems, in tick order. */
export const SYSTEM_IDS = ['economy', 'founder', 'product', 'market', 'team', 'finance', 'ops', 'corp', 'funding', 'rivals', 'scrutiny', 'lab', 'events', 'story', 'news', 'venues'];

/** Systems plus the modules that only contribute tables (debug.js). */
const modules = () => [...SYSTEMS, debug];

/** Happenings the engine itself raises. */
export const CORE_HAPPENINGS = ['company.created', 'travel.arrived', 'duel.won', 'duel.lost', 'peer.milestone', 'game.restarted'];

const cache = new Map();

function once(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

/** The system with this id (undefined when unknown). */
export function system(id) {
  return once('#byId', () => new Map(SYSTEMS.map((s) => [s.id, s]))).get(id);
}

/**
 * Every system's export `name` (an object of functions or specs) merged into one Map
 * `key → { value, owner }`, in registry order. The same key from two modules throws.
 * `core` (optional) are the entries of the frozen file that owns the table; they count as
 * owner `coreOwner` and clash with system keys just the same.
 *
 * Tables in use: `actions`, `choiceHandlers`, `duelHandlers`, `duelKinds`, `effects`,
 * `conditions`, `selectors`, `unlocks`, `apps`.
 * @returns {Map<string, { value: any, owner: string }>}
 */
export function table(name, core = null, coreOwner = 'core') {
  return once(name, () => {
    const map = new Map();
    const add = (key, value, owner) => {
      if (map.has(key)) throw new Error(`Two modules export the ${name} entry "${key}": ${map.get(key).owner} and ${owner}`);
      map.set(key, { value, owner });
    };
    for (const [key, value] of Object.entries(core ?? {})) add(key, value, coreOwner);
    for (const mod of modules()) {
      const part = mod[name];
      if (part == null) continue;
      if (typeof part !== 'object' || Array.isArray(part)) throw new Error(`${mod.id}: the export "${name}" must be an object`);
      for (const [key, value] of Object.entries(part)) add(key, value, mod.id);
    }
    return map;
  });
}

/**
 * Every system's export `name` when it is a list (or a function returning a list is NOT called
 * here): the lists joined in registry order as `{ value, owner }`.
 * Lists in use: `venueActivities`, `happenings`, `events` (deck entries, see EventDef), `tips`
 * (Nova's tips, see data/nova.js).
 */
export function listOf(name) {
  return once(`[]${name}`, () => {
    const out = [];
    for (const mod of modules()) {
      const part = mod[name];
      if (part == null) continue;
      if (!Array.isArray(part)) throw new Error(`${mod.id}: the export "${name}" must be a list`);
      for (const value of part) out.push({ value, owner: mod.id });
    }
    return out;
  });
}

/**
 * Every system that exports a function called `name`, in registry order: `[{ fn, owner }]`.
 * Hooks in use: `alerts(state)`, `setup(state, stage, options)`.
 */
export function hooks(name) {
  return once(`()${name}`, () => modules().filter((mod) => typeof mod[name] === 'function').map((mod) => ({ fn: mod[name], owner: mod.id })));
}

/**
 * Every system's export `name` when it is an object of lists (`{ key: [item, …] }`): the lists
 * joined per key, `core` first, as a Map `key → item[]`. Several modules may add to one key.
 * In use: `headlines` (happening type → Headline[], see data/news.js).
 */
export function listsOf(name, core = null) {
  return once(`{}${name}`, () => {
    const map = new Map();
    const add = (key, items, owner) => {
      if (!Array.isArray(items)) throw new Error(`${owner}: the ${name} entry "${key}" must be a list`);
      map.set(key, [...(map.get(key) ?? []), ...items]);
    };
    for (const [key, items] of Object.entries(core ?? {})) add(key, items, 'core');
    for (const mod of modules()) {
      const part = mod[name];
      if (part == null) continue;
      if (typeof part !== 'object' || Array.isArray(part)) throw new Error(`${mod.id}: the export "${name}" must be an object of lists`);
      for (const [key, items] of Object.entries(part)) add(key, items, mod.id);
    }
    return map;
  });
}

/** Every venue activity (see VenueActivity in types.js), keyed by id. Two activities with one id throw. */
export function activities() {
  return once('#activities', () => {
    const map = new Map();
    for (const { value, owner } of listOf('venueActivities')) {
      if (!value || typeof value.id !== 'string') throw new Error(`${owner}: a venue activity needs an id`);
      if (map.has(value.id)) throw new Error(`Two modules offer the venue activity "${value.id}": ${map.get(value.id).owner} and ${owner}`);
      map.set(value.id, { value, owner });
    }
    return map;
  });
}

/** Every registered happening type (`export const happenings = ['pitch.won', …]`), with its owner. */
export function happeningTypes() {
  return once('#happenings', () => {
    const map = new Map(CORE_HAPPENINGS.map((type) => [type, 'engine']));
    for (const { value, owner } of listOf('happenings')) {
      if (map.has(value) && map.get(value) !== owner) throw new Error(`Two modules register the happening "${value}": ${map.get(value)} and ${owner}`);
      map.set(value, owner);
    }
    registerHappenings(map.keys());
    return map;
  });
}

/** Forget the collected tables (tests that register a fake system call this before and after). */
export function resetTables() {
  cache.clear();
  registerHappenings(null);
}
