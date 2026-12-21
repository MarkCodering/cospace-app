// The public face of a company: what other founders in the same city see on
// the Rich List. The server relays these between players, so everything that
// comes back in goes through sanitizePublic() and is never trusted.

import { INDUSTRIES, ENDINGS, CREATE, MAX_STAGE } from './constants.js';
import * as selectors from './selectors.js';

/** Version of the snapshot format. */
export const PUBLIC_VERSION = 1;

const LIMITS = { company: CREATE.nameMax, founder: 40, headline: 90, glyph: 4, money: 1e15, week: 100000 };
const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR = '#f2a65a';

/**
 * A small flat object (well under 1 KB as JSON) with the company's public numbers.
 * Returns null while there is no company yet.
 * @param {import('./types.js').GameState} state
 * @returns {import('./types.js').PublicSnapshot | null}
 */
export function publicSnapshot(state) {
  const company = state?.company;
  if (!company) return null;
  const about = state.news.find((item) => item.about !== 'city' && item.source !== 'nova');
  return {
    v: PUBLIC_VERSION,
    company: company.name,
    founder: state.founder.name,
    industry: company.industry,
    color: company.color,
    glyph: company.logo.glyph,
    shape: company.logo.shape,
    stage: company.stage,
    valuation: Math.round(selectors.valuation(state)),
    netWorth: Math.round(selectors.netWorth(state)),
    mrr: Math.round(selectors.mrr(state)),
    week: state.week,
    lab: company.lab?.built ? Math.round(company.lab.capability) : null,
    ending: state.ending?.id ?? null,
    headline: clip(about?.text ?? `${company.name} is at the ${selectors.stageInfo(state).name} stage.`, LIMITS.headline),
    sandbox: Boolean(state.sandbox),
  };
}

/** Printable text only, trimmed and cut to `max` characters; null when nothing is left. */
function text(value, max) {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  return clean ? clip(clean, max) : null;
}

function clip(value, max) {
  const chars = [...String(value)];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('');
}

/** A finite number inside [min, max], or null. */
function number(value, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

/**
 * Rebuild a snapshot field by field from untrusted input. Types and ranges are checked, strings
 * are cut to length, unknown keys are dropped.
 * @param {unknown} raw
 * @returns {import('./types.js').PublicSnapshot | null} null when the input is not a usable snapshot
 */
export function sanitizePublic(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== PUBLIC_VERSION) return null;
  const company = text(raw.company, LIMITS.company);
  const founder = text(raw.founder, LIMITS.founder);
  const valuation = number(raw.valuation, 0, LIMITS.money);
  const netWorth = number(raw.netWorth, -LIMITS.money, LIMITS.money);
  const mrr = number(raw.mrr, 0, LIMITS.money);
  const week = number(raw.week, 0, LIMITS.week);
  const stage = number(raw.stage, 1, MAX_STAGE);
  if (!company || !founder || valuation == null || netWorth == null || mrr == null || week == null || stage == null) return null;
  if (!INDUSTRIES.includes(raw.industry)) return null;
  const lab = raw.lab == null ? null : number(raw.lab, 0, 100);
  return {
    v: PUBLIC_VERSION,
    company,
    founder,
    industry: raw.industry,
    color: typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : DEFAULT_COLOR,
    glyph: text(raw.glyph, LIMITS.glyph) ?? company[0].toUpperCase(),
    shape: CREATE.logoShapes.includes(raw.shape) ? raw.shape : CREATE.logoShapes[0],
    stage: Math.round(stage),
    valuation: Math.round(valuation),
    netWorth: Math.round(netWorth),
    mrr: Math.round(mrr),
    week: Math.round(week),
    lab: lab == null ? null : Math.round(lab),
    ending: ENDINGS.includes(raw.ending) ? raw.ending : null,
    headline: text(raw.headline, LIMITS.headline) ?? '',
    sandbox: raw.sandbox === true,
  };
}
