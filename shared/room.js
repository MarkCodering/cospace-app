// The few facts about the house that the room server and the client must agree on.

/** Height of the upper floor above the ground floor, in metres. */
export const LEVEL_H = 3.6;

/**
 * Walkable rectangle of each level. Level 0 is the ground floor with the patio
 * and the driveway; level 1 is upstairs with its balcony and the roof terrace.
 */
export const LEVELS = [
  { x0: -17, x1: 17, z0: -13.5, z1: 4.65 },
  { x0: -14.7, x1: 14.7, z0: -5.95, z1: 4.65 },
];

/** How many places to sit exist (the client owns the list; the server only range-checks). */
export const MAX_SEATS = 96;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function clampToLevel(x, z, level) {
  const b = LEVELS[level] ?? LEVELS[0];
  return [clamp(x, b.x0, b.x1), clamp(z, b.z0, b.z1)];
}

/** Where the n-th arrival stands: fanned out on the driveway, facing the front door. */
export function spawnPoint(slot) {
  const column = slot % 6;
  const row = Math.floor(slot / 6) % 3;
  return [4.75 + column * 0.9, -9.4 - row * 0.9];
}
