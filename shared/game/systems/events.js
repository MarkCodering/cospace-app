// Random events: a weighted deck with conditions and cooldowns. An event is a
// card with two or three choices. Most arrive in the inbox with an expiry and
// a default (G.8); a few hold the clock (`blocking: true` in the data); some
// wait at a venue until the founder goes there. Any system can add events to
// the deck with `export const events = [EventDef, …]`.

import { CAPS } from '../constants.js';
import { EVENTS } from '../data/events.js';
import { venue, venuesOfType } from '../data/venues.js';
import { happen, toast, raise, world, fail, ok, uid as newId, int, weighted, pick, capEnd } from '../kit.js';
import { applyEffects, check } from '../effects.js';
import { listOf } from '../registry.js';

export const id = 'events';

export const TUNING = {
  /** Weeks between two events (shortest and longest). */
  gap: [3, 7],
  firstWeek: 4,
  /** Weeks an unanswered event waits before its default choice is taken for the player. */
  answerWeeks: 4,
  /** At most this many events wait on the map at once (G.8). */
  maxLocated: 1,
  /** No new event while this many decisions are already waiting. */
  maxWaiting: 3,
};

// -------------------------------------------------------------- lifecycle ---

/** @param {import('../types.js').GameState} state */
export function init(state) {
  state.events = { pending: [], located: [], seen: {}, cooldowns: {}, nextWeek: TUNING.firstWeek, lastBlocking: -99 };
}

export function migrate(state) {
  const e = state.events;
  e.located ??= [];
  e.seen ??= {};
  e.cooldowns ??= {};
  e.lastBlocking ??= -99;
  e.nextWeek ??= state.week + TUNING.gap[0];
}

/** @param {import('../types.js').GameState} state */
export function tick(state) {
  const e = state.events;
  const gone = e.located.filter((l) => state.week >= l.expiresWeek);
  if (gone.length) {
    e.located = e.located.filter((l) => state.week < l.expiresWeek);
    world(state, 'markers');
  }
  if (state.week < e.nextWeek) return;
  e.nextWeek = state.week + int(state, TUNING.gap[0], TUNING.gap[1]);
  if (e.pending.length >= TUNING.maxWaiting) return;
  const list = eligible(state);
  const def = list.length ? weighted(state, list) : null;
  if (!def) return;
  if (def.located) addLocated(state, { eventId: def.id });
  else trigger(state, def.id);
}

// ---------------------------------------------------------------- readers ---

let deckCache = null;

/** The whole deck: data/events.js plus every system's `events` export. Two events with one id throw. */
export function deck() {
  const extra = listOf('events');
  if (deckCache?.extra === extra) return deckCache.list;
  const byId = new Map();
  for (const def of [...EVENTS, ...extra.map((x) => x.value)]) {
    if (byId.has(def.id)) throw new Error(`Two events share the id "${def.id}"`);
    byId.set(def.id, def);
  }
  deckCache = { extra, list: [...byId.values()], byId };
  return deckCache.list;
}

/** An event of the deck by id (undefined when unknown). */
export function eventDef(eventId) {
  deck();
  return deckCache.byId.get(eventId);
}

/** Events that could happen right now. */
export function eligible(state) {
  const e = state.events;
  const located = e.located.length >= TUNING.maxLocated;
  return deck().filter((def) => {
    if (def.located && located) return false;
    if (def.once && e.seen[def.id]) return false;
    if ((e.cooldowns[def.id] ?? 0) > state.week) return false;
    if (e.pending.some((m) => m.data?.eventId === def.id) || e.located.some((l) => l.eventId === def.id)) return false;
    return check(state, def.when);
  });
}

// --------------------------------------------------------------- mutators ---

/**
 * Open an event's card now (whatever its conditions say). An inbox card unless the event says
 * `blocking: true` or the caller does (`options.blocking`, e.g. the founder walked into it).
 * @returns {object|null} the pending modal, or null for an unknown event
 */
export function trigger(state, eventId, options = {}) {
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
    blocking: Boolean(options.blocking ?? def.blocking),
    expiresWeek: state.week + (def.weeks ?? TUNING.answerWeeks),
    fallback: def.fallback ?? def.choices.at(-1).id,
    data: { eventId: def.id },
    choices: def.choices.map((choice) => {
      const open = check(state, choice.requires);
      return { id: choice.id, label: choice.label, hint: choice.hint, tone: choice.tone ?? 'neutral', disabled: !open, reason: open ? undefined : choice.reason ?? 'You cannot do that right now.' };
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
  'events/choice': (state, modal, choiceId) => {
    const def = eventDef(modal.data.eventId);
    const choice = def?.choices.find((c) => c.id === choiceId);
    if (!choice) return fail('That is not one of the options.');
    if (!check(state, choice.requires)) return fail(choice.reason ?? 'You cannot do that right now.');
    applyEffects(state, choice.effects);
    if (choice.result) toast(state, choice.result, choice.tone === 'bad' ? 'warn' : 'info');
    happen(state, 'event.chosen', { event: def.id, choice: choice.id });
    return ok({ event: def.id, choice: choice.id, result: choice.result ?? '' });
  },
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'events/located',
    group: 'story',
    where: (state, v) => state.events.located.some((l) => l.venueId === v.id),
    describe: (state, v) => {
      const marker = state.events.located.find((l) => l.venueId === v.id);
      return { label: marker.label, hint: `Here for ${marker.expiresWeek - state.week} more week${marker.expiresWeek - state.week === 1 ? '' : 's'}.`, cost: { energy: 0, cash: 0 }, enabled: true, tone: 'good', badge: 'Event' };
    },
    run: (state, v) => {
      const at = state.events.located.findIndex((l) => l.venueId === v.id);
      const [marker] = state.events.located.splice(at, 1);
      world(state, 'markers');
      // The founder walked into this one: it is answered on the spot.
      trigger(state, marker.eventId, { blocking: true });
      return ok({ event: marker.eventId });
    },
  },
];

// ------------------------------------------------------------- extensions ---

export const happenings = ['event.started', 'event.chosen'];

/** Things the HUD should flag. */
export function alerts(state) {
  return state.events.located.map((l) => ({ id: `located.${l.id}`, tone: 'info', text: `${l.label} at ${venue(l.venueId).name}, ${Math.max(0, l.expiresWeek - state.week)} weeks left.`, venue: l.venueId }));
}

export const selectors = {
  /** Events waiting on the map: `[{ id, kind, eventId, venueId, venueName, label, expiresWeek, weeksLeft }]`. */
  locatedEvents: (state) => state.events.located.map((l) => ({ ...l, venueName: venue(l.venueId)?.name ?? '', weeksLeft: Math.max(0, l.expiresWeek - state.week) })),
};

export const bot = {
  answers: {
    /** Deck events by tone: the careful take the good choice, the reckless the bad one, the passive the last. */
    'events/choice': (state, modal, policy) => {
      const open = modal.choices.filter((ch) => !ch.disabled);
      const byTone = (...tones) => open.find((ch) => tones.includes(ch.tone))?.id;
      if (policy === 'passive') return open.at(-1)?.id;
      if (policy === 'reckless') return byTone('bad', 'warn') ?? open[0]?.id;
      return byTone('good') ?? open.find((ch) => ch.tone !== 'bad' && ch.tone !== 'warn')?.id ?? open[0]?.id;
    },
  },
};
