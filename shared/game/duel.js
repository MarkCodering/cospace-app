// The duel: the turn-based conversation behind pitches, negotiations,
// recruiting, courtrooms, board votes and crowd demos. Whoever starts one
// names a `handler`; when the duel ends the engine calls that duel handler
// with the result. Fully deterministic from state.rng.

import { DUEL_KINDS, GRADES } from './constants.js';
import { clamp, round, emit, happen, fail, ok, id as newId, rand, chance, shuffle, pick } from './kit.js';

export const TUNING = {
  /** Conviction (0..100) needed for each grade when the duel ends. */
  grades: { pass: 50, strong: 75, legendary: 100 },
  start: 12,
  power: { safe: 13, bold: 19, shady: 25 },
  /** Chance that a bold move lands = base + perStat × stat − perTough × toughness. */
  bold: { base: 0.55, perStat: 0.035, perTough: 0.025, hit: 1.35, miss: -0.3 },
  shady: { hit: 0.75, miss: -0.7 },
  /** A move that answers what the opponent just asked about counts for more. */
  hintBonus: 1.45,
  repeatPenalty: 0.55,
  handSize: 4,
  rounds: { min: 4, max: 6 },
};

/**
 * The move deck. `taste` is the opponent taste the move speaks to, `stat` the founder stat that
 * powers it, `risk` how it resolves: 'safe' (reliable), 'bold' (swings), 'shady' (strong, and it
 * is counted: the caller adds scrutiny).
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

const MOVE = Object.fromEntries(MOVES.map((m) => [m.id, m]));

/** What the opponent says when they want to hear about a taste (the hint for the next round). */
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

/**
 * Start a duel. Sets `state.duel` and tells the interface.
 *
 * @param {import('./types.js').GameState} state
 * @param {import('./types.js').DuelSpec} spec `{ kind, title, venue, opponent: { id, name, role,
 *   portrait, tastes, toughness, patience }, stakes, context, handler }`. `handler` is the key of
 *   the `duelHandlers` entry to call at the end (default: `kind`). `context.strengths` may give
 *   how strong the company's case is per taste (0..1.5, default 1).
 * @returns {import('./types.js').ActionResult} `{ ok: true, duel: true }`
 */
