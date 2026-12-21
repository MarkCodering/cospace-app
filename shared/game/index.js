// The barrel: the ONE file the client and the tests import (the server imports public.js, and
// the bot is its own entry point, `shared/game/bot.js`, so that the client can load it lazily).
//
//   import { createGame, tick, act, drainOutbox, serialize, deserialize, selectors } from 'shared/game/index.js';
//
// `selectors` is one object: the functions of selectors.js plus every system's `selectors`
// export. `systems` is every system module by id (`systems.team.payrollPerWeek(state)`).

import { all } from './selectors.js';
import { SYSTEMS } from './registry.js';

export * from './constants.js';
export { createGame, createCompany, setupAt, serialize, deserialize } from './state.js';
export { tick, act, drainOutbox, actionTypes } from './engine.js';
export { config } from './kit.js';
export { SYSTEMS, SYSTEM_IDS, system, activities, happeningTypes, resetTables } from './registry.js';
export { sanitizePublic, sanitizePeers, cleanText, PUBLIC_VERSION, PUBLIC_LIMITS } from './public.js';
export { publicSnapshot } from './selectors.js';
export * as format from './format.js';
export * as effects from './effects.js';
export * as data from './data/index.js';
export * as rng from './rng.js';
export * as kit from './kit.js';
export * as duel from './duel.js';
export * as registry from './registry.js';

/** Every selector by name (see selectors.js `all()`). */
export const selectors = all();

/** Every system module by id, in tick order. */
export const systems = Object.freeze(Object.fromEntries(SYSTEMS.map((module) => [module.id, module])));
