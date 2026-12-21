// The contract every builder works against: the registry, the import rules, purity, the shapes
// the interface reads, and the debug entry points. Invariants only; behaviour of one system is
// tested in that system's own file (sim-<builder>-*.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sim from '../index.js';
import { play } from '../bot.js';
import { atStage, newCompany, must, refused, run, deepFreeze, assertJsonClean } from './helpers.js';

const { selectors, registry, config, data } = sim;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== 'test' && name !== 'balance') walk(path);
    } else if (name.endsWith('.js')) files.push(path);
  }
})(ROOT);
const importsOf = (path) => [...readFileSync(path, 'utf8').matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);

test('the registry holds the sixteen systems in tick order, each with the module shape', () => {
  assert.deepEqual(sim.SYSTEMS.map((s) => s.id), sim.SYSTEM_IDS);
  assert.deepEqual(sim.SYSTEM_IDS, ['economy', 'founder', 'product', 'market', 'team', 'finance', 'ops', 'corp', 'funding', 'rivals', 'scrutiny', 'lab', 'events', 'story', 'news', 'venues']);
  assert.deepEqual(Object.keys(sim.systems), sim.SYSTEM_IDS);
  for (const system of sim.SYSTEMS) {
    assert.equal(typeof system.TUNING, 'object', `${system.id} has no TUNING`);
    assert.equal(typeof system.migrate, 'function', `${system.id} has no migrate`);
    for (const fn of ['init', 'onCompanyCreated', 'checkCreate', 'carry', 'tick', 'onHappenings', 'setup', 'alerts']) {
      if (fn in system) assert.equal(typeof system[fn], 'function', `${system.id}.${fn}`);
    }
    for (const tableName of ['actions', 'choiceHandlers', 'duelHandlers', 'effects', 'conditions', 'selectors']) {
      for (const [key, value] of Object.entries(system[tableName] ?? {})) assert.equal(typeof value, 'function', `${system.id}.${tableName}.${key}`);
    }
    for (const key of Object.keys(system.bot ?? {})) assert.ok([...sim.POLICIES, 'spare', 'answers'].includes(key), `${system.id}.bot.${key} is not a policy`);
  }
  // Keys are namespaced so that two builders cannot collide by accident.
  for (const type of sim.actionTypes()) assert.match(type, /^[a-z]+\/[a-zA-Z]+$/, type);
  for (const name of ['choiceHandlers', 'duelHandlers']) for (const key of registry.table(name).keys()) assert.match(key, /^[a-z]+\/[a-zA-Z]+$/, key);
  for (const [type] of sim.happeningTypes()) assert.match(type, /^[a-z]+\.[a-zA-Z]+$/, type);
  assert.deepEqual([...registry.table('apps').keys()].sort(), [...sim.APPS].sort(), 'every phone app has exactly one unlock rule');
});

test('a key exported by two modules throws, whatever the table', () => {
  const fake = { id: 'fake', TUNING: {}, migrate() {} };
  const withFake = (extra, check) => {
    sim.SYSTEMS.push({ ...fake, ...extra });
    registry.resetTables();
    try {
      check();
    } finally {
      sim.SYSTEMS.pop();
      registry.resetTables();
    }
  };
  withFake({ actions: { 'team/hire': () => ({ ok: true }) } }, () => assert.throws(() => sim.actionTypes(), /team\/hire/));
  withFake({ choiceHandlers: { 'events/choice': () => {} } }, () => assert.throws(() => registry.table('choiceHandlers'), /events\/choice/));
  withFake({ duelHandlers: { 'funding/pitch': () => {} } }, () => assert.throws(() => registry.table('duelHandlers'), /funding\/pitch/));
  withFake({ effects: { cash: () => {} } }, () => assert.throws(() => sim.effects.effectTable(), /cash/));
  withFake({ conditions: { stage: () => true } }, () => assert.throws(() => sim.effects.conditionTable(), /stage/));
  withFake({ selectors: { netWorth: () => 0 } }, () => assert.throws(() => registry.table('selectors', { netWorth: () => 1 }, 'selectors.js'), /netWorth/));
  withFake({ venueActivities: [{ id: 'founder/sleep', group: 'life' }] }, () => assert.throws(() => sim.activities(), /founder\/sleep/));
  withFake({ happenings: ['team.hired'] }, () => assert.throws(() => sim.happeningTypes(), /team\.hired/));
  withFake({ events: [{ id: data.events.EVENTS[0].id }] }, () => assert.throws(() => sim.systems.events.deck(), new RegExp(data.events.EVENTS[0].id)));
  // A new key simply joins: no frozen file is edited to add an action, a selector, an effect, a happening.
  withFake({ actions: { 'fake/act': () => ({ ok: true }) }, happenings: ['fake.happened'], effects: { fakeEffect: () => {} } }, () => {
    assert.ok(sim.actionTypes().includes('fake/act'));
    assert.ok(sim.happeningTypes().has('fake.happened'));
    assert.ok(sim.effects.effectTable().has('fakeEffect'));
  });
  assert.ok(!sim.actionTypes().includes('fake/act'));
});

