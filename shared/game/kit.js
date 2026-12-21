// The small toolbox every system imports: the outbox, pending modals, the
// happenings bus, ids, numbers and the seeded random helpers. A system never
// imports engine.js; it imports this.

import { CAPS } from './constants.js';

export { rand, int, range, pick, chance, gauss, shuffle, weighted, sample } from './rng.js';

// --------------------------------------------------------------- numbers ---

/** `n` kept inside [min, max]; not-a-number becomes `min`. */
export function clamp(n, min = 0, max = 100) {
  n = Number(n);
  if (Number.isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/** From `a` to `b` by fraction `f` (not clamped). */
export function lerp(a, b, f) {
  return a + (b - a) * f;
}

/** Round to `digits` decimals (default: whole numbers). Keeps saved states short and stable. */
export function round(n, digits = 0) {
  const k = 10 ** digits;
  return Math.round((Number(n) || 0) * k) / k;
}

/** Move `value` toward `target` by at most `step`. */
export function approach(value, target, step) {
  if (value < target) return Math.min(target, value + step);
  return Math.max(target, value - step);
}

/** A finite number, or `fallback`. */
export function num(value, fallback = 0) {
  value = Number(value);
  return Number.isFinite(value) ? value : fallback;
}

// ------------------------------------------------------------------- ids ---

/** A unique id like "ev12" from the counter kept in the state. */
/**
 * Drop every `undefined` field of a plain value, in place and all the way down, so that what is
 * stored in the state is exactly what JSON would keep. Returns the value.
 */
export function prune(value) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = value[i] === undefined ? null : prune(value[i]);
  } else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (value[key] === undefined) delete value[key];
      else prune(value[key]);
    }
  }
  return value;
}

export function id(state, prefix = 'id') {
  state.ids = (state.ids ?? 0) + 1;
  return `${prefix}${state.ids}`;
}

// ---------------------------------------------------------------- outbox ---

/** Queue something for the interface (see the OutboxItem typedef). */
export function emit(state, item) {
  state.outbox.push(item);
  return item;
}

/** A short message. `tone`: 'good' | 'bad' | 'warn' | 'info' | 'neutral'. */
export function toast(state, text, tone = 'info') {
  return emit(state, { kind: 'toast', text: String(text), tone });
}

/** A sound cue by id (the audio module decides what it sounds like). */
export function sound(state, soundId) {
  return emit(state, { kind: 'sound', id: soundId });
}

/** A celebration (confetti, fanfare): `what` names it, e.g. 'stage', 'launch', 'round'. */
export function celebrate(state, what, data = {}) {
  return emit(state, { kind: 'celebrate', what, ...data });
}

/** Something visible in the 3D world changed (billboards, HQ, the lab site): the world layer refreshes. */
export function world(state, change, data = {}) {
  return emit(state, { kind: 'world', change, ...data });
}

/**
 * Open a modal that needs an answer. It is kept in `state.events.pending` until the player
 * answers with `{ type: 'event/choose', id, choice }`; the engine then calls
 * `choiceHandlers[modal.handler](state, pending, choiceId)` of whichever system owns that key.
 *
 * @param {import('./types.js').ModalSpec} modal `handler` and at least one choice are required
 *   for an answer to mean anything; `id` is filled in when missing. Extra facts the handler will
 *   need go in `modal.data` (plain JSON).
 * @returns {import('./types.js').ModalSpec} the stored modal (with its id)
 */
export function raise(state, modal) {
  const pending = prune({
    type: 'event',
    title: '',
    body: '',
    ...modal,
    id: modal.id ?? id(state, 'm'),
    week: state.week,
    choices: modal.choices?.length ? modal.choices : [{ id: 'ok', label: 'OK' }],
  });
  state.events.pending.push(pending);
  emit(state, { kind: 'modal', modal: pending });
  return pending;
}

/**
 * Withdraw pending modals without answering them (the question no longer applies). `match` is
 * a handler key, or a function `(modal) => boolean`; with nothing, every pending modal goes.
 * Returns how many were withdrawn; the UI is told with `{ kind: 'modalClosed', id }`.
 */
export function dismiss(state, match) {
  const test = typeof match === 'function' ? match : match == null ? () => true : (m) => m.handler === match;
  const gone = state.events.pending.filter(test);
  if (!gone.length) return 0;
  state.events.pending = state.events.pending.filter((m) => !gone.includes(m));
  for (const modal of gone) emit(state, { kind: 'modalClosed', id: modal.id });
  return gone.length;
}

/** Show a modal that only informs (one "OK", nothing to decide). It is not kept in the state. */
export function show(state, modal) {
  const spec = prune({ type: 'result', title: '', body: '', ...modal, id: modal.id ?? id(state, 'm'), choices: modal.choices ?? [{ id: 'ok', label: 'OK' }] });
  emit(state, { kind: 'modal', modal: spec });
  return spec;
}

// ------------------------------------------------------------ happenings ---

/**
 * Tell the other systems something notable happened ("domain.verb", e.g. 'pitch.won'). The
 * engine hands the list to every system's `onHappenings` after the action or tick and clears it.
 */
export function happen(state, type, data = {}) {
  const item = { type, week: state.week, ...data };
  state.happenings.push(item);
  return item;
}

// ---------------------------------------------------------------- commons ---

/** Add to one of the company's lifetime counters (`company.stats`, shared by all systems). */
export function bump(state, key, n = 1) {
  const stats = state.company?.stats;
  if (!stats) return 0;
  stats[key] = (stats[key] ?? 0) + n;
  return stats[key];
}

/** Raise a lifetime high-water mark in `company.stats` (e.g. peakValuation). */
export function peak(state, key, value) {
  const stats = state.company?.stats;
  if (!stats) return 0;
  stats[key] = Math.max(stats[key] ?? 0, value);
  return stats[key];
}

/** Append to the debug log (capped by the engine). */
export function log(state, entry) {
  state.log.push({ w: state.week, ...entry });
  if (state.log.length > CAPS.log) state.log.splice(0, state.log.length - CAPS.log);
}

/** `{ ok: false, error }` — what an action returns when it refuses. */
export function fail(error) {
  return { ok: false, error };
}

/** `{ ok: true, ...extra }`. */
export function ok(extra = {}) {
  return { ok: true, ...extra };
}

/** Keep the newest `max` items of a list that grows at its end. */
export function capEnd(list, max) {
  if (list.length > max) list.splice(0, list.length - max);
  return list;
}

/** Keep the first `max` items of a list that grows at its start (newest first). */
export function capStart(list, max) {
  if (list.length > max) list.length = max;
  return list;
}

/** Is `value` a non-empty plain string no longer than `max`? */
export function isText(value, max = 200) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
