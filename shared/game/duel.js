// The duel: the turn-based conversation behind pitches, negotiations,
// recruiting, courtrooms, board votes and crowd demos. Whoever starts one
// names a `handler`; when the duel ends, the duel handler of that key (a
// system's `duelHandlers` export) is called with the result. Fully
// deterministic from state.rng.
//
// The contract of this file is the DuelSpec, the DuelState and the DuelResult
// (types.js); the rules inside are the simple version of G.7.

import { DUEL_KINDS, DUEL_LENGTHS, GRADES } from './constants.js';
import { config, clamp, round, emit, sound, happen, fail, ok, uid, rand, chance, shuffle, pick, bump, cleanText, own } from './kit.js';
import { table, system } from './registry.js';

export const id = 'duel';

export const TUNING = {
  /** Conviction (0..100) needed for each grade when the duel ends. */
  grades: { pass: 50, strong: 75, legendary: 100 },
  start: { quick: 22, standard: 14, boss: 8 },
  power: { safe: 14, bold: 21, shady: 27, evidence: 20, words: 18 },
  /** Chance that a bold move lands = base + perStat × stat − perTough × toughness. */
  bold: { base: 0.55, perStat: 0.035, perTough: 0.025, hit: 1.35, miss: -0.3 },
  shady: { hit: 0.75, miss: -0.7, scrutiny: 4 },
  /** A move that answers what the opponent just asked about counts for more. */
  askBonus: 1.5,
  /** The same founder stat twice in a row counts for less. */
  repeatPenalty: 0.6,
  handSize: 4,
  /** Composure = base + floor(grit / perGrit); a bold move costs 1, a shady one 2; at 0 only honest moves are offered. */
  composure: { base: 3, perGrit: 3, bold: 1, shady: 2 },
  /** What a delegated duel earns: pass, or strong from this executive skill. */
  delegate: { strongSkill: 7 },
};

/**
 * The move deck. `taste` is the opponent taste the move speaks to, `stat` the founder stat that
 * powers it, `risk` how it resolves: 'safe' (reliable), 'bold' (swings, costs composure), 'shady'
 * (strong, costs more composure and adds scrutiny).
 */
export const MOVES = [
  { id: 'traction', label: 'Show traction', hint: 'Growth charts. Reliable.', taste: 'growth', stat: 'hustle', risk: 'safe' },
  { id: 'numbers', label: 'Walk through the numbers', hint: 'Revenue and margins. Reliable.', taste: 'revenue', stat: 'hustle', risk: 'safe' },
  { id: 'customers', label: 'Quote a customer', hint: 'Somebody loves it. Reliable.', taste: 'pmf', stat: 'charisma', risk: 'safe' },
  { id: 'team', label: 'Talk about the team', hint: 'Who is building this. Reliable.', taste: 'team', stat: 'charisma', risk: 'safe' },
  { id: 'concede', label: 'Concede a point', hint: 'Small, honest, disarming.', taste: 'team', stat: 'grit', risk: 'safe', power: 0.7 },
  { id: 'vision', label: 'Tell the vision', hint: 'Big picture. It lands or it floats away.', taste: 'vision', stat: 'vision', risk: 'bold' },
  { id: 'demo', label: 'Live demo', hint: 'Show the product. Demos have moods.', taste: 'pmf', stat: 'tech', risk: 'bold' },
  { id: 'namedrop', label: 'Name-drop', hint: 'Somebody important likes you. Maybe.', taste: 'hype', stat: 'charisma', risk: 'bold' },
  { id: 'anchor', label: 'Hard anchor', hint: 'Name a big number first and hold it.', taste: 'revenue', stat: 'grit', risk: 'bold' },
  { id: 'bluff', label: 'Inflate the numbers', hint: 'Strong. Not true. Somebody may check.', taste: 'growth', stat: 'charisma', risk: 'shady' },
  { id: 'fomo', label: 'Invent a competing offer', hint: 'Strong. Not true. Somebody may check.', taste: 'hype', stat: 'hustle', risk: 'shady' },
];

/** The "in your own words" move: the player types one line (`duel/move { move: 'words', text }`). */
export const WORDS_MOVE = { id: 'words', label: 'Say it in your own words', hint: 'Type one line. It counts for more when it speaks to what they care about.', taste: 'vision', stat: 'charisma', risk: 'safe', input: true };

