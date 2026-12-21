// The news feed: headlines written from what happens (see data/news.js) and
// a little ambient satire for quiet weeks. Any system can add headlines for
// its own happenings with `export const headlines = { 'type': [Headline, …] }`.

import { CAPS, NEWS_SOURCES } from '../constants.js';
import { HEADLINES, AMBIENT } from '../data/news.js';
import { industry } from '../data/industries.js';
import { emit, sound, uid as newId, pick, chance, capStart } from '../kit.js';
import { listsOf } from '../registry.js';
import { fillBrands, sourceName } from '../data/brands.js';
import { fill, money } from '../format.js';

export const id = 'news';

export const TUNING = {
  /** Chance per week of an ambient headline. */
  ambient: 0.3,
  /** At most this many headlines from one batch of happenings (the rest are dropped, oldest first kept). */
  perBatch: 4,
};

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.news = [];
}

export function migrate(state) {
  state.news ??= [];
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  if (chance(state, TUNING.ambient)) post(state, { ...pick(state, AMBIENT), tone: 'neutral', about: 'city' });
}

/**
 * Add a headline (newest first) and tell the interface.
 * @param {{ source?: 'press'|'social'|'nova'|'system', text: string, tone?: string, about?: string }} item `text` may use the brand slots of data/brands.js
 */
export function post(state, item) {
  const news = {
    id: newId(state, 'n'),
    week: state.week,
    source: NEWS_SOURCES.includes(item.source) ? item.source : 'social',
    text: fillBrands(String(item.text)),
    tone: item.tone ?? 'info',
    about: item.about ?? 'company',
  };
  state.news.unshift(news);
  capStart(state.news, CAPS.news);
  emit(state, { kind: 'news', item: news });
  return news;
}

/** The slots every template can use. */
function baseVars(state) {
  const c = state.company;
  return {
    company: c?.name ?? 'A stealth startup',
    founder: state.founder.name,
    product: c?.product?.name ?? 'the product',
    industry: c ? industry(c.industry).name : 'tech',
  };
}

/**
 * Post a headline from a template key of data/news.js (a happening type). Unknown keys post nothing.
 * @returns {object|null} the news item
 */
export function postTemplate(state, key, vars = {}) {
  const options = listsOf('headlines', HEADLINES).get(key);
  if (!options?.length) return null;
  const template = pick(state, options);
  const extra = vars.amount != null && vars.amountText == null ? { amountText: money(vars.amount) } : {};
  return post(state, { source: template.source, tone: template.tone, text: fill(template.text, { ...baseVars(state), ...extra, ...vars }), about: key.split('.')[0] });
}

/** @param {import('../types.js').GameState} state */
export function onHappenings(state, list) {
  let posted = 0;
  for (const h of list) {
    if (posted >= TUNING.perBatch) break;
    if (!listsOf('headlines', HEADLINES).has(h.type)) continue;
    if (h.type === 'lab.milestone' && h.data.capability < 50) continue;
    if (postTemplate(state, h.type, h.data)) posted += 1;
  }
  if (posted) sound(state, 'news');
}

// ------------------------------------------------------------- extensions ---

export const selectors = {
  /** The feed, newest first: `[{ id, week, source, sourceName, text, tone, about }]` (at most `limit`, default 30). */
  newsFeed: (state, limit = 30) => (state.news ?? []).slice(0, Math.max(0, limit)).map((n) => ({ ...n, sourceName: sourceName(n.source) })),
};
