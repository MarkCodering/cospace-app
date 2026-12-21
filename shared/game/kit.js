// The small toolbox every system imports: the outbox, modals, the happenings
// bus, ids, numbers, the "why did this change" notes and the seeded random
// helpers. A system never imports engine.js; it imports this.
//
// This file imports only constants.js, rng.js and public.js (F.10).

import { CAPS, METRICS, SOUNDS } from './constants.js';
import { cleanText } from './public.js';

export { rand, int, range, pick, chance, gauss, shuffle, weighted, sample, stream, hash } from './rng.js';
export { cleanText };

/**
 * Switches of the engine.
 * - `strict: false` (the browser): a system that throws during a tick is caught, reported once and
 *   the week goes on; an action that throws is undone and returns `{ ok: false, error, fault }`.
 *   `strict: true` (tests): faults are thrown (after the state was restored), and unregistered
 *   happening types or unknown effect keys throw instead of being ignored.
 * - `debug`: the dev flag. `debug/*` actions are refused when this is false, or when the caller
 *   passes `env.dev === false`. The client decides who may send them (`?dev`); a server that runs
 *   the sim for strangers sets `config.debug = false`.
 */
export const config = { strict: false, debug: true };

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

/** Round to `digits` decimals (default: whole numbers). Never returns -0, NaN or Infinity. */
export function round(n, digits = 0) {
  n = Number(n);
  if (!Number.isFinite(n)) return 0;
  const k = 10 ** digits;
  return Math.round(n * k) / k || 0;
}

/** Move `value` toward `target` by at most `step`. */
export function approach(value, target, step) {
  if (value < target) return Math.min(target, value + step);
  return Math.max(target, value - step);
}

/**
 * A finite number, or `fallback`. Only real numbers and numeric strings count: `null`, `true`,
 * `''`, arrays and objects give the fallback (so `num(action.amount)` is safe on any input).
 */
export function num(value, fallback = 0) {
  if (typeof value === 'string' && value.trim() !== '') value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) ? value || 0 : fallback;
}

/** `table[key]` only when `key` is a string and the table's own entry (never `constructor`, `__proto__`…). */
export function own(table, key) {
  return typeof key === 'string' && table != null && Object.hasOwn(table, key) ? table[key] : undefined;
}

// ------------------------------------------------------------------- ids ---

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

