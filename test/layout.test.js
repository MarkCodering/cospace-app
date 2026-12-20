import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEATS, STAIRS, LEVEL_H, resolveCollisions, floorHeight, cameraBlocked } from '../src/scene/layout.js';
import { MAX_SEATS, spawnPoint } from '../shared/room.js';

const near = (a, b, eps = 0.02) => Math.abs(a - b) < eps;

test('every seat can be reached and left again', () => {
  assert.ok(SEATS.length <= MAX_SEATS);
  for (const [i, seat] of SEATS.entries()) {
    const [x, z, l] = resolveCollisions(seat.exit[0], seat.exit[1], seat.l);
    assert.ok(near(x, seat.exit[0]) && near(z, seat.exit[1]) && l === seat.l, `seat ${i} (${seat.label}) stands up inside something: ${seat.exit} -> ${[x, z]}`);
    assert.ok(Math.hypot(x - seat.x, z - seat.z) < 1.2, `seat ${i} (${seat.label}) is out of reach from where you stand`);
  }
});

test('arrivals stand on open ground', () => {
  for (let slot = 0; slot < 18; slot++) {
    const [sx, sz] = spawnPoint(slot);
    const [x, z] = resolveCollisions(sx, sz, 0);
    assert.ok(near(x, sx) && near(z, sz), `slot ${slot}`);
  }
});

/** Walk in a straight line the way the game loop does, a few centimetres at a time. */
function walk(from, to, level) {
  let [x, z] = from;
  for (let i = 0; i < 2000; i++) {
    const dx = to[0] - x;
    const dz = to[1] - z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) break;
    [x, z, level] = resolveCollisions(x + (dx / d) * 0.05, z + (dz / d) * 0.05, level);
  }
  return [x, z, level];
}

test('the stair takes you up and back down, and only from its ends', () => {
  const mid = (STAIRS.x0 + STAIRS.x1) / 2;
  const { zLow, zHigh } = STAIRS;
  const up = walk([mid, zLow - 0.6], [mid, zHigh + 0.7], 0);
  assert.equal(up[2], 1);
  assert.ok(up[1] > zHigh);
  assert.equal(floorHeight(up[0], up[1], up[2]), LEVEL_H);
  assert.ok(near(floorHeight(mid, (zLow + zHigh) / 2, 0), LEVEL_H / 2));

  const down = walk([mid, zHigh + 0.6], [mid, zLow - 0.6], 1);
  assert.equal(down[2], 0);
  assert.ok(down[1] < zLow);

  // From the kitchen side, or from underneath, the stair is just a wall.
  const side = walk([4.5, 0.8], [mid, 0.8], 0);
  assert.equal(side[2], 0);
  assert.ok(side[0] < STAIRS.x0);
  assert.ok(walk([mid, 4.4], [mid, 1], 0)[1] > zHigh);
  // Upstairs, the open stairwell is railed off on three sides.
  assert.equal(walk([4.5, 0.8], [mid, 0.8], 1)[2], 1);
  assert.ok(walk([mid, -4], [mid, 1], 1)[1] < zLow);
});

test('you can walk in through the front door and up to the stair', () => {
  const mid = (STAIRS.x0 + STAIRS.x1) / 2;
  const at = walk([7, -9], [mid, STAIRS.zLow + 0.3], 0);
  assert.ok(Math.abs(at[0] - mid) < 0.1 && at[1] > STAIRS.zLow, `stopped at ${at}`);
});

test('the camera has room to follow someone up the stairs', () => {
  const x = (STAIRS.x0 + STAIRS.x1) / 2;
  const mid = (STAIRS.zLow + STAIRS.zHigh) / 2;
  // Over the treads the stairwell is open, whichever floor the walker counts as being on.
  assert.equal(cameraBlocked(x, LEVEL_H / 2 + 1.4, mid - 1, null), false);
  assert.equal(cameraBlocked(x, LEVEL_H / 2 + 1.4, mid - 1, 0), false);
  // Not through the treads, and not inside the slab between the floors.
  assert.equal(cameraBlocked(x, 0.4, mid, null), true);
  assert.equal(cameraBlocked(x, LEVEL_H - 0.1, STAIRS.zLow - 1, null), true);
  // From the stairs it may sit in the hall below or on the landing above.
  assert.equal(cameraBlocked(x, 1.6, STAIRS.zLow - 1, null), false);
  assert.equal(cameraBlocked(x, LEVEL_H + 1.6, STAIRS.zLow - 1, null), false);
});
