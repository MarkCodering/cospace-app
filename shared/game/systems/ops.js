// Operations: the facilities a company opens around the bay (a satellite
// office, a factory, a warehouse…) and the capacity they give. Businesses
// that make physical things cannot serve more customers than `ops.capacity`.
// Owns `company.ops`.
//
// This is the foundation's simple version of G.12 (the ops-and-corp builder
// deepens it): what is final is the slice shape, the two actions, the
// activity id and the reader names.

import { CAPS, FACILITY_KINDS, FACILITY_MODES, UNLOCKS } from '../constants.js';
import { venue, VENUES } from '../data/venues.js';
import { district } from '../data/districts.js';
import { industry } from '../data/industries.js';
import { round, happen, toast, world, fail, ok, uid, own, num } from '../kit.js';
import { money, compact } from '../format.js';
import * as economy from './economy.js';
import * as finance from './finance.js';

export const id = 'ops';

export const TUNING = {
  /** Customers a company can serve from the garage. */
  baseCapacity: 2000,
  /** Industries with `capex` at or above this are held back by capacity. */
  capexFrom: 0.5,
  /** Buying costs this many weeks of rent, once; the facility then counts as an asset at that price. */
  buyWeeks: 104,
  /** What closing a bought facility pays back, as a share of its price. */
  resale: 0.7,
  minStage: 2,
  /**
   * Facility kinds: the venue types where each can be opened, the customers of capacity it adds,
   * and its rent per week before the district and the economy.
   */
  kinds: {
    office: { name: 'Satellite office', venues: ['cowork', 'hq'], capacity: 0, rent: 2500, blurb: 'Desks in another district: its people become easier to hire.' },
    factory: { name: 'Factory line', venues: ['factory'], capacity: 40_000, rent: 9000, blurb: 'An assembly line by the month.' },
    warehouse: { name: 'Warehouse', venues: ['port'], capacity: 25_000, rent: 5000, blurb: 'Shelves, forklifts and somebody who knows where things are.' },
    depot: { name: 'Fleet depot', venues: ['port', 'factory'], capacity: 20_000, rent: 6000, blurb: 'Vans, chargers and a dispatcher.' },
    biolab: { name: 'Bio lab bench', venues: ['lab'], capacity: 15_000, rent: 8000, blurb: 'A bench, a hood and a place in the centrifuge queue.' },
    power: { name: 'Power yard', venues: ['factory', 'port'], capacity: 30_000, rent: 12_000, blurb: 'Batteries and a grid connection.' },
    datacenter: { name: 'Data centre cage', venues: ['datacenter'], capacity: 60_000, rent: 15_000, blurb: 'Racks behind a badge reader.' },
    popup: { name: 'Pop-up store', venues: ['shop', 'landmark', 'leisure'], capacity: 0, rent: 1800, blurb: 'A counter, a banner and foot traffic.' },
  },
};

// -------------------------------------------------------------- lifecycle ---

const fresh = () => ({ capacity: TUNING.baseCapacity, facilities: [] });

/** @param {import('../types.js').GameState} state */
export function onCompanyCreated(state) {
  state.company.ops = fresh();
}

export function migrate(state) {
  const c = state.company;
  if (!c) return;
  c.ops ??= fresh();
  c.ops.facilities ??= [];
  c.ops.capacity = computeCapacity(state);
}

/** Rent is charged by finance (it asks `rentPerWeek`); here the week only refreshes the stored capacity. */
export function tick(state) {
  state.company.ops.capacity = computeCapacity(state);
}

/** `setup(state, stage)`: a company that got this far in a capex industry has the facilities to serve its customers. */
export function setup(state, stage) {
  if (stage < 3 || !needsCapacity(state)) return;
  const want = stage - 2;
  const kind = FACILITY_KINDS.find((k) => TUNING.kinds[k].capacity > 0 && placesFor(k).length);
  while (state.company.ops.facilities.length < want && kind) addFacility(state, kind, placesFor(kind)[0].id, 'rent');
}

export const happenings = ['ops.opened', 'ops.closed'];

/** The Operations app: from stage 3, or from stage 2 for businesses that make physical things (G.4). */
export const apps = { ops: (state) => state.company.stage >= 3 || (state.company.stage >= UNLOCKS.ops && needsCapacity(state)) };

// ---------------------------------------------------------------- readers ---

/** Does this company's industry need physical capacity? */
export function needsCapacity(state) {
  return industry(state.company.industry).capex >= TUNING.capexFrom;
}

function computeCapacity(state) {
  let total = TUNING.baseCapacity;
  for (const f of state.company.ops.facilities) total += TUNING.kinds[f.kind]?.capacity ?? 0;
  return total;
}