export function startDuel(state, spec) {
  if (state.duel) return fail('You are already in a conversation.');
  if (!DUEL_KINDS.includes(spec.kind)) return fail(`"${spec.kind}" is not a kind of duel.`);
  const o = spec.opponent ?? {};
  const tastes = { growth: 1, revenue: 1, pmf: 1, hype: 1, team: 1, vision: 1, ...(o.tastes ?? {}) };
  const rounds = clamp(Math.round(o.patience ?? 5), TUNING.rounds.min, TUNING.rounds.max);
  state.duel = {
    id: newId(state, 'duel'),
    kind: spec.kind,
    handler: spec.handler ?? spec.kind,
    title: spec.title ?? 'A conversation',
    venue: spec.venue ?? state.location?.at ?? null,
    opponent: {
      id: o.id ?? 'someone',
      name: o.name ?? 'Someone',
      role: o.role ?? '',
      portrait: o.portrait ?? 1,
      tastes,
      toughness: clamp(Math.round(o.toughness ?? 5), 1, 10),
      patience: rounds,
    },
    stakes: spec.stakes ?? '',
    context: spec.context ?? {},
    round: 1,
    rounds,
    conviction: TUNING.start,
    mood: 'neutral',
    line: '',
    ask: null,
    hand: [],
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

/** Deal the next hand and the opponent's question for the round. */
function deal(state) {
  const d = state.duel;
  // They ask about what they care about most, most of the time.
  const tastes = Object.entries(d.opponent.tastes).sort((a, b) => b[1] - a[1]);
  d.ask = chance(state, 0.7) ? pick(state, tastes.slice(0, 3))[0] : pick(state, tastes)[0];
  d.line = pick(state, ASKS[d.ask]);
  const safe = shuffle(state, MOVES.filter((m) => m.risk === 'safe'));
  const bold = shuffle(state, MOVES.filter((m) => m.risk === 'bold'));
  const shady = shuffle(state, MOVES.filter((m) => m.risk === 'shady'));
  const hand = [safe[0], safe[1], bold[0], chance(state, 0.5) ? shady[0] : bold[1]];
  d.hand = hand.slice(0, TUNING.handSize).map((m) => ({ id: m.id, label: m.label, hint: m.hint, stat: m.stat, risk: m.risk, taste: m.taste }));
}

/** How much conviction a move is expected to add (no dice): used for hints and by the bot. */
export function expectedGain(state, moveId) {
  const d = state.duel;
  const move = MOVE[moveId];
  if (!d || !move) return 0;
  const base = basePower(state, move);
  if (move.risk === 'safe') return base;
  if (move.risk === 'bold') {
    const p = boldOdds(state, move);
    return base * (p * TUNING.bold.hit + (1 - p) * TUNING.bold.miss);
  }
  return base * (TUNING.shady.hit * 1 + (1 - TUNING.shady.hit) * TUNING.shady.miss);
}

function boldOdds(state, move) {
  const B = TUNING.bold;
  return clamp(B.base + (state.founder.stats[move.stat] ?? 3) * B.perStat - state.duel.opponent.toughness * B.perTough, 0.15, 0.92);
}

function basePower(state, move) {
  const d = state.duel;
  const stat = state.founder.stats[move.stat] ?? 3;
  const taste = d.opponent.tastes[move.taste] ?? 1;
  const strength = clamp(d.context?.strengths?.[move.taste] ?? 1, 0.3, 1.6);
  let power = TUNING.power[move.risk] * (move.power ?? 1);
  power *= 0.5 + 0.5 * taste; // what they care about
  power *= 0.6 + stat * 0.08; // how good the founder is at it
  power *= strength; // how true it is
  power *= 1.2 - d.opponent.toughness * 0.05;
  if (move.taste === d.ask) power *= TUNING.hintBonus;
  if (d.last === move.id) power *= TUNING.repeatPenalty;
  return power;
}

/**
 * Play one of the offered moves (`duel/move { move }`).
 * @returns {{ ok: boolean, error?: string, ended?: boolean, delta?: number, text?: string }}
 */
export function playMove(state, action) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  const offered = d.hand.find((m) => m.id === action.move);
  if (!offered) return fail('That move is not on the table this round.');
  const move = MOVE[offered.id];
  const base = basePower(state, move);
  let delta;
  let text;
  if (move.risk === 'safe') {
    delta = base * (0.85 + rand(state) * 0.3);
    text = 'It lands as intended.';
  } else if (move.risk === 'bold') {
    const hit = chance(state, boldOdds(state, move));
    delta = base * (hit ? TUNING.bold.hit : TUNING.bold.miss);
    text = hit ? 'That worked. You can see it.' : 'It does not land. A small silence follows.';
  } else {
    const hit = chance(state, TUNING.shady.hit);
    delta = base * (hit ? 1 : TUNING.shady.miss);
    d.shady += 1;
    text = hit ? 'They buy it. For now.' : 'They ask a follow-up you cannot answer.';
  }
  delta = round(delta, 1);
  d.conviction = round(clamp(d.conviction + delta, 0, 100), 1);
  const mood = MOODS.find((m) => delta >= m.min);
  d.mood = mood.id;
  d.history.push({ round: d.round, move: move.id, delta, mood: mood.id });
  d.last = move.id;

  const full = d.conviction >= TUNING.grades.legendary;
  if (full || d.round >= d.rounds) {
    finish(state);
    return ok({ ended: true, delta, text: `${text} ${mood.line}` });
  }
  d.round += 1;
  deal(state);
  emit(state, { kind: 'duel', phase: 'update', delta, text: `${text} ${mood.line}` });
  return ok({ ended: false, delta, text: `${text} ${mood.line}` });
}

/** Walk out (`duel/abandon`): the duel ends as a fail. */
export function abandon(state) {
  const d = state.duel;
  if (!d || d.done) return fail('There is no conversation going on.');
  d.conviction = 0;
  d.abandoned = true;
  finish(state);
  return ok({ ended: true });
}

function finish(state) {
  const d = state.duel;
  d.done = true;
  d.grade = gradeOf(d.conviction);
  d.hand = [];
  happen(state, d.grade === 'fail' ? 'duel.lost' : 'duel.won', { kind: d.kind, grade: d.grade, opponent: d.opponent.id });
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
 * The result handed to the duel handler.
 * @returns {import('./types.js').DuelResult} `{ grade, conviction, rounds, shady }`
 */
export function resultOf(d) {
  return { grade: d.grade ?? gradeOf(d.conviction), conviction: d.conviction, rounds: d.history.length, shady: d.shady };
}

/**
 * The move a scripted player would pick from the current hand.
 * @param {'competent'|'passive'|'reckless'} [policy]
 * @returns {string|null} a move id
 */
export function suggestMove(state, policy = 'competent') {
  const d = state.duel;
  if (!d || !d.hand.length) return null;
  if (policy === 'passive') return d.hand[0].id;
  const allowed = policy === 'reckless' ? d.hand : d.hand.filter((m) => m.risk !== 'shady');
  let best = allowed[0];
  for (const m of allowed) {
    const bonus = policy === 'reckless' && m.risk !== 'safe' ? 1.5 : 1;
    if (expectedGain(state, m.id) * bonus > expectedGain(state, best.id) * (policy === 'reckless' && best.risk !== 'safe' ? 1.5 : 1)) best = m;
  }
  return best.id;
}