/** Words that speak to each taste (the own-words move is scored by these; no network, no dice). */
export const KEYWORDS = {
  growth: ['grow', 'growth', 'growing', 'faster', 'double', 'doubling', 'users', 'viral', 'curve', 'traction', 'week over week'],
  revenue: ['revenue', 'margin', 'profit', 'paying', 'price', 'cash', 'mrr', 'arr', 'contract', 'unit economics', 'dollars'],
  pmf: ['customers', 'love', 'need', 'problem', 'retention', 'use it', 'every day', 'pain', 'miss', 'product'],
  hype: ['everyone', 'press', 'buzz', 'trend', 'hot', 'talking', 'waitlist', 'moment', 'famous', 'headline'],
  team: ['team', 'we', 'together', 'hired', 'engineers', 'co-founder', 'cofounder', 'people', 'culture', 'trust'],
  vision: ['future', 'world', 'change', 'decade', 'ten years', 'imagine', 'mission', 'everyone will', 'inevitable', 'dream'],
};

/** The tastes an opponent can have. */
export const TASTES = ['growth', 'revenue', 'pmf', 'hype', 'team', 'vision'];

/** What the opponent says when they want to hear about a taste (the cue for the next round). */
const ASKS = {
  growth: ['"How fast is this growing?"', '"Show me the curve."'],
  revenue: ['"What do the numbers say?"', '"Who pays, and how much?"'],
  pmf: ['"Would anyone miss it if it vanished?"', '"Who actually uses this?"'],
  hype: ['"Who else is looking at this?"', '"Why is nobody talking about you?"'],
  team: ['"Why you? Why this team?"', '"Who is going to build it?"'],
  vision: ['"Where does this go in ten years?"', '"Paint me the big picture."'],
};

const MOODS = [
  { min: 12, id: 'delighted', line: 'They lean in.' },
  { min: 4, id: 'warming', line: 'A slow nod.' },
  { min: -3, id: 'neutral', line: 'A polite, unreadable face.' },
  { min: -999, id: 'cooling', line: 'They check the time.' },
];

/** The duel kinds of the foundation; a system adds one by exporting `duelKinds = { press: { label } }`. */
const CORE_KINDS = Object.fromEntries(DUEL_KINDS.map((kind) => [kind, { label: kind }]));

/** Every duel kind: `[{ id, label, moves? }]` (`moves`: ids of MOVES this kind deals from; default all). */
export function kinds() {
  return [...table('duelKinds', CORE_KINDS, 'duel')].map(([kind, entry]) => ({ id: kind, ...entry.value }));
}

function moveOf(d, moveId) {
  return MOVES.find((m) => m.id === moveId) ?? (moveId === WORDS_MOVE.id ? WORDS_MOVE : null) ?? d.evidence.find((m) => m.id === moveId) ?? null;
}

/**
 * Start a duel. Sets `state.duel` and tells the interface (`{ kind: 'duel', phase: 'start' }`).
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').DuelSpec} spec see the typedef: `{ kind, handler?, title, venue?,
 *   length?, opponent, stakes?, context?, evidence?, floor?, cap?, call?, delegate? }`
 * @returns {import('./types.js').ActionResult} `{ ok: true, duel: true }`
 */
export function startDuel(state, spec) {
  if (state.duel) return fail('You are already in a conversation.');
  const kind = table('duelKinds', CORE_KINDS, 'duel').get(spec.kind);
  if (!kind) return fail(`"${spec.kind}" is not a kind of duel.`);
  const handler = spec.handler ?? spec.kind;
  if (config.strict && !table('duelHandlers').has(handler)) throw new Error(`No system exports the duel handler "${handler}"`);
  const o = spec.opponent ?? {};
  const tastes = Object.fromEntries(TASTES.map((taste) => [taste, clamp(o.tastes?.[taste] ?? 1, 0, 2)]));
  const length = own(DUEL_LENGTHS, spec.length) ? spec.length : 'standard';
  const C = TUNING.composure;
  const composure = C.base + Math.floor((state.founder.stats?.grit ?? 3) / C.perGrit);
  state.duel = {
    id: uid(state, 'duel'),
    kind: spec.kind,
    handler,
    title: spec.title ?? 'A conversation',
    venue: spec.venue ?? state.location?.at ?? null,
    length,
    call: Boolean(spec.call),
    opponent: {
      id: o.id ?? 'someone',
      name: o.name ?? 'Someone',
      role: o.role ?? '',
      portrait: o.portrait ?? 1,
      tastes,
      /** Tastes the player has learned about (shown by the interface; the others stay hidden). */
      known: (o.known ?? []).filter((taste) => TASTES.includes(taste)),
      toughness: clamp(Math.round(o.toughness ?? 5), 1, 10),
    },
    stakes: spec.stakes ?? '',
    context: spec.context ?? {},
    evidence: (spec.evidence ?? []).slice(0, 6).map((e) => ({ id: `evidence:${e.id}`, label: e.label, hint: e.hint ?? '', taste: TASTES.includes(e.taste) ? e.taste : 'growth', stat: e.stat ?? 'hustle', risk: 'safe', power: clamp(e.power ?? 1, 0.2, 2), evidence: true })),
    floor: GRADES.includes(spec.floor) ? spec.floor : null,
    cap: GRADES.includes(spec.cap) ? spec.cap : null,
    delegate: spec.delegate ? { by: spec.delegate.by ?? 'An executive', skill: clamp(spec.delegate.skill ?? 5, 1, 10) } : null,
    round: 1,
    rounds: DUEL_LENGTHS[length],
    conviction: TUNING.start[length],
    composure,
    maxComposure: composure,
    mood: 'neutral',
    line: '',
    ask: null,
    hand: [],
    used: [],
    last: null,
    history: [],
    shady: 0,
    done: false,
    grade: null,
  };
  deal(state);
  emit(state, { kind: 'duel', phase: 'start' });
  return ok({ duel: true });
}

