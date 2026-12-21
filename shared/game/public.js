// What crosses the network about a company. The server relays these snapshots
// between players, so everything that comes back in goes through
// sanitizePublic() and is never trusted. This file imports nothing but
// constants.js (the server imports it directly); publicSnapshot(state), which
// builds a snapshot from a game, lives in selectors.js.

import { INDUSTRIES, ENDINGS, CREATE, MAX_STAGE, CAPS, DEFAULTS } from './constants.js';

/** Version of the snapshot format. */
export const PUBLIC_VERSION = 2;

export const PUBLIC_LIMITS = { company: CREATE.nameMax, founder: 40, headline: 90, glyph: 4, id: 40, money: 1e15, week: 100000 };
const HEX = /^#[0-9a-f]{6}$/i;
const PLACE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PEER_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
// Control characters, markup brackets, and the invisible characters that reorder or hide text
// (bidi overrides and isolates, zero-width characters, byte-order mark, line separators).
const UNSAFE = /[\u0000-\u001f\u007f-\u009f<>\u061c\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

/**
 * Printable text only, spaces collapsed, trimmed and cut to `max` characters; null when the value
 * is not a string or nothing is left. Use it on every name a player types.
 */
export function cleanText(value, max = 200) {
  if (typeof value !== 'string') return null;
  // Cut first: a megabyte of input must not cost a megabyte of work.
  const clean = value.slice(0, max * 8).replace(UNSAFE, '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const chars = [...clean];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : clean;
}

/** A finite number inside [min, max] (never -0), or null. */
function number(value, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  return value === 0 ? 0 : value;
}

const whole = (value, min, max) => {
  const n = number(value, min, max);
  return n == null ? null : Math.round(n) || 0;
};

/**
 * Rebuild a snapshot field by field from untrusted input. Types and ranges are checked, strings
 * are cleaned and cut to length, unknown keys are dropped.
 * @param {unknown} raw
 * @returns {import('./types.js').PublicSnapshot | null} null when the input is not a usable snapshot
 */
export function sanitizePublic(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== PUBLIC_VERSION) return null;
  const company = cleanText(raw.company, PUBLIC_LIMITS.company);
  const founder = cleanText(raw.founder, PUBLIC_LIMITS.founder);
  const valuation = whole(raw.valuation, 0, PUBLIC_LIMITS.money);
  const netWorth = whole(raw.netWorth, -PUBLIC_LIMITS.money, PUBLIC_LIMITS.money);
  const mrr = whole(raw.mrr, 0, PUBLIC_LIMITS.money);
  const week = whole(raw.week, 0, PUBLIC_LIMITS.week);
  const stage = whole(raw.stage, 1, MAX_STAGE);
  if (!company || !founder || valuation == null || netWorth == null || mrr == null || week == null || stage == null) return null;
  if (!INDUSTRIES.includes(raw.industry)) return null;
  const lab = raw.lab == null ? null : whole(raw.lab, 0, 100);
  const stageWeeks = [];
  if (Array.isArray(raw.stageWeeks)) {
    for (const w of raw.stageWeeks.slice(0, MAX_STAGE)) {
      const n = whole(w, 0, PUBLIC_LIMITS.week);
      if (n == null) break;
      stageWeeks.push(n);
    }
  }
  const netWorthAt = [];
  if (Array.isArray(raw.netWorthAt)) {
    for (const w of raw.netWorthAt.slice(0, CAPS.netWorthSamples)) netWorthAt.push(whole(w, -PUBLIC_LIMITS.money, PUBLIC_LIMITS.money) ?? 0);
  }
  const place = (value) => (typeof value === 'string' && PLACE.test(value) ? value : null);
  return {
    v: PUBLIC_VERSION,
    company,
    founder,
    industry: raw.industry,
    color: typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : DEFAULTS.founder.color,
    glyph: cleanText(raw.glyph, PUBLIC_LIMITS.glyph) ?? [...company][0].toUpperCase(),
    shape: CREATE.logoShapes.includes(raw.shape) ? raw.shape : CREATE.logoShapes[0],
    stage,
    valuation,
    netWorth,
    mrr,
    week,
    stageWeeks,
    netWorthAt,
    away: place(raw.away),
    hq: place(raw.hq),
    lab,
    ending: ENDINGS.includes(raw.ending) ? raw.ending : null,
    headline: cleanText(raw.headline, PUBLIC_LIMITS.headline) ?? '',
    sandbox: raw.sandbox === true,
  };
}

/**
 * Clean the list the server sends with `city/peers`: `[{ id, name, biz }]`. Entries without a
 * usable id or snapshot are dropped, so are sandbox games, repeated ids and anything past the cap.
 * @returns {{ peers: import('./types.js').Peer[], dropped: number }}
 */
export function sanitizePeers(list, max = CAPS.peers) {
  const peers = [];
  const seen = new Set();
  let dropped = 0;
  if (!Array.isArray(list)) return { peers, dropped };
  for (const raw of list) {
    const id = raw && typeof raw === 'object' && typeof raw.id === 'string' && PEER_ID.test(raw.id) ? raw.id : null;
    const biz = id && !seen.has(id) && peers.length < max ? sanitizePublic(raw.biz) : null;
    if (!biz || biz.sandbox) {
      dropped += 1;
      continue;
    }
    seen.add(id);
    peers.push({ id, name: cleanText(raw.name, PUBLIC_LIMITS.founder) ?? biz.founder, biz });
  }
  return { peers, dropped };
}
