// Floor plan of the office, in metres. +z is north (the monitor wall), +x is east.
// Everything that needs to agree on where things are reads it from here:
// the scene builder, collision, seating and the camera clamp.

export const ROOM = { w: 14, d: 10, h: 4.4 };
export const HALF = { x: ROOM.w / 2, z: ROOM.d / 2 };

// Keep in sync with BOUNDS in server/index.js.
export const WALK_BOUNDS = { x: 6.6, z: 4.6 };
export const PLAYER_RADIUS = 0.28;

export const MONITOR = { w: 6.4, h: 3.6, y: 2.45, z: HALF.z - 0.12 };

// West wall windows: [zMin, zMax], sharing one sill and head height.
export const WINDOWS = { spans: [[-3.8, -1.6], [-1.1, 1.1], [1.6, 3.8]], y0: 0.45, y1: 3.75 };

// Late golden-hour sun coming through the west windows, drifting slightly south
// as it crosses the room (which also keeps the beams off the monitor).
export const SUN_DIR = { x: 1, y: -0.42, z: -0.18 };

export const SOFA = { x: 0, z: -1.08, w: 3.1, d: 1.0 };
export const COFFEE_TABLE = { x: 0, z: 0.72, w: 1.5, d: 0.72 };
export const RUG = { x: 0, z: 1.0, w: 5.8, d: 4.0 };
export const ARMCHAIRS = [
  { x: -2.95, z: 1.15, yaw: 0.72 },
  { x: 2.95, z: 1.15, yaw: -0.72 },
];
export const BENCH = { x: 6.2, z: -0.1, w: 1.3, d: 5.5 };
export const DESK_Z = [-1.9, -0.1, 1.7];
export const BAR = { x: -4.9, z: -4.6, w: 3.5, d: 0.7 };
export const SHELF = { x: 4.4, z: -4.75, w: 3.6, d: 0.42 };
export const CAFE_TABLE = { x: -4.9, z: 0.4 };
export const PLANTS = [
  { x: -6.15, z: 4.15, s: 1.15 },
  { x: 6.2, z: 4.05, s: 1.0 },
  { x: 2.0, z: -4.45, s: 0.85 },
];
export const FLOOR_LAMP = { x: -2.25, z: -1.15 };

/** Axis-aligned boxes [minX, maxX, minZ, maxZ] and circles {x, z, r} that block walking. */
const box = (o, pad = 0) => [o.x - o.w / 2 - pad, o.x + o.w / 2 + pad, o.z - o.d / 2 - pad, o.z + o.d / 2 + pad];
export const OBSTACLES = {
  boxes: [
    [-3.5, 3.5, 4.4, HALF.z], // media console under the monitor
    box(SOFA, 0.03),
    box(COFFEE_TABLE, 0.02),
    [BENCH.x - BENCH.w / 2, HALF.x, BENCH.z - BENCH.d / 2, BENCH.z + BENCH.d / 2],
    [BAR.x - BAR.w / 2, BAR.x + BAR.w / 2, -HALF.z, BAR.z + BAR.d / 2],
    [SHELF.x - SHELF.w / 2, SHELF.x + SHELF.w / 2, -HALF.z, SHELF.z + SHELF.d / 2],
  ],
  circles: [
    ...ARMCHAIRS.map((a) => ({ x: a.x, z: a.z, r: 0.5 })),
    ...PLANTS.map((p) => ({ x: p.x, z: p.z, r: 0.3 * p.s })),
    { x: FLOOR_LAMP.x, z: FLOOR_LAMP.z, r: 0.17 },
    { x: CAFE_TABLE.x, z: CAFE_TABLE.z, r: 0.48 },
    ...DESK_Z.map((z) => ({ x: 4.98, z, r: 0.27 })),
    { x: CAFE_TABLE.x - 0.85, z: CAFE_TABLE.z, r: 0.2 },
    { x: CAFE_TABLE.x + 0.85, z: CAFE_TABLE.z, r: 0.2 },
    { x: -5.6, z: -3.82, r: 0.2 },
    { x: -4.3, z: -3.82, r: 0.2 },
  ],
};

/**
 * Places to sit. `yaw` is the facing direction (0 = north, towards the monitor),
 * `y` lifts or drops the avatar onto the seat and `exit` is where they stand up to.
 */
export const SEATS = [
  { x: -0.98, z: -0.98, yaw: 0, y: 0.2, exit: [-0.98, -0.2], label: 'the sofa' },
  { x: 0, z: -0.98, yaw: 0, y: 0.2, exit: [0, -0.2], label: 'the sofa' },
  { x: 0.98, z: -0.98, yaw: 0, y: 0.2, exit: [0.98, -0.2], label: 'the sofa' },
  { x: ARMCHAIRS[0].x, z: ARMCHAIRS[0].z, yaw: ARMCHAIRS[0].yaw, y: 0.18, exit: [-2.3, 1.85], label: 'the armchair' },
  { x: ARMCHAIRS[1].x, z: ARMCHAIRS[1].z, yaw: ARMCHAIRS[1].yaw, y: 0.18, exit: [2.3, 1.85], label: 'the armchair' },
  ...DESK_Z.map((z) => ({ x: 4.98, z, yaw: Math.PI / 2, y: 0.26, exit: [4.35, z], label: 'a desk' })),
  { x: CAFE_TABLE.x - 0.85, z: CAFE_TABLE.z, yaw: Math.PI / 2, y: 0.46, exit: [CAFE_TABLE.x - 0.85, CAFE_TABLE.z - 0.6], label: 'the window table' },
  { x: CAFE_TABLE.x + 0.85, z: CAFE_TABLE.z, yaw: -Math.PI / 2, y: 0.46, exit: [CAFE_TABLE.x + 0.85, CAFE_TABLE.z - 0.6], label: 'the window table' },
  { x: -5.6, z: -3.82, yaw: Math.PI, y: 0.46, exit: [-5.6, -3.2], label: 'the coffee bar' },
  { x: -4.3, z: -3.82, yaw: Math.PI, y: 0.46, exit: [-4.3, -3.2], label: 'the coffee bar' },
];

/** Slide a circle of PLAYER_RADIUS out of every obstacle and keep it in the room. */
export function resolveCollisions(x, z) {
  const r = PLAYER_RADIUS;
  for (let pass = 0; pass < 2; pass++) {
    for (const [x0, x1, z0, z1] of OBSTACLES.boxes) {
      const cx = Math.min(x1, Math.max(x0, x));
      const cz = Math.min(z1, Math.max(z0, z));
      let dx = x - cx;
      let dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r;
        z = cz + (dz / d) * r;
      } else {
        // Centre is inside the box: leave through the nearest face.
        const exits = [x - x0, x1 - x, z - z0, z1 - z];
        const i = exits.indexOf(Math.min(...exits));
        if (i === 0) x = x0 - r;
        else if (i === 1) x = x1 + r;
        else if (i === 2) z = z0 - r;
        else z = z1 + r;
      }
    }
    for (const c of OBSTACLES.circles) {
      let dx = x - c.x;
      let dz = z - c.z;
      const min = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4;
      if (d2 < 1e-8) dx = 1;
      x = c.x + (dx / d) * min;
      z = c.z + (dz / d) * min;
    }
  }
  x = Math.min(WALK_BOUNDS.x, Math.max(-WALK_BOUNDS.x, x));
  z = Math.min(WALK_BOUNDS.z, Math.max(-WALK_BOUNDS.z, z));
  return [x, z];
}
