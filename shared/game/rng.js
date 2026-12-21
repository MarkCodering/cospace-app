// Seeded random numbers. The cursor lives in the state (`state.rng`), so the
// same seed and the same actions always give the same game, also after a save
// and load. Every helper takes the state (it uses `state.rng`) or a bare
// cursor `{ s, n }`. For randomness that must not depend on what the player did
// (the city's economy, a venue's weekly mood) use `stream(seed, ...keys)`: a
// stateless generator that gives the same numbers for the same keys, always.
// This file imports nothing.

/** @typedef {{ s: number, n: number }} RngCursor `s` is the uint32 state, `n` counts draws. */

/** A fresh cursor for a seed (any number or string). */
export function makeRng(seed) {
  return { s: hash(seed), n: 0 };
}

/** A stable uint32 from a number or a string. */
export function hash(value) {
  let h = 2166136261;
  for (const ch of String(value ?? '')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  // One avalanche round, so neighbouring seeds do not give neighbouring streams.
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * A stateless stream: `const next = stream(citySeed, 'economy', cycleIndex)` returns a function
 * that gives the same floats in [0, 1) for the same arguments, whatever else has been drawn.
 * `next` can be passed to every helper below in place of the state (`pick(next, list)`).
 */
export function stream(seed, ...keys) {
  const c = makeRng([seed, ...keys].join('|'));
  return () => rand(c);
}

const cursor = (src) => src.rng ?? src;

/** A float in [0, 1). mulberry32. */
export function rand(src) {
  if (typeof src === 'function') return src();
  const c = cursor(src);
  c.s = (c.s + 0x6d2b79f5) >>> 0;
  c.n += 1;
  let t = c.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** An integer in [a, b], both ends included. */
export function int(src, a, b) {
  const lo = Math.ceil(Math.min(a, b));
  const hi = Math.floor(Math.max(a, b));
  return lo + Math.floor(rand(src) * (hi - lo + 1));
}

/** A float in [a, b). */
export function range(src, a, b) {
  return a + rand(src) * (b - a);
}

/** One item of the list (undefined for an empty list; still uses one draw). */
export function pick(src, list) {
  const r = rand(src);
  return list.length ? list[Math.floor(r * list.length)] : undefined;
}

/** True with probability p (clamped to 0..1). Always uses one draw. */
export function chance(src, p) {
  return rand(src) < p;
}

/** A normally distributed number (mean 0, deviation 1), clamped to ±4. Uses two draws. */
export function gauss(src) {
  const u = Math.max(rand(src), 1e-12);
  const v = rand(src);
  const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(-4, Math.min(4, g));
}

/** A shuffled copy of the list (the list itself is not changed). */
export function shuffle(src, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(src) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * One item chosen by weight. `weight(item)` gives a number ≥ 0; items with weight 0 are never
 * chosen. Returns undefined when nothing has weight. Always uses one draw.
 */
export function weighted(src, list, weight = (item) => item.weight ?? 1) {
  const r = rand(src);
  const weights = list.map((item) => Math.max(0, Number(weight(item)) || 0));
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return undefined;
  let at = r * total;
  for (let i = 0; i < list.length; i++) {
    at -= weights[i];
    if (at < 0) return list[i];
  }
  return list[list.length - 1];
}

/** `count` different items of the list, in random order. */
export function sample(src, list, count) {
  return shuffle(src, list).slice(0, Math.max(0, count));
}
