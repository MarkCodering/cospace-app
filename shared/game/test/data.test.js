// The data files against the constants and against each other: the fixed ids (frozen) are the
// ones in constants.js, and everything a data row points at exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../index.js';

const { data } = C;
const venue = (id) => data.venues.VENUES.find((v) => v.id === id);

test('the fixed ids in the data are the ones in constants.js', () => {
  assert.deepEqual(data.industries.INDUSTRIES.map((i) => i.id), C.INDUSTRIES);
  assert.deepEqual(data.rivals.RIVALS.map((r) => r.id), C.RIVALS);
  assert.deepEqual(data.channels.PRICING.map((p) => p.id), C.PRICING_MODELS);
  assert.deepEqual(data.channels.CHANNELS.map((c) => c.id), C.CHANNELS);
  assert.deepEqual(data.rivals.CONFLICTS.map((c) => c.type), C.CONFLICT_TYPES);
  assert.deepEqual(data.endings.ENDINGS.map((e) => e.id), C.ENDINGS);
  assert.deepEqual(data.districts.DISTRICTS.map((d) => d.id).sort(), [...C.DISTRICTS].sort());
  for (const type of C.VENUE_TYPES) assert.ok(data.venues.VENUES.some((v) => v.type === type), `no venue of type ${type}`);
  for (const v of data.venues.VENUES) {
    assert.ok(C.VENUE_TYPES.includes(v.type), `${v.id} has the unknown type ${v.type}`);
    assert.ok(C.DISTRICTS.includes(v.district), `${v.id} is in the unknown district ${v.district}`);
  }
  assert.equal(new Set(data.venues.VENUES.map((v) => v.id)).size, data.venues.VENUES.length, 'venue ids are unique');
  assert.equal(venue('home').type, 'home');
  assert.deepEqual(venue('home').at, C.HOME);
});

test('industries, features and prices fit together', () => {
  for (const ind of data.industries.INDUSTRIES) {
    assert.equal(ind.segments.length, 3, ind.id);
    assert.ok(Math.abs(ind.segments.reduce((sum, seg) => sum + seg.share, 0) - 1) < 1e-9, `${ind.id}: segment shares add up to 1`);
    const features = data.features.featuresFor(ind.id);
    const ids = new Set(features.map((f) => f.id));
    for (const seg of ind.segments) for (const f of Object.keys(seg.desires)) assert.ok(ids.has(f), `${ind.id}/${seg.id} wants the unknown feature ${f}`);
    for (const f of features) for (const needed of f.requires ?? []) assert.ok(ids.has(needed), `${ind.id}/${f.id} requires the unknown feature ${needed}`);
    for (const p of C.PRICING_MODELS) assert.ok(ind.arpu[p] >= 0, `${ind.id} has no price for ${p}`);
  }
});

test('investors, rivals, events and missions point at things that exist', () => {
  for (const inv of data.investors.INVESTORS) {
    assert.ok(venue(inv.venue), `${inv.id} meets at the unknown venue ${inv.venue}`);
    assert.ok(inv.cheque[0] <= inv.cheque[1], `${inv.id}: cheque range`);
    for (const r of inv.rounds) assert.ok(C.ROUNDS.includes(r), `${inv.id} leads the unknown round ${r}`);
  }
  for (const r of data.rivals.RIVALS) {
    assert.equal(venue(r.venue)?.rival, r.id, `${r.id} has its own tower`);
    for (const type of Object.keys(r.moves)) assert.ok(C.CONFLICT_TYPES.includes(type), `${r.id} uses the unknown move ${type}`);
  }
  for (const e of data.events.EVENTS) {
    assert.ok(e.choices.length >= 2 && e.choices.length <= 3, `${e.id} has two or three choices`);
    if (e.located?.venue) assert.ok(venue(e.located.venue), `${e.id} waits at an unknown venue`);
    if (e.located?.venueType) assert.ok(C.VENUE_TYPES.includes(e.located.venueType), `${e.id} waits at an unknown kind of venue`);
  }
  const missions = new Set(data.missions.MISSIONS.map((m) => m.id));
  for (const m of data.missions.MISSIONS) {
    for (const before of m.after ?? []) assert.ok(missions.has(before), `${m.id} comes after the unknown mission ${before}`);
    for (const o of m.objectives) if (o.venue) assert.ok(venue(o.venue), `${m.id}/${o.id} points at the unknown venue ${o.venue}`);
    assert.ok(C.ACTS.some((a) => a.act === m.act), `${m.id}: act`);
  }
  for (const stage of C.STAGES) assert.equal(venue(stage.hq)?.id, data.venues.hqVenue(stage.stage).id, `stage ${stage.stage} has a headquarters`);
});

test('nothing in the data names a real company, product or publication', () => {
  // The invented brands (data/brands.js) are the only names the game uses for media and services.
  const banned = /\b(twitter|facebook|google|microsoft|openai|anthropic|tesla|uber|techcrunch|tiktok|instagram|linkedin|netflix|nvidia|y combinator|sequoia|softbank)\b/i;
  const walk = (value, path) => {
    if (typeof value === 'string') assert.ok(!banned.test(value), `${path}: "${value.slice(0, 80)}"`);
    else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
  };
  for (const [name, module] of Object.entries(data)) walk({ ...module }, `data.${name}`);
});