test('every file of the simulation loads on its own in a fresh process', () => {
  const list = files.map((f) => JSON.stringify(f));
  const script = `const files = [${list.join(',')}]; const one = process.argv[1]; import(one).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });`;
  for (const file of files) {
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', script.replace('process.argv[1]', JSON.stringify(file))], { encoding: 'utf8' });
    assert.equal(out.status, 0, `${relative(ROOT, file)} does not load alone: ${out.stderr.slice(0, 300)}`);
  }
});

test('the import rules hold (F.10)', () => {
  const rel = (path) => relative(ROOT, path);
  for (const file of files) {
    const name = rel(file);
    const imports = importsOf(file);
    for (const spec of imports) assert.ok(spec.startsWith('.'), `${name} imports "${spec}": the simulation has no dependencies`);
    if (['constants.js', 'rng.js', 'format.js', 'types.js'].includes(name)) {
      for (const spec of imports) assert.ok(['./constants.js', './rng.js'].includes(spec), `${name} must not import ${spec}`);
    }
    if (name === 'kit.js') for (const spec of imports) assert.ok(['./constants.js', './rng.js', './public.js'].includes(spec), `kit.js must not import ${spec}`);
    if (name === 'public.js') assert.deepEqual(imports, ['./constants.js']);
    if (name.startsWith('data/')) {
      for (const spec of imports) assert.ok(spec === '../constants.js' || /^\.\/[a-zA-Z]+\.js$/.test(spec), `${name} imports ${spec}: data files import only constants and other data`);
    }
    if (name.startsWith('systems/')) assert.ok(!imports.includes('../index.js') && !imports.includes('../bot.js'), `${name} imports the barrel or the bot`);
    const text = readFileSync(file, 'utf8');
    assert.ok(!/Math\.random|Date\.now|new Date\(/.test(text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), `${name} uses the clock or Math.random`);
  }
});

/** States the interface can meet: nothing founded, a company at every stage (fresh and lived in), an ended career. */
function sampleStates() {
  const out = [['create', sim.createGame({ seed: 4 })], ['founded', newCompany(4)]];
  for (let stage = 1; stage <= sim.MAX_STAGE; stage++) {
    const s = atStage(stage, 40 + stage);
    out.push([`stage ${stage}`, sim.deserialize(sim.serialize(s))]);
    play(s, { weeks: 12, policy: 'competent' });
    out.push([`stage ${stage} + 12 weeks`, s]);
  }
  const ended = atStage(3, 9);
  must(ended, { type: 'debug/ending', id: 'bankrupt' });
  out.push(['ended', ended]);
  return out;
}

test('selectors and activity descriptions are pure: they work on a deep-frozen state, in every mode', () => {
  const args = { canAfford: [1000], unlocked: ['hires'], explain: ['customers'], travelWeeks: ['home', 'bank'], cabFare: ['home', 'bank'], trip: ['bank'], rides: ['bank'], activitiesAt: ['home', {}], calendar: [10], ideaCards: ['saas'], ideaPreview: ['saas'] };
  for (const [label, state] of sampleStates()) {
    const text = JSON.stringify(state);
    const frozen = deepFreeze(JSON.parse(text));
    for (const [name, fn] of Object.entries(selectors)) {
      const input = name === 'calendar' ? args.calendar : [frozen, ...(args[name] ?? [])];
      assert.doesNotThrow(() => fn(...input), `selectors.${name} on a frozen state (${label})`);
    }
    for (const venue of data.venues.VENUES) {
      for (const env of [{}, { night: true }, { guests: 3 }, { call: true }]) {
        const list = selectors.activitiesAt(frozen, venue.id, env);
        for (const a of list) {
          assert.equal(typeof a.id, 'string');
          assert.equal(typeof a.label, 'string', `${a.id} has no label`);
          assert.equal(typeof a.enabled, 'boolean', `${a.id}.enabled`);
          assert.ok(a.enabled || (typeof a.reason === 'string' && a.reason.length > 3), `${a.id} is disabled without a reason (${label})`);
          assert.ok(sim.ACTIVITY_GROUPS.includes(a.group), `${a.id} has the unknown group ${a.group}`);
          assert.ok(Number.isFinite(a.cost.energy) && Number.isFinite(a.cost.cash), `${a.id}.cost`);
          if (venue.id === 'home') assert.ok(sim.HOME_SPOTS.includes(a.spot), `${a.id} is offered at home without a spot`);
        }
      }
    }
    assert.equal(selectors.publicSnapshot(frozen) === null, !frozen.company, label);
    assert.equal(JSON.stringify(state), text);
  }
  // Without a state a selector sees an empty game.
  for (const [name, fn] of Object.entries(selectors)) {
    if (name === 'calendar') continue;
    assert.doesNotThrow(() => fn(null, ...(args[name] ?? [])), `selectors.${name}(null)`);
  }
  assert.equal(selectors.netWorth(null), selectors.netWorth(sim.createGame({ seed: 1 })));
});

test('every activity has a static id, group and (at home) a spot; ids are namespaced by their system', () => {
  assert.ok(sim.activities().size >= 30);
  for (const [id, { value: a, owner }] of sim.activities()) {
    assert.match(id, /^[a-z]+\/[a-zA-Z]+$/, id);
    assert.ok(sim.ACTIVITY_GROUPS.includes(a.group), `${id}: group "${a.group}"`);
    if (a.spot != null) assert.ok(sim.HOME_SPOTS.includes(a.spot), `${id}: spot "${a.spot}"`);
    for (const fn of ['where', 'describe', 'run']) assert.equal(typeof a[fn], 'function', `${id}.${fn} (${owner})`);
  }
});

test('the state stays plain JSON and a save round-trips exactly, at every stage', () => {
  for (const [label, state] of sampleStates()) {
    assertJsonClean(state, label);
    const text = sim.serialize(state);
    const back = sim.deserialize(text);
    assert.equal(sim.serialize(back), text, `${label}: serialize(deserialize(save)) differs`);
    const saved = JSON.parse(text);
    assert.deepEqual([saved.outbox, saved.happenings, saved.peers], [[], [], []], 'transient lists are saved empty');
    // The loaded game goes on exactly like the one that never stopped.
    if (state.mode === 'play') {
      const a = sim.deserialize(text);
      const b = sim.deserialize(text);
      play(a, { weeks: 3 });
      play(a, { weeks: 3 });
      play(b, { weeks: 3 });
      const c = sim.deserialize(sim.serialize(b));
      play(c, { weeks: 3 });
      assert.equal(sim.serialize(c), sim.serialize(a), `${label}: save, load and continue differs from an uninterrupted run`);
    }
  }
  for (const junk of ['', 'hello', '{}', '[]', 'null', '{"v":1}', JSON.stringify({ v: 999, seed: 1 })]) assert.throws(() => sim.deserialize(junk), Error);
});

test('what the interface is sent is one of the known kinds', () => {
  const seen = { kinds: new Set(), sounds: new Set(), modals: new Set(), sources: new Set() };
  for (const [policy, seed] of [['competent', 21], ['reckless', 22]]) {
    const s = sim.createGame({ seed });
    const drain = sim.drainOutbox;
    for (let i = 0; i < 480 && s.mode !== 'ended'; i += 4) {
      // The bot drains the outbox itself, so look at what it leaves: play week by week through act/tick.
      play(s, { weeks: 4, policy });
      for (const item of drain(s)) seen.kinds.add(item.kind);
      for (const item of s.news) seen.sources.add(item.source);
      for (const modal of s.events.pending) seen.modals.add(modal.type);
    }
  }
  const s = atStage(4, 23);
  for (let i = 0; i < 60; i++) {
    sim.tick(s);
    for (const item of sim.drainOutbox(s)) {
      seen.kinds.add(item.kind);
      if (item.kind === 'sound') seen.sounds.add(item.id);
      if (item.kind === 'modal') seen.modals.add(item.modal.type);
    }
    for (const modal of [...s.events.pending]) if (modal.blocking) sim.act(s, { type: 'event/choose', id: modal.id, choice: modal.choices.find((c) => !c.disabled)?.id });
  }
  for (const kind of seen.kinds) assert.ok(sim.OUTBOX_KINDS.includes(kind), `outbox kind "${kind}"`);
  for (const id of seen.sounds) assert.ok(sim.SOUNDS.includes(id), `sound "${id}"`);
  for (const type of seen.modals) assert.ok(sim.MODAL_TYPES.includes(type), `modal type "${type}"`);
  for (const source of seen.sources) assert.ok(sim.NEWS_SOURCES.includes(source), `news source "${source}"`);
  assert.ok(seen.kinds.has('modal') && seen.kinds.has('toast') && seen.kinds.has('sound'));
});

test('debug/start gives a healthy company at the start of each stage, in play mode', () => {
  for (let stage = 1; stage <= sim.MAX_STAGE; stage++) {
    for (const industry of stage === 3 ? sim.INDUSTRIES : ['saas']) {
      const s = sim.createGame({ seed: 60 + stage });
      must(s, { type: 'debug/start', stage, industry });
      const label = `stage ${stage} ${industry}`;
      assert.equal(s.mode, 'play', label);
      assert.equal(s.company.stage, stage, label);
      assert.equal(s.company.industry, industry);
      assert.equal(s.company.hq, sim.STAGES[stage - 1].hq, label);
      assert.equal(s.duel, null);
      assert.equal(s.events.pending.filter((m) => m.blocking).length, 0, `${label}: no decision is waiting`);
      assert.equal(s.happenings.length, 0);
      assert.ok(s.company.cash > 0, label);
      assert.ok(selectors.runwayWeeks(s) >= 26, `${label}: runway ${selectors.runwayWeeks(s)}`);
      assert.ok(selectors.teamSize(s) <= selectors.hqCapacity(s) || selectors.hqCapacity(s) === 0 || stage >= 5, `${label}: the team fits`);
      assert.equal(s.story.nova.built, stage >= 2, `${label}: Nova`);
      assert.equal(Boolean(s.company.lab?.built), stage >= 7, `${label}: the lab`);
      assert.equal(selectors.stageProgress(s).ready, false, `${label}: the next gate is still ahead`);
      assertJsonClean(s, label);
      // Healthy means it survives a quarter left alone and half a year with someone at the desk.
      const alone = sim.deserialize(sim.serialize(s));
      run(alone, 12);
      assert.equal(alone.mode, 'play', `${label}: over after 12 idle weeks (${alone.ending?.id})`);
      const out = play(s, { weeks: 26, policy: 'competent' });
      assert.ok(!out.ended || s.ending.win, `${label}: a competent founder lost it within 26 weeks (${out.ending})`);
      assert.ok(s.company.stage >= stage);
    }
  }
  // debug/stage is the same jump for a company in play.
  const s = newCompany(70);
  must(s, { type: 'debug/stage', stage: 5 });
  assert.equal(s.company.stage, 5);
  refused(s, { type: 'debug/start', stage: 2 });
  refused(s, { type: 'debug/stage', stage: 0 });
});

test('debug actions are refused when the caller says it is not a dev session, or when they are switched off', () => {
  const s = sim.createGame({ seed: 71 });
  refused(s, { type: 'debug/start', stage: 3 }, { dev: false });
  try {
    config.debug = false;
    refused(s, { type: 'debug/start', stage: 3 });
    refused(s, { type: 'debug/start', stage: 3 }, { dev: true });
  } finally {
    config.debug = true;
  }
  must(s, { type: 'debug/start', stage: 3 }, { dev: true });
  for (const type of sim.actionTypes().filter((t) => t.startsWith('debug/'))) refused(s, { type, stage: 2, amount: 5, id: 'bankrupt', path: 'week', value: 3, kind: 'pitch' }, { dev: false });
});