/** Deal the next hand and the opponent's cue for the round. */
function deal(state) {
  const d = state.duel;
  // They ask about what they care about most, most of the time.
  const tastes = Object.entries(d.opponent.tastes).sort((a, b) => b[1] - a[1]);
  d.ask = chance(state, 0.7) ? pick(state, tastes.slice(0, 3))[0] : pick(state, tastes)[0];
  d.line = pick(state, ASKS[d.ask]);
  const allowed = table('duelKinds', CORE_KINDS, 'duel').get(d.kind)?.value.moves;
  const deck = MOVES.filter((m) => !allowed || allowed.includes(m.id));
  const of = (risk) => shuffle(state, deck.filter((m) => m.risk === risk));
  const [safe, bold, shady] = [of('safe'), of('bold'), of('shady')];
  const wantShady = chance(state, 0.5);
  const C = TUNING.composure;
  const evidence = d.evidence.filter((m) => !d.used.includes(m.id));
  const picks = [];
  // At least one move made from the company's real numbers, while there are any left.
  if (evidence.length) picks.push(evidence.find((m) => m.taste === d.ask) ?? evidence[0]);
  picks.push(...safe.slice(0, picks.length ? 1 : 2));
  if (d.composure >= C.bold && bold.length) picks.push(bold[0]);
  if (wantShady && d.composure >= C.shady && shady.length) picks.push(shady[0]);
  else if (d.composure >= C.bold && bold.length > 1) picks.push(bold[1]);
  for (const m of safe) if (picks.length < TUNING.handSize && !picks.includes(m)) picks.push(m);
  // Once per duel, in the longer ones, the founder may answer in their own words.
  if (d.length !== 'quick' && !d.used.includes(WORDS_MOVE.id) && d.round === 2) picks[picks.length - 1] = WORDS_MOVE;
  d.hand = picks.slice(0, TUNING.handSize).map((m) => ({
    id: m.id,
    label: m.label,
    hint: m.hint,
    stat: m.stat,
    risk: m.risk,
    taste: m.taste,
    cost: m.risk === 'bold' ? C.bold : m.risk === 'shady' ? C.shady : 0,
    odds: round(odds(state, m), 2),
    gain: round(expectedGain(state, m.id), 1),
    evidence: m.evidence ? true : undefined,
    input: m.input ? true : undefined,
  }));
  for (const item of d.hand) for (const key of Object.keys(item)) if (item[key] === undefined) delete item[key];
}

/** The chance that a move lands (1 for the reliable ones). */
function odds(state, move) {
  if (move.risk === 'safe') return 1;
  if (move.risk === 'shady') return TUNING.shady.hit;
  const B = TUNING.bold;
  return clamp(B.base + (state.founder.stats[move.stat] ?? 3) * B.perStat - state.duel.opponent.toughness * B.perTough, 0.15, 0.92);
}

/** How much conviction a move is expected to add (no dice): shown on the move and used by the bot. */
export function expectedGain(state, moveId) {
  const d = state.duel;
  const move = d ? moveOf(d, moveId) : null;
  if (!move) return 0;
  const base = basePower(state, move);
  const p = odds(state, move);
  if (move.risk === 'bold') return base * (p * TUNING.bold.hit + (1 - p) * TUNING.bold.miss);
  if (move.risk === 'shady') return base * (p + (1 - p) * TUNING.shady.miss);
  return base;
}