/** A unique id like "ev12" from the counter kept in the state (`state.seq`). */
export function uid(state, prefix = 'id') {
  state.seq = (state.seq ?? 0) + 1;
  return `${prefix}${state.seq}`;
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

/** A sound cue: one of the ids in constants SOUNDS (anything else throws in strict mode and is dropped otherwise). */
export function sound(state, soundId) {
  if (!SOUNDS.includes(soundId)) {
    if (config.strict) throw new Error(`"${soundId}" is not a sound id (see SOUNDS in constants.js)`);
    return null;
  }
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

// ---------------------------------------------------------------- modals ---

/** Which blocking modal wins when two want the same week (G.8): the higher number. */
export const MODAL_PRIORITY = { insolvency: 4, story: 3, ending: 3, offer: 2, event: 1 };

/**
 * Ask the player something. The modal is kept in `state.events.pending` until it is answered with
 * `{ type: 'event/choose', id, choice }`; the engine then calls
 * `choiceHandlers[modal.handler](state, modal, choiceId)` of whichever system exports that key.
 *
 * - `blocking: true` (the default) holds the clock until answered. The engine lets one blocking
 *   modal through per week (highest `priority`, see MODAL_PRIORITY by `type`); the others wait in
 *   the inbox with `blocking: false`.
 * - `blocking: false` is an inbox card: give it `expiresWeek` and `fallback` (the choice taken
 *   when it expires; default: the last choice).
 * - `sticky: true` survives the cap on pending modals and never expires on its own.
 *
 * @param {import('./types.js').ModalSpec} modal `handler` and at least one choice are needed for
 *   an answer to mean anything; `id` is filled in when missing. Facts the handler will need go in
 *   `modal.data` (plain JSON).
 * @returns {import('./types.js').ModalSpec} the stored modal (with its id)
 */
export function raise(state, modal) {
  const type = modal.type ?? 'event';
  const pending = prune({
    title: '',
    body: '',
    ...modal,
    type,
    id: modal.id ?? uid(state, 'm'),
    week: state.week,
    pending: true,
    blocking: modal.blocking ?? true,
    priority: modal.priority ?? MODAL_PRIORITY[type] ?? 1,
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
  for (const modal of gone) emit(state, { kind: 'modalClosed', id: modal.id, reason: 'withdrawn' });
  return gone.length;
}

/**
 * Show a modal that only informs. It is NOT kept in the state (`pending: false`): the interface
 * closes it by itself. A choice may carry `action` (a whole action object) that the interface
 * dispatches when the player picks it; without one, picking just closes the modal.
 */
export function show(state, modal) {
  const spec = prune({
    type: 'result',
    title: '',
    body: '',
    ...modal,
    id: modal.id ?? uid(state, 'm'),
    week: state.week,
    pending: false,
    blocking: modal.blocking ?? false,
    choices: modal.choices?.length ? modal.choices : [{ id: 'ok', label: 'OK' }],
  });
  emit(state, { kind: 'modal', modal: spec });
  return spec;
}

// ------------------------------------------------------------ happenings ---

let knownHappenings = null;

/** Called by the registry with every type the systems declare (`export const happenings = [...]`). */
export function registerHappenings(types) {
  knownHappenings = types ? new Set(types) : null;
}

/**
 * Tell the other systems something notable happened ("domain.verb", e.g. 'pitch.won'). The type
 * must be listed in the `happenings` export of the system that raises it. The engine hands the
 * list to every system's `onHappenings(state, list)` after the action or tick, then clears it.
 * Listeners read `item.type`, `item.week` and `item.data`.
 * @returns {import('./types.js').Happening}
 */
export function happen(state, type, data = {}) {
  if (knownHappenings && !knownHappenings.has(type)) {
    if (config.strict) throw new Error(`The happening "${type}" is not registered: add it to the "happenings" export of the system that raises it.`);
  }
  const item = { type, week: state.week, data: prune({ ...data }) };
  state.happenings.push(item);
  return item;
}

// --------------------------------------------------------------- explain ---

/**
 * Record one reason a headline number moved this week ("Churn: −12 customers — price too high").
 * `metric` is one of constants METRICS; `delta` is the signed change in the metric's own unit.
 * The notes of the last tick are read back with `selectors.explain(state, metric)`; notes made
 * during an action are added to the same week. Does nothing without a company.
 */
export function note(state, metric, label, delta, hint) {
  const stats = state.company?.stats;
  if (!stats) return;
  if (!METRICS.includes(metric)) {
    if (config.strict) throw new Error(`"${metric}" is not a metric that can be explained (see METRICS in constants.js)`);
    return;
  }
  delta = round(delta, 4);
  if (!delta) return;
  stats.lastTick ??= {};
  const list = (stats.lastTick[metric] ??= []);
  const same = list.find((n) => n.label === label);
  if (same) same.delta = round(same.delta + delta, 4);
  else if (list.length < 12) list.push(prune({ label: String(label), delta, hint }));
}

// ----------------------------------------------------------------- clock ---

/**
 * Let `weeks` pass as part of the current action (a rest ends the week, a trip takes time). The
 * engine runs the owed whole weeks right after the action or tick; fractions are kept
 * (`state.location.debt`) and add up over several trips.
 */
export function passWeeks(state, weeks) {
  state.location.debt = round(Math.max(0, num(state.location.debt) + Math.max(0, num(weeks))), 4);
  return state.location.debt;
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
  stats[key] = Math.max(stats[key] ?? 0, num(value));
  return stats[key];
}

/** Append to the debug log (capped). */
export function log(state, entry) {
  state.log.push({ w: state.week, ...entry });
  if (state.log.length > CAPS.log) state.log.splice(0, state.log.length - CAPS.log);
}

/** `{ ok: false, error }` — what an action returns when it refuses. The engine then undoes whatever it changed. */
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
