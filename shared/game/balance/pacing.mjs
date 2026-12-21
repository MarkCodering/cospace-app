// Pacing report (NOT a test): plays whole careers with the bot and prints when each stage was
// reached and how the careers ended, next to the target bands of the spec (B.6). Run it after a
// change to a TUNING table:
//
//   node shared/game/balance/pacing.mjs                 10 seeds, every policy
//   node shared/game/balance/pacing.mjs 30 competent    30 seeds, one policy
//
// The balancing pass turns the bands it settles on into tests; until then nothing here fails.

import { createGame, config, selectors, POLICIES, STAGES, TOTAL_WEEKS, ENDINGS } from '../index.js';
import { play } from '../bot.js';

config.strict = true;

/**
 * Target week bands for reaching each stage with the competent policy (index = stage − 1), from
 * the spec (B.6). Also there: a Singularity win is possible between weeks 320 and 470; a passive
 * or bad policy ends bankrupt or second; the leading rival lab finishes between weeks 440 and 480.
 */
export const BANDS = [[0, 0], [8, 20], [30, 70], [60, 130], [130, 260], [200, 340], [240, 380]];

const seeds = Math.max(1, Number(process.argv[2]) || 10);
const policies = process.argv[3] ? process.argv[3].split(',').filter((p) => POLICIES.includes(p)) : POLICIES;
const pad = (value, n) => String(value).padStart(n);

for (const policy of policies) {
  const reached = STAGES.map(() => []);
  const endings = Object.fromEntries(ENDINGS.map((id) => [id, 0]));
  const worth = [];
  let lastWeek = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const state = createGame({ seed, citySeed: 1000 + seed });
    const out = play(state, { weeks: TOTAL_WEEKS + 20, policy });
    (state.company?.stats.stageWeeks ?? []).forEach((week, i) => reached[i].push(week));
    if (out.ending) endings[out.ending] += 1;
    worth.push(selectors.netWorth(state));
    lastWeek = Math.max(lastWeek, state.week);
  }
  console.log(`\n${policy}: ${seeds} careers, longest ${lastWeek} weeks`);
  console.log('  stage                     reached   weeks (min / median / max)   target      inside');
  STAGES.forEach((stage, i) => {
    const weeks = [...reached[i]].sort((a, b) => a - b);
    if (!weeks.length) return console.log(`  ${pad(stage.stage, 1)} ${stage.name.padEnd(24)} ${pad(0, 3)}/${seeds}`);
    const [lo, hi] = BANDS[i];
    const inside = weeks.filter((w) => w >= lo && w <= hi).length;
    console.log(`  ${stage.stage} ${stage.name.padEnd(24)} ${pad(weeks.length, 3)}/${seeds}   ${pad(weeks[0], 4)} / ${pad(weeks[Math.floor(weeks.length / 2)], 4)} / ${pad(weeks.at(-1), 4)}          ${pad(lo, 3)}-${String(hi).padEnd(3)}     ${pad(inside, 3)}/${weeks.length}`);
  });
  console.log(`  endings: ${Object.entries(endings).filter(([, n]) => n).map(([id, n]) => `${id} ${n}`).join(', ')}`);
  console.log(`  endings never reached by this policy: ${Object.entries(endings).filter(([, n]) => !n).map(([id]) => id).join(', ') || 'none'}`);
  worth.sort((a, b) => a - b);
  console.log(`  net worth at the end: median $${Math.round(worth[Math.floor(worth.length / 2)]).toLocaleString('en-US')}`);
}
