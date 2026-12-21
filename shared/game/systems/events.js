// Random events: a weighted deck with conditions and cooldowns. An event is a
// modal with two or three choices; some wait at a venue until the founder
// drives there.

import { CAPS } from '../constants.js';
import { EVENTS, eventDef } from '../data/events.js';
import { venue, venuesOfType } from '../data/venues.js';
import { happen, toast, raise, world, fail, ok, uid as newId, int, weighted, pick, capEnd } from '../kit.js';
import { applyEffects, check } from '../effects.js';

export const id = 'events';

export const TUNING = {
  /** Weeks between two events (shortest and longest). */
  gap: [3, 7],
  firstWeek: 4,
  /** Weeks an unanswered event waits before its last choice is taken for the player. */
  answerWeeks: 4,
  /** No new event while this many decisions are already waiting. */
  maxWaiting: 3,
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.events = { pending: [], located: [], seen: {}, cooldowns: {}, nextWeek: TUNING.firstWeek };
}

export function migrate(state) {
  const e = state.events;
  e.located ??= [];
  e.seen ??= {};
  e.cooldowns ??= {};
  e.nextWeek ??= state.week + TUNING.gap[0];
}

/** @param {import('../types.js').GameState} state */
export function tick(state, t) {
  const e = state.events;
  const gone = e.located.filter((l) => state.week >= l.expiresWeek);
  if (gone.length) {
    e.located = e.located.filter((l) => state.week < l.expiresWeek);
    world(state, 'markers');
  }
  if (state.week < e.nextWeek) return;
  e.nextWeek = state.week + int(state, TUNING.gap[0], TUNING.gap[1]);
  if (e.pending.length >= TUNING.maxWaiting) return;
  const def = draw(state, t.env);
  if (!def) return;
  if (def.located) addLocated(state, { eventId: def.id });
  else trigger(state, def.id, t.env);
}

/** Events that could happen right now. */
export function eligible(state, env = {}) {
  const e = state.events;
  return EVENTS.filter((def) => {
    if (def.once && e.seen[def.id]) return false;
    if ((e.cooldowns[def.id] ?? 0) > state.week) return false;
    if (e.pending.some((m) => m.data?.eventId === def.id) || e.located.some((l) => l.eventId === def.id)) return false;
    return check(state, def.when, env);
  });
}

function draw(state, env) {
  const list = eligible(state, env);
  return list.length ? weighted(state, list) : null;
}

// --------------------------------------------------------------- mutators ---

/**
 * Open an event's modal now (whatever its conditions say).
 * @returns {object|null} the pending modal, or null for an unknown event
 */
export function trigger(state, eventId, env = {}) {
  const def = eventDef(eventId);
  if (!def) return null;
  const e = state.events;
  e.seen[def.id] = (e.seen[def.id] ?? 0) + 1;
  e.cooldowns[def.id] = state.week + def.cooldown;
  happen(state, 'event.started', { event: def.id });
  return raise(state, {
    type: 'event',
    title: def.title,
    body: def.body,
    art: def.art,
    handler: 'events/choice',
    expiresWeek: state.week + TUNING.answerWeeks,
    data: { eventId: def.id },
    choices: def.choices.map((choice) => {
      const open = check(state, choice.requires, env);
      return { id: choice.id, label: choice.label, hint: choice.hint, tone: choice.tone ?? 'neutral', disabled: !open, reason: open ? undefined : 'You cannot do that right now.' };
    }),
  });
}

/**
 * Put an event on the map: a marker at a venue until it expires or the founder gets there.
 * @param {{ eventId: string, venueId?: string, weeks?: number, label?: string }} spec
 */
export function addLocated(state, spec) {
  const def = eventDef(spec.eventId);
  if (!def) return null;
  const where = def.located ?? {};
  const venueId = spec.venueId ?? where.venue ?? (where.venueType ? pick(state, venuesOfType(where.venueType))?.id : null) ?? 'mission-cafe';
  if (!venue(venueId)) return null;
  const e = state.events;
  const marker = { id: newId(state, 'loc'), kind: 'event', eventId: def.id, venueId, label: spec.label ?? where.label ?? def.title, expiresWeek: state.week + (spec.weeks ?? where.weeks ?? 4) };
  e.located.push(marker);
  capEnd(e.located, CAPS.located);
  e.cooldowns[def.id] = state.week + def.cooldown;
  world(state, 'markers');
  toast(state, `Something is going on at ${venue(venueId).name}: ${marker.label}.`, 'info');
  return marker;
}

export const choiceHandlers = {
  /** A choice of a deck event. */
  'events/choice': (state, modal, choiceId, env) => {
    const def = eventDef(modal.data.eventId);
    const choice = def?.choices.find((c) => c.id === choiceId);
    if (!choice) return fail('That is not one of the options.');
    if (!check(state, choice.requires, env)) return fail('You cannot do that right now.');
    applyEffects(state, choice.effects, env);
    if (choice.result) toast(state, choice.result, choice.tone === 'bad' ? 'warn' : 'info');
    happen(state, 'event.chosen', { event: def.id, choice: choice.id });
    return ok({ event: def.id, choice: choice.id, result: choice.result ?? '' });
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'events/located',
    where: (state, v) => state.events.located.some((l) => l.venueId === v.id),
    describe: (state, v) => {
      const marker = state.events.located.find((l) => l.venueId === v.id);
      return { label: marker.label, hint: `Here for ${marker.expiresWeek - state.week} more week${marker.expiresWeek - state.week === 1 ? '' : 's'}.`, cost: { energy: 0, cash: 0 }, enabled: true, tone: 'good', badge: 'Event' };
    },
    run: (state, v, payload, env) => {
      const at = state.events.located.findIndex((l) => l.venueId === v.id);
      const [marker] = state.events.located.splice(at, 1);
      world(state, 'markers');
      trigger(state, marker.eventId, env);
      return ok({ event: marker.eventId });
    },
  },
];
