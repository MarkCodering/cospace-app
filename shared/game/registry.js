// The ordered list of systems. It lives in its own file so that a system can
// read it (the venues system collects every system's activities) without
// importing the engine.

import * as economy from './systems/economy.js';
import * as founder from './systems/founder.js';
import * as product from './systems/product.js';
import * as market from './systems/market.js';
import * as team from './systems/team.js';
import * as finance from './systems/finance.js';
import * as funding from './systems/funding.js';
import * as rivals from './systems/rivals.js';
import * as scrutiny from './systems/scrutiny.js';
import * as lab from './systems/lab.js';
import * as events from './systems/events.js';
import * as story from './systems/story.js';
import * as news from './systems/news.js';
import * as venues from './systems/venues.js';

/**
 * Every system, in tick order (B.10): economy → founder → product → market → team → finance →
 * funding → rivals → scrutiny → lab → events → story → news → venues.
 * @type {import('./types.js').SystemModule[]}
 */
export const SYSTEMS = [economy, founder, product, market, team, finance, funding, rivals, scrutiny, lab, events, story, news, venues];

const BY_ID = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]));

/** The system with this id (undefined when unknown). */
export function system(id) {
  return BY_ID[id];
}