function basePower(state, move) {
  const d = state.duel;
  const stat = state.founder.stats[move.stat] ?? 3;
  const taste = d.opponent.tastes[move.taste] ?? 1;
  const strength = clamp(d.context?.strengths?.[move.taste] ?? 1, 0.3, 1.6);
  let power = (move.evidence ? TUNING.power.evidence : move.input ? TUNING.power.words : TUNING.power[move.risk]) * (move.power ?? 1);
  power *= 0.5 + 0.5 * taste; // what they care about
  power *= 0.6 + stat * 0.08; // how good the founder is at it
  power *= strength; // how true it is
  power *= 1.2 - d.opponent.toughness * 0.05;
  if (move.taste === d.ask) power *= TUNING.askBonus;
  if (d.last && d.last.stat === move.stat) power *= TUNING.repeatPenalty;
  return power;
}

/** The taste a typed line speaks to most, and how well (0..1). */
export function readWords(text) {
  const line = ` ${String(text ?? '').toLowerCase().slice(0, 240)} `;
  let best = { taste: 'vision', hits: 0 };
  for (const taste of TASTES) {
    const hits = KEYWORDS[taste].filter((word) => line.includes(word)).length;
    if (hits > best.hits) best = { taste, hits };
  }
  return { taste: best.taste, fit: clamp(best.hits / 3, 0, 1) };
}

/**
 * Play one of the offered moves (`duel/move { move, text? }`; `text` only for the own-words move).
 * When it was the last round the duel is finished: the handler runs and `state.duel` is cleared.
 * @returns {import('./types.js').ActionResult} `{ ok, ended, delta, text, grade?, result? }`
 */
export function playMove(state, action) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  const offered = d.hand.find((m) => m.id === action.move);
  if (!offered) return fail('That move is not on the table this round.');
  let move = moveOf(d, offered.id);
  let said = null;
  if (move.input) {
    said = cleanText(action.text, 160);
    if (!said) return fail('Say something first.');
    const read = readWords(said);
    move = { ...move, taste: read.taste, power: 0.6 + 0.9 * read.fit };
  }
  const base = basePower(state, move);
  const C = TUNING.composure;
  let delta;
  let text;
  let hit = true;
  if (move.risk === 'safe') {
    delta = base * (0.85 + rand(state) * 0.3);
    text = said ? 'They think about what you said.' : 'It lands as intended.';
  } else if (move.risk === 'bold') {
    hit = chance(state, odds(state, move));
    delta = base * (hit ? TUNING.bold.hit : TUNING.bold.miss);
    d.composure = Math.max(0, d.composure - C.bold);
    text = hit ? 'That worked. You can see it.' : 'It does not land. A small silence follows.';
  } else {
    hit = chance(state, TUNING.shady.hit);
    delta = base * (hit ? 1 : TUNING.shady.miss);
    d.composure = Math.max(0, d.composure - C.shady);
    d.shady += 1;
    text = hit ? 'They buy it. For now.' : 'They ask a follow-up you cannot answer.';
  }
  delta = round(delta, 1);
  d.conviction = round(clamp(d.conviction + delta, 0, 100), 1);
  const mood = MOODS.find((m) => delta >= m.min);
  d.mood = mood.id;
  text = `${text} ${mood.line}`;
  if (move.evidence || move.input) d.used.push(offered.id);
  d.history.push({ round: d.round, move: offered.id, delta, mood: mood.id });
  d.last = { move: offered.id, stat: move.stat, delta, text, hit };
  sound(state, hit && delta > 0 ? 'duel-hit' : 'duel-miss');
  emit(state, { kind: 'duel', phase: 'update', move: offered.id, delta, text, hit });

  if (d.conviction >= TUNING.grades.legendary || d.round >= d.rounds) {
    const result = finishDuel(state);
    return ok({ ended: true, delta, text, grade: result.grade, result });
  }
  d.round += 1;
  deal(state);
  return ok({ ended: false, delta, text });
}

/** Walk out (`duel/abandon`): the duel ends as a fail (a `floor` does not save it). */
export function abandon(state) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  d.conviction = 0;
  d.abandoned = true;
  const result = finishDuel(state);
  return ok({ ended: true, grade: result.grade, result });
}