/** Customers the operations can serve: a very large number for businesses that need no facilities. */
export function capacity(state) {
  return needsCapacity(state) ? computeCapacity(state) : 1e12;
}

/** The venues where a facility of this kind can be opened. */
export function placesFor(kind) {
  const def = own(TUNING.kinds, kind);
  return def ? VENUES.filter((v) => def.venues.includes(v.type)) : [];
}

/** What a facility of this kind would cost at this venue: `{ rentPerWeek, price }`. */
export function quote(state, kind, venueId) {
  const def = own(TUNING.kinds, kind);
  const d = district(venue(venueId)?.district ?? 'garage');
  const rentPerWeek = def ? Math.round(def.rent * d.rent * economy.rentMultiplier(state, d.id)) : 0;
  return { rentPerWeek, price: rentPerWeek * TUNING.buyWeeks };
}

/** Rent of every rented facility, per week (finance adds it to the `rent` line). */
export function rentPerWeek(state) {
  let total = 0;
  for (const f of state.company?.ops?.facilities ?? []) if (f.mode === 'rent') total += quote(state, f.kind, f.venue).rentPerWeek;
  return total;
}

/** What the bought facilities are worth (finance counts it in the company's value). */
export function assetValue(state) {
  return (state.company?.ops?.facilities ?? []).reduce((sum, f) => sum + (f.mode === 'buy' ? f.value : 0), 0);
}

/** Districts where the company has a satellite office (team hiring reads this). */
export function officeDistricts(state) {
  return [...new Set((state.company?.ops?.facilities ?? []).filter((f) => f.kind === 'office').map((f) => venue(f.venue)?.district))];
}

/**
 * The operations screen: `{ needed, capacity, used, facilities: [{ id, kind, name, venue, venueName,
 * mode, rentPerWeek, value, capacity }], kinds: [{ id, name, blurb, capacity, venues: [venueId…] }] }`.
 */
export function opsView(state) {
  const c = state.company;
  return {
    needed: needsCapacity(state),
    capacity: computeCapacity(state),
    used: c.market?.customers ?? 0,
    facilities: c.ops.facilities.map((f) => ({ ...f, name: TUNING.kinds[f.kind].name, venueName: venue(f.venue)?.name ?? '', rentPerWeek: f.mode === 'rent' ? quote(state, f.kind, f.venue).rentPerWeek : 0, capacity: TUNING.kinds[f.kind].capacity })),
    kinds: FACILITY_KINDS.map((kind) => ({ id: kind, name: TUNING.kinds[kind].name, blurb: TUNING.kinds[kind].blurb, capacity: TUNING.kinds[kind].capacity, venues: placesFor(kind).map((v) => v.id) })),
  };
}

export const selectors = {
  /** See ops.opsView. */
  ops: (state) => (state.company ? opsView(state) : { needed: false, capacity: 0, used: 0, facilities: [], kinds: [] }),
  /** Customers the operations can serve (1e12 = no limit). */
  opsCapacity: (state) => (state.company ? capacity(state) : 0),
};

export function alerts(state) {
  if (!needsCapacity(state)) return [];
  const c = state.company;
  if (c.market.customers >= capacity(state) * 0.9) return [{ id: 'capacity', tone: 'warn', text: 'Operations are at capacity: open a facility', app: 'ops' }];
  return [];
}

// --------------------------------------------------------------- mutators ---

/** Add a facility without charging for it (events, setup). Returns the facility, or null when the list is full. */
export function addFacility(state, kind, venueId, mode = 'rent') {
  const ops = state.company.ops;
  if (!own(TUNING.kinds, kind) || !venue(venueId) || ops.facilities.length >= CAPS.facilities) return null;
  const q = quote(state, kind, venueId);
  const facility = { id: uid(state, 'fac'), kind, venue: venueId, mode, openedWeek: state.week, value: mode === 'buy' ? q.price : 0 };
  ops.facilities.push(facility);
  ops.capacity = computeCapacity(state);
  world(state, 'facility', { venue: venueId, kind });
  happen(state, 'ops.opened', { facility: facility.id, kind, venue: venueId, mode });
  return facility;
}

// ---------------------------------------------------------------- actions ---

