// types.js is the written contract: this test keeps it in step with what the code really stores.
// It reads the typedefs as text, plays a number of careers and compares the keys (and, roughly,
// the kinds of value) of every state slice with its typedef. A field added to the state without
// a line in types.js fails here, and so does a typedef line the code never fills in.
//
// types.js is frozen. A system that adds a field to a slice it owns, or an action, documents it
// in its own file instead, and this test reads that too:
//   /** @typedef {{ streak: number, lastWin?: number }} MarketStateExtra */     (fields added to MarketState)
//   /** `market/boost { channel }`: … */  above the entry in the system's `actions` table
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createGame, act, actionTypes, systems, selectors, registry, OUTBOX_KINDS } from '../index.js';
import { play } from '../bot.js';
import { atStage, must } from './helpers.js';

const source = readFileSync(new URL('../types.js', import.meta.url), 'utf8');

/** The text between the brace at `at` and its partner. */
function balanced(text, at) {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(at + 1, i);
  }
  return '';
}

/** The top-level keys of an object type written as text: key → optional? */
function topKeys(body) {
  const keys = {};
  let depth = 0;
  let current = '';
  const parts = [];
  for (const ch of body) {
    if ('{[(<'.includes(ch)) depth++;
    if ('}])>'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  for (const part of parts) {
    const m = part.trim().match(/^([\w$]+)(\??):/);
    if (m) keys[m[1]] = Boolean(m[2]);
  }
  return keys;
}

/** typedef name → { key: optional? }; an inline object property becomes `Name.prop`. Also the type text per key. */
function readTypedefs(text) {
  const defs = {};
  const types = {};
  for (const raw of text.match(/\/\*\*[\s\S]*?\*\//g) ?? []) {
    const block = raw.replace(/\n \*(?!\/)\s*/g, '\n').replace(/\n(?!@)/g, ' ');
    const named = block.match(/@typedef \{object\} (\w+)/i);
    if (named) {
      const keys = {};
      for (const line of block.split('\n')) {
        if (!line.startsWith('@property')) continue;
        const type = balanced(line, line.indexOf('{'));
        const m = line.slice(line.indexOf('{') + type.length + 2).trim().match(/^(\[?)([\w$]+)/);
        if (!m) continue;
        keys[m[2]] = Boolean(m[1]);
        (types[named[1]] ??= {})[m[2]] = type.trim();
        if (type.trim().startsWith('{') && !type.trim().startsWith('{ [')) defs[`${named[1]}.${m[2]}`] = topKeys(balanced(type.trim(), 0));
      }
      defs[named[1]] = keys;
      continue;
    }
    const at = block.indexOf('@typedef {{');
    if (at < 0) continue;
    const body = balanced(block, at + 9);
    const name = block.slice(at + 9 + body.length + 2).match(/^\s+(\w+)/);
    if (name) defs[name[1]] = topKeys(body.trim().replace(/^\{/, '').replace(/\}$/, ''));
  }
  return { defs, types };
}

const { defs, types } = readTypedefs(source);

/** The other source files of the simulation (not the tests): name → text. */
const root = new URL('../', import.meta.url);
const files = Object.fromEntries(
  [...readdirSync(root).filter((f) => f.endsWith('.js') && f !== 'types.js'), ...readdirSync(new URL('systems/', root)).map((f) => `systems/${f}`)]
    .map((f) => [f, readFileSync(new URL(f, root), 'utf8')]),
);
// `<Name>Extra` typedefs in a system's own file add fields to `<Name>`.
for (const [file, text] of Object.entries(files)) {
  const extra = readTypedefs(text);
  for (const [name, keys] of Object.entries(extra.defs)) {
    if (!name.endsWith('Extra')) continue;
    const base = name.slice(0, -'Extra'.length);
    assert.ok(defs[base], `${file}: ${name} extends a typedef that types.js does not have`);
    for (const key of Object.keys(keys)) assert.ok(!(key in defs[base]), `${file}: ${name}.${key} is already in types.js`);
    Object.assign(defs[base], keys);
    Object.assign((types[base] ??= {}), extra.types[name] ?? {});
  }
}

/** Where each typedef lives in the state. */
const WHERE = [
  ['GameState', (s) => [s]],
  ['FounderState', (s) => [s.founder]],
  ['Asset', (s) => s.founder?.assets ?? []],
  ['AngelBet', (s) => s.founder?.angel ?? []],
  ['CompanyState', (s) => [s.company]],
  ['CompanyStats', (s) => [s.company?.stats]],
  ['ProductState', (s) => [s.company?.product]],
  ['BuildItem', (s) => s.company?.product?.queue ?? []],
  ['ProductLine', (s) => s.company?.products ?? []],
  ['MarketState', (s) => [s.company?.market]],
  ['Deal', (s) => s.company?.market?.deals ?? []],
  ['TeamState', (s) => [s.company?.team]],
  ['Person', (s) => [...(s.company?.team?.key ?? []), ...(s.company?.team?.candidates ?? [])]],
  ['FinanceState', (s) => [s.company?.fin]],
  ['OpsState', (s) => [s.company?.ops]],
  ['Facility', (s) => s.company?.ops?.facilities ?? []],
  ['CorpState', (s) => [s.company?.corp]],
  ['BoardState', (s) => [s.company?.board]],
  ['PublicState', (s) => [s.company?.public]],
  ['QuarterState', (s) => [s.company?.quarter]],
  ['QuarterGoal', (s) => s.company?.quarter?.goals ?? []],
  ['ScrutinyState', (s) => [s.company?.scrutiny]],
  ['LabState', (s) => [s.company?.lab]],
  ['EconomyState', (s) => [s.economy]],
  ['RivalState', (s) => s.rivals ?? []],
  ['ConflictState', (s) => s.conflicts ?? []],
  ['InvestorRelation', (s) => Object.values(s.investors ?? {})],
  ['Offer', (s) => s.offers ?? []],
  ['EventsState', (s) => [s.events]],
  ['LocatedMarker', (s) => s.events?.located ?? []],
  ['StoryState', (s) => [s.story]],
  ['MissionProgress', (s) => Object.values(s.story?.missions ?? {})],
  ['RichRow', (s) => s.richList ?? []],
  ['NewsItem', (s) => s.news ?? []],
  ['LocationState', (s) => [s.location]],
  ['EndingState', (s) => [s.ending]],
  ['DuelState', (s) => [s.duel]],
];
for (const name of Object.keys(defs)) {
  if (!name.includes('.')) continue;
  const [parent, prop] = name.split('.');
  const get = WHERE.find(([n]) => n === parent)?.[1];
  if (!get) continue;
  WHERE.push([name, (s) => get(s).flatMap((v) => {
    const x = v?.[prop];
    return Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : [];
  })]);
}

test('types.js lists exactly the fields the state holds', () => {
  const seen = Object.fromEntries(WHERE.map(([name]) => [name, { keys: new Map(), count: 0 }]));
  const wrong = new Set();
  const sample = (state) => {
    for (const [name, get] of WHERE) {
      for (const value of get(state)) {
        if (!value || typeof value !== 'object') continue;
        seen[name].count++;
        for (const key of Object.keys(value)) {
          seen[name].keys.set(key, (seen[name].keys.get(key) ?? 0) + 1);
          const type = types[name]?.[key];
          if (!type) continue;
          const x = value[key];
          let fits = true;
          if (x === null) fits = /\bnull\b/.test(type);
          else if (/^(number|string|boolean)( \| null)?$/.test(type)) fits = typeof x === type.split(' ')[0];
          else if (type.endsWith('[]')) fits = Array.isArray(x);
          else if (Array.isArray(x)) fits = type.includes('[]');
          if (!fits) wrong.add(`${name}.${key} is declared ${type} but holds ${x === null ? 'null' : Array.isArray(x) ? 'a list' : typeof x}`);
        }
      }
    }
  };

  // Every stage and several industries, a few bot weeks each.
  for (const [stage, seed, industry] of [[1, 1, 'saas'], [2, 5, 'consumer'], [3, 6, 'hardware'], [4, 2, 'bio'], [5, 9, 'fintech'], [6, 4, 'ai'], [7, 3, 'climate']]) {
    sample(createGame({ seed }));
    const state = atStage(stage, seed, industry);
    sample(state);
    for (let i = 0; i < 4; i++) {
      play(state, { weeks: 6 });
      sample(state);
    }
  }
  // Two whole careers.
  for (const policy of ['competent', 'reckless']) {
    const state = createGame({ seed: 8 });
    for (let i = 0; i < 40 && state.mode !== 'ended'; i++) {
      play(state, { weeks: 12, policy });
      sample(state);
    }
    sample(state);
  }
  // The rarer things, made on purpose.
  {
    const state = atStage(5, 12);
    systems.product.addLine(state, {});
    systems.market.addDeal(state, { name: 'Big Co', mrr: 5000 });
    const investor = Object.keys(state.investors).find((id) => systems.funding.roundFor(state, id));
    assert.ok(investor, 'somebody can lead the next round');
    systems.funding.addOffer(state, { kind: 'termSheet', investor, investorName: 'Someone', grade: 'pass', ...systems.funding.termsFor(state, investor, 'pass') });
    systems.funding.offerAcquisition(state, state.rivals[0].id);
    systems.funding.lockOut(state, state.rivals[0].id, 6);
    must(state, { type: 'debug/cash', amount: 5e7, personal: true });
    must(state, { type: 'life/buy', id: selectors.lifestyleCatalog(state).collections[0].id });
    must(state, { type: 'life/buy', id: selectors.lifestyleCatalog(state).cars.find((car) => car.price > 0).id });
    sample(state);
    for (const modal of [...state.events.pending]) act(state, { type: 'event/choose', id: modal.id, choice: modal.choices.at(-1).id });
    must(state, { type: 'debug/duel', kind: 'pitch' });
    sample(state);
    must(state, { type: 'duel/move', move: state.duel.hand[0].id });
    sample(state);
  }

  const problems = [...wrong];
  for (const [name] of WHERE) {
    const def = defs[name];
    const got = seen[name];
    assert.ok(def, `types.js has no typedef called ${name}`);
    for (const key of got.keys.keys()) if (!(key in def)) problems.push(`${name}.${key} is in the state but not in types.js`);
    for (const key of Object.keys(def)) {
      if (def[key] || !got.count) continue;
      if (!got.keys.has(key)) problems.push(`${name}.${key} is required in types.js but the code never sets it`);
      else if (got.keys.get(key) < got.count) problems.push(`${name}.${key} is required in types.js but is sometimes missing`);
    }
  }
  assert.deepEqual(problems, []);
  // The test has to have looked at something for each of these.
  for (const name of ['Asset', 'Offer', 'Deal', 'ProductLine', 'DuelState', 'Facility', 'ConflictState', 'MissionProgress', 'Person', 'RichRow', 'NewsItem', 'EndingState']) {
    assert.ok(seen[name].count > 0, `no ${name} was sampled`);
  }
});

test('types.js lists exactly the actions and outbox kinds that exist', () => {
  const union = source.slice(source.indexOf('} Action\n') - 12000, source.indexOf('} Action\n'));
  const start = union.lastIndexOf('@typedef');
  const written = new Set([...union.slice(start).matchAll(/type: '([\w/]+)'/g)].map((m) => m[1]));
  const real = new Set(actionTypes());
  // An action a builder added is not in the (frozen) typedef: it is documented where it is exported instead.
  const table = registry.table('actions');
  const undocumented = [...real].filter((type) => {
    if (written.has(type)) return false;
    const owner = table.get(type)?.owner;
    const text = files[`systems/${owner}.js`] ?? files[`${owner}.js`] ?? '';
    return !new RegExp(`/\\*\\*[^/]*\`${type}[ \`]`).test(text);
  });
  assert.deepEqual(undocumented, [], 'actions that are neither in the Action typedef nor documented above their entry in `actions`');
  assert.deepEqual([...written].filter((t) => !real.has(t)), [], 'the Action typedef lists actions nobody handles');

  const outbox = source.slice(source.indexOf('} OutboxItem\n') - 6000, source.indexOf('} OutboxItem\n'));
  const kinds = new Set([...outbox.slice(outbox.lastIndexOf('@typedef')).matchAll(/kind: '(\w+)'/g)].map((m) => m[1]));
  assert.deepEqual([...kinds].sort(), [...OUTBOX_KINDS].sort());
});