/** `duel/delegate`: let the executive named in the spec's `delegate` take it (pass, or strong when they are good). */
export function delegate(state) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  if (!d.delegate) return fail('This one you have to do yourself.');
  d.delegated = true;
  d.conviction = d.delegate.skill >= TUNING.delegate.strongSkill ? TUNING.grades.strong : TUNING.grades.pass;
  const result = finishDuel(state);
  return ok({ ended: true, grade: result.grade, result });
}

/**
 * End the duel now with a given grade, without playing it (auto-resolved conversations).
 * @param {import('./types.js').Grade} grade
 */
export function resolve(state, grade) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  d.conviction = grade === 'fail' ? Math.min(d.conviction, TUNING.grades.pass - 1) : TUNING.grades[grade] ?? d.conviction;
  const result = finishDuel(state);
  return ok({ ended: true, grade: result.grade, result });
}

/** Drop the duel without a result (the game ended under it). The interface is told. */
export function cancel(state) {
  const d = state.duel;
  if (!d) return false;
  state.duel = null;
  emit(state, { kind: 'duel', phase: 'end', result: { cancelled: true, grade: 'fail', kind: d.kind, handler: d.handler, title: d.title, opponent: d.opponent.name, opponentId: d.opponent.id, portrait: d.opponent.portrait, conviction: d.conviction, rounds: d.history.length, shady: d.shady, text: '' } });
  return true;
}

/** The duel reached its end: grade it, tell the system that started it, clear it, tell the interface. */
function finishDuel(state) {
  const d = state.duel;
  d.done = true;
  d.hand = [];
  const result = resultOf(d);
  d.grade = result.grade;
  state.duel = null;
  bump(state, 'duels');
  // Shady moves are counted once, here, for every kind of duel.
  if (d.shady > 0) system('scrutiny')?.addScrutiny?.(state, d.shady * TUNING.shady.scrutiny, 'duel');
  const handler = table('duelHandlers').get(d.handler);
  const outcome = (handler ? handler.value(state, d, result) : null) ?? {};
  happen(state, result.grade === 'fail' ? 'duel.lost' : 'duel.won', { kind: d.kind, handler: d.handler, grade: result.grade, opponent: d.opponent.id, venue: d.venue });
  const won = result.grade !== 'fail';
  sound(state, won ? 'duel-win' : 'duel-lose');
  const shown = {
    ...result,
    kind: d.kind,
    handler: d.handler,
    title: d.title,
    opponent: d.opponent.name,
    opponentId: d.opponent.id,
    portrait: d.opponent.portrait,
    delta: d.last?.delta ?? 0,
    line: d.last?.text ?? '',
    text: typeof outcome.text === 'string' ? outcome.text : '',
  };
  emit(state, { kind: 'duel', phase: 'end', result: shown });
  return shown;
}

/** The grade a conviction level earns. */
export function gradeOf(conviction) {
  const G = TUNING.grades;
  if (conviction >= G.legendary) return GRADES[3];
  if (conviction >= G.strong) return GRADES[2];
  if (conviction >= G.pass) return GRADES[1];
  return GRADES[0];
}

/**
 * The result handed to the duel handler: the grade after the spec's `floor` and `cap`.
 * @returns {import('./types.js').DuelResult} `{ grade, conviction, rounds, shady, abandoned, delegated, call }`
 */
export function resultOf(d) {
  let at = GRADES.indexOf(gradeOf(d.conviction));
  if (d.cap) at = Math.min(at, GRADES.indexOf(d.cap));
  if (d.floor && !d.abandoned) at = Math.max(at, GRADES.indexOf(d.floor));
  return { grade: GRADES[at], conviction: d.conviction, rounds: d.history.length, shady: d.shady, abandoned: Boolean(d.abandoned), delegated: Boolean(d.delegated), call: Boolean(d.call) };
}

/**
 * The move a scripted player would pick from the current hand.
 * @param {import('./types.js').Policy} [policy]
 * @returns {{ move: string, text?: string } | null} the fields of a `duel/move` action
 */
export function suggestMove(state, policy = 'competent') {
  const d = state.duel;
  if (!d || !d.hand.length) return null;
  const answer = (m) => (m.input ? { move: m.id, text: `Our customers love it and the team keeps growing revenue: this is the future.` } : { move: m.id });
  if (policy === 'passive') return answer(d.hand[0]);
  const reckless = policy === 'reckless';
  const allowed = reckless ? d.hand : d.hand.filter((m) => m.risk !== 'shady');
  const score = (m) => m.gain * (reckless && m.risk !== 'safe' ? 1.5 : 1);
  let best = allowed[0];
  for (const m of allowed) if (score(m) > score(best)) best = m;
  return answer(best);
}