/** Why a facility cannot be opened, or null. */
function refusal(state, kind, venueId, mode) {
  const def = own(TUNING.kinds, kind);
  const v = venue(venueId);
  if (!def) return 'That is not a kind of facility.';
  if (!v) return 'There is no such place.';
  if (!FACILITY_MODES.includes(mode)) return 'Rent it or buy it.';
  if (!def.venues.includes(v.type)) return `A ${def.name.toLowerCase()} cannot be opened at ${v.name}.`;
  if (state.company.stage < TUNING.minStage) return 'Get out of the garage first.';
  if (state.company.ops.facilities.length >= CAPS.facilities) return 'Your operations team cannot run more sites than this.';
  const q = quote(state, kind, venueId);
  if (mode === 'buy' && !finance.canAfford(state, q.price)) return `Buying it costs ${money(q.price)}.`;
  return null;
}

/** `ops/open { kind, venue, mode }`: open a facility at a venue of the matching type (the founder need not be there: the venue activity is the in-person way). */
function open(state, action) {
  const mode = action.mode ?? 'rent';
  const no = refusal(state, action.kind, action.venue, mode);
  if (no) return fail(no);
  const q = quote(state, action.kind, action.venue);
  if (mode === 'buy') finance.spend(state, q.price, 'capex', { force: true });
  const facility = addFacility(state, action.kind, action.venue, mode);
  toast(state, `${TUNING.kinds[action.kind].name} open at ${venue(action.venue).name}.`, 'good');
  return ok({ facility: facility.id, rentPerWeek: mode === 'rent' ? q.rentPerWeek : 0, price: mode === 'buy' ? q.price : 0 });
}

/** `ops/close { id }`: close a facility (a bought one is sold for part of its price). */
function close(state, action) {
  const ops = state.company.ops;
  const at = ops.facilities.findIndex((f) => f.id === action.id);
  if (at < 0) return fail('You have no such facility.');
  const [facility] = ops.facilities.splice(at, 1);
  const back = round(num(facility.value) * TUNING.resale);
  if (back > 0) finance.earn(state, back, 'income');
  ops.capacity = computeCapacity(state);
  world(state, 'facility', { venue: facility.venue, kind: facility.kind, closed: true });
  happen(state, 'ops.closed', { facility: facility.id, kind: facility.kind, venue: facility.venue });
  return ok({ back });
}

export const actions = {
  /** `ops/open { kind, venue, mode? }`: open a facility (FACILITY_KINDS) at a venue; `mode` 'rent' (default) or 'buy'. Result: `{ facility, rentPerWeek, price }`. */
  'ops/open': open,
  /** `ops/close { id }`: close a facility (a bought one is sold for part of its price). */
  'ops/close': close,
};

// ------------------------------------------------------- venue activities ---

export const venueActivities = [
  {
    id: 'ops/open',
    group: 'company',
    where: (state, v) => FACILITY_KINDS.some((kind) => TUNING.kinds[kind].venues.includes(v.type)) && !v.hq,
    describe: (state, v) => {
      const kinds = FACILITY_KINDS.filter((kind) => TUNING.kinds[kind].venues.includes(v.type));
      const options = kinds.flatMap((kind) =>
        FACILITY_MODES.map((mode) => {
          const q = quote(state, kind, v.id);
          const no = refusal(state, kind, v.id, mode);
          return { id: `${kind}:${mode}`, label: `${mode === 'buy' ? 'Buy' : 'Rent'} a ${TUNING.kinds[kind].name.toLowerCase()}`, hint: mode === 'buy' ? `${money(q.price)} once` : `${money(q.rentPerWeek)} a week`, enabled: !no, reason: no ?? undefined };
        }),
      );
      const any = options.some((o) => o.enabled);
      const needed = needsCapacity(state);
      return {
        label: 'Open a facility here',
        hint: needed ? `You can serve ${compact(computeCapacity(state))} customers today.` : 'Your business does not depend on physical capacity, but a site here still helps.',
        cost: { energy: 0, cash: 0 },
        enabled: any,
        reason: any ? undefined : options[0]?.reason ?? 'Nothing to open here.',
        needsOption: true,
        options,
      };
    },
    run: (state, v, payload) => {
      const [kind, mode] = String(payload.option ?? '').split(':');
      return open(state, { kind, venue: v.id, mode: mode || 'rent' });
    },
  },
];

// -------------------------------------------------------------------- bot ---

export const bot = {
  /** A competent player opens a factory line before capacity binds. */
  competent(state, api) {
    const c = state.company;
    if (!needsCapacity(state) || c.stage < TUNING.minStage || c.market.customers < capacity(state) * 0.8) return;
    const kind = FACILITY_KINDS.find((k) => TUNING.kinds[k].capacity > 0 && placesFor(k).length);
    const place = kind && placesFor(kind)[0];
    if (place && finance.canAfford(state, quote(state, kind, place.id).rentPerWeek * 12)) api.act({ type: 'ops/open', kind, venue: place.id, mode: 'rent' });
  },
};
