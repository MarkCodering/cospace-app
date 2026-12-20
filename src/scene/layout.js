// Floor plan of the house, in metres. +x is east, +z is north (the back wall),
// and the glass front faces south onto the driveway, which is also where the
// camera looks in from. Two levels, joined by one straight stair.
//
// Everything that needs to agree on where things are reads it from here:
// the scene builder, collision, seating and the camera.

import { LEVEL_H, LEVELS } from '../../shared/room.js';

export { LEVEL_H, LEVELS };

/** The building: footprint, the ceiling of each floor, and the upstairs balcony line. */
export const HOUSE = { x0: -15, x1: 15, z0: -5, z1: 5, ceil: 3.3, top: 6.9, balcony: -6.2, roofX1: 9.4 };
export const PLAYER_RADIUS = 0.28;

/** The big screen on the living room wall. */
export const MONITOR = { w: 4.8, h: 2.7, x: -4.5, y: 1.85, z: HOUSE.z1 - 0.14 };

/** Room edges along x, ground floor then upstairs. */
export const ROOMS = { gym: [-15, -9], living: [-9, 0], kitchen: [0, 6], hall: [6, 8.5], garage: [8.5, 15] };
export const UPPER = { bedroom: [-15, -7.5], study: [-7.5, -0.5], landing: [-0.5, 8.5], terrace: [8.5, 15] };

/** The stair, straight ahead of the front door: on at the south end, off at the north end upstairs. */
export const STAIRS = { x0: 6.15, x1: 7.35, zLow: -2.0, zHigh: 3.6, steps: 20 };

// --- Ground floor
export const CONSOLE = { x: MONITOR.x, z: 4.7, w: 5.6, d: 0.6 };
export const RUG = { x: -4.5, z: 1.7, w: 6.8, d: 4.8 };
export const SOFA = { x: -4.5, z: 0.3, w: 4.7, d: 1.0, yaw: 0, seats: [-0.86, 0, 0.86, 1.72] };
export const CHAISE = { x: -6.72, z: 1.75, w: 1.0, d: 1.9 };
export const COFFEE_TABLE = { x: -4.3, z: 2.35, w: 1.6, d: 0.9 };
export const ARMCHAIR = { x: -1.5, z: 2.0, yaw: -0.95 };
export const DINING = { x: 2.9, z: -2.0, w: 3.8, d: 1.2, chairs: [-1.35, -0.45, 0.45, 1.35] };
export const ISLAND = { x: 3.3, z: 2.4, w: 3.4, d: 1.0, stools: [-1.2, -0.4, 0.4, 1.2] };
export const COUNTER = { x: 3.05, z: 4.68, w: 5.6, d: 0.64 };
export const LIVING_SHELVES = [
  { x: -8.1, z: 4.78, w: 1.3, d: 0.44 },
  { x: -0.9, z: 4.78, w: 1.3, d: 0.44 },
];
export const PATIO = { x0: -15, x1: -9.4, z0: -9.7, z1: -5.2 };
export const PATIO_SOFA = { x: -14.15, z: -7.3, w: 3.4, d: 1.0, yaw: Math.PI / 2, seats: [-1.0, 0, 1.0] };
export const PATIO_SOFA_2 = { x: -11.9, z: -9.15, w: 2.3, d: 1.0, yaw: 0, seats: [-0.55, 0.55] };
export const FIRE_TABLE = { x: -12.0, z: -7.3, w: 1.4, d: 0.8 };
export const GYM = {
  rack: { x: -12.2, z: 4.25, w: 2.4, d: 1.3 },
  treadmill: { x: -14.0, z: 0.6, w: 1.0, d: 2.2 },
  rower: { x: -12.7, z: -0.4, w: 0.7, d: 2.4 },
  lane: { x: -11.0, z: -0.4, w: 1.6, d: 7.6 },
  sled: { x: -11.0, z: 2.0, w: 0.9, d: 1.0 },
  bench: { x: -9.75, z: 1.2, w: 0.5, d: 1.3 },
  box: { x: -9.85, z: -2.0, w: 0.75, d: 0.75 },
  shelf: { x: -9.95, z: 4.68, w: 1.7, d: 0.6 },
};
export const CAR = { x: 11.2, z: -1.95, w: 2.0, d: 4.7 };
export const BIKE = { x: 13.5, z: -1.9, w: 0.75, d: 2.1 };
export const MAKER_BENCH = { x: 11.9, z: 4.62, w: 5.8, d: 0.76 };
export const MAKER_ISLAND = { x: 12.7, z: 2.55, w: 2.6, d: 1.0, stools: [-0.55, 0.55] };

// --- Upstairs
export const BED = { x: -11.3, z: 3.7, w: 2.3, d: 2.4 };
export const BED_BENCH = { x: -11.3, z: 2.05, w: 1.9, d: 0.6, seats: [-0.45, 0.45] };
export const BED_CHAIR = { x: -13.6, z: -1.6, yaw: 2.3 };
export const DESK = { x: -4.0, z: 1.9, w: 3.2, d: 1.1 };
export const DESK_CHAIR = { x: -4.0, z: 0.85, yaw: 0 };
export const GUEST_CHAIRS = [
  { x: -6.3, z: 3.3, yaw: 2.2 },
  { x: -1.7, z: 3.3, yaw: -2.2 },
];
export const STUDY_SHELF = { x: -4.0, z: 4.76, w: 6.4, d: 0.48 };
export const TELESCOPE = { x: -1.5, z: -3.6 };
export const HALL_SOFA = { x: 2.6, z: 4.0, w: 3.1, d: 1.0, yaw: Math.PI, seats: [-0.9, 0, 0.9] };
export const TERRACE_SOFA = { x: 11.7, z: 3.7, w: 4.1, d: 1.0, yaw: Math.PI, seats: [-1.38, -0.46, 0.46, 1.38] };
export const TERRACE_FIRE = { x: 11.7, z: 1.75, w: 1.9, d: 1.0 };
export const TERRACE_CHAIRS = [
  { x: 10.3, z: -0.1, yaw: 0.45 },
  { x: 13.1, z: -0.1, yaw: -0.45 },
];
export const UMBRELLA = { x: 13.9, z: -2.9 };

// --- The grounds
export const SIGN = { x: -4.6, z: -9.2, w: 3.0, d: 0.45 };
export const BOLLARDS = [[-8.2, -10.6], [-1.4, -11.9], [3.0, -6.9], [9.4, -12.6], [15.9, -6.4], [16.3, -11.4], [-15.8, -11.2]];
export const TREES = [[-18.5, -4.5, 1.25], [-19.5, 3.5, 1.5], [19.5, 1.5, 1.35], [20.5, -9.5, 1.1], [-12.5, 9.5, 1.6], [6, 10, 1.7], [16, 9, 1.4]];

const box = (o, pad = 0) => [o.x - o.w / 2 - pad, o.x + o.w / 2 + pad, o.z - o.d / 2 - pad, o.z + o.d / 2 + pad];
/** Turn a point in a piece of furniture's own frame into the room's. */
const place = (o, lx, lz) => [o.x + lx * Math.cos(o.yaw ?? 0) + lz * Math.sin(o.yaw ?? 0), o.z - lx * Math.sin(o.yaw ?? 0) + lz * Math.cos(o.yaw ?? 0)];
const sofaBox = (o) => (Math.abs(Math.sin(o.yaw ?? 0)) > 0.5 ? box({ x: o.x, z: o.z, w: o.d, d: o.w }, 0.03) : box(o, 0.03));

const stairSides = [
  [STAIRS.x0 - 0.1, STAIRS.x0, STAIRS.zLow, STAIRS.zHigh],
  [STAIRS.x1, STAIRS.x1 + 0.1, STAIRS.zLow, STAIRS.zHigh],
];
const WALL = 0.12;
const wallX = (x, z0, z1) => [x - WALL, x + WALL, z0, z1];
const wallZ = (z, x0, x1) => [x0, x1, z - WALL, z + WALL];

export const DINING_CHAIRS = DINING.chairs.flatMap((dx) => [
  { x: DINING.x + dx, z: DINING.z + 0.95, yaw: Math.PI },
  { x: DINING.x + dx, z: DINING.z - 0.95, yaw: 0 },
]);
export const STOOLS = [
  ...ISLAND.stools.map((dx) => ({ x: ISLAND.x + dx, z: ISLAND.z - 0.95, label: 'the kitchen island' })),
  ...MAKER_ISLAND.stools.map((dx) => ({ x: MAKER_ISLAND.x + dx, z: MAKER_ISLAND.z - 0.95, label: 'the maker bench' })),
];
export const POSTS = [[-15, -9.7], [-9.4, -9.7]]; // pergola

/** What blocks walking on each level: boxes [minX, maxX, minZ, maxZ] and circles {x, z, r}. */
export const OBSTACLES = [
  {
    boxes: [
      // Outer walls and the parts of the glass front that do not slide open.
      wallX(HOUSE.x0, HOUSE.z0, HOUSE.z1),
      wallX(HOUSE.x1, HOUSE.z0, HOUSE.z1),
      wallZ(HOUSE.z0, -15, -14.2),
      wallZ(HOUSE.z0, -10, -8.6),
      wallZ(HOUSE.z0, 0, 6.4),
      wallZ(HOUSE.z0, 7.6, 9.2),
      // Walls between rooms; each stops short of the front, where you walk through.
      wallX(ROOMS.gym[1], 0, HOUSE.z1),
      wallX(ROOMS.hall[0], -1, HOUSE.z1),
      wallX(ROOMS.hall[1], -1.5, HOUSE.z1),
      ...stairSides,
      wallZ(STAIRS.zHigh, STAIRS.x0 - 0.1, STAIRS.x1 + 0.1), // no way in under the stair
      box(CONSOLE),
      ...LIVING_SHELVES.map((o) => box(o)),
      sofaBox(SOFA),
      box(CHAISE, 0.03),
      box(COFFEE_TABLE, 0.02),
      box(DINING, 0.02),
      box(ISLAND, 0.02),
      box(COUNTER),
      sofaBox(PATIO_SOFA),
      sofaBox(PATIO_SOFA_2),
      box(FIRE_TABLE, 0.02),
      ...[GYM.rack, GYM.treadmill, GYM.rower, GYM.sled, GYM.bench, GYM.box, GYM.shelf].map((o) => box(o)),
      box(CAR, 0.05),
      box(BIKE),
      box(MAKER_BENCH),
      box(MAKER_ISLAND, 0.02),
      box(SIGN, 0.05),
    ],
    circles: [
      { x: ARMCHAIR.x, z: ARMCHAIR.z, r: 0.5 },
      ...DINING_CHAIRS.map((c) => ({ x: c.x, z: c.z, r: 0.24 })),
      ...STOOLS.map((s) => ({ x: s.x, z: s.z, r: 0.2 })),
      ...POSTS.map(([x, z]) => ({ x, z, r: 0.12 })),
      ...BOLLARDS.map(([x, z]) => ({ x, z, r: 0.14 })),
      { x: 9.2, z: -5.9, r: 0.4 }, // planters either side of the living room doors

      { x: -8.3, z: -5.9, r: 0.4 },
    ],
  },
  {
    boxes: [
      wallZ(HOUSE.z0, -15, -13),
      wallZ(HOUSE.z0, -9, -6),
      wallZ(HOUSE.z0, -2, 0),
      wallX(UPPER.bedroom[1], -1, HOUSE.z1),
      wallX(UPPER.study[1], -1, HOUSE.z1),
      wallX(UPPER.terrace[0], 0, HOUSE.z1),
      ...stairSides,
      wallZ(STAIRS.zLow, STAIRS.x0 - 0.1, STAIRS.x1 + 0.1), // the rail around the open stairwell
      box(BED),
      box(BED_BENCH),
      [-13.2, -12.6, 4.3, 5],
      [-10.0, -9.4, 4.3, 5],
      box(DESK),
      box(STUDY_SHELF),
      sofaBox(HALL_SOFA),
      sofaBox(TERRACE_SOFA),
      box(TERRACE_FIRE, 0.02),
    ],
    circles: [
      { x: BED_CHAIR.x, z: BED_CHAIR.z, r: 0.5 },
      { x: DESK_CHAIR.x, z: DESK_CHAIR.z, r: 0.3 },
      ...GUEST_CHAIRS.map((c) => ({ x: c.x, z: c.z, r: 0.46 })),
      ...TERRACE_CHAIRS.map((c) => ({ x: c.x, z: c.z, r: 0.5 })),
      { x: TELESCOPE.x, z: TELESCOPE.z, r: 0.42 },
      { x: UMBRELLA.x, z: UMBRELLA.z, r: 0.14 },
      { x: 14.2, z: 4.2, r: 0.4 },
      { x: 9.2, z: 4.3, r: 0.36 },
      { x: 0.2, z: -4.3, r: 0.34 },
      { x: -14.2, z: 4.2, r: 0.36 },
    ],
  },
];

/** Walls the camera must not end up behind: [x0, x1, z0, z1] per level, all full height. */
export const CAMERA_WALLS = [
  [wallX(ROOMS.gym[1], 0, HOUSE.z1), wallX(ROOMS.hall[0], -2, HOUSE.z1), wallX(ROOMS.hall[1], -1.5, HOUSE.z1), [STAIRS.x0 - 0.1, STAIRS.x1 + 0.1, STAIRS.zLow, STAIRS.zHigh]],
  [wallX(UPPER.bedroom[1], -1, HOUSE.z1), wallX(UPPER.study[1], -1, HOUSE.z1), wallX(UPPER.terrace[0], 0, HOUSE.z1)],
];

/**
 * Places to sit. `l` is the level, `yaw` the facing direction (0 = north),
 * `y` lifts the avatar onto the seat, `exit` is where they stand up to, and
 * `screen` marks the seats with a view of the TV.
 */
const sofaSeats = (o, l, label, extra = {}) =>
  o.seats.map((dx) => {
    const [x, z] = place(o, dx, 0.1);
    return { x, z, l, yaw: o.yaw ?? 0, y: 0.2, exit: place(o, dx, 0.92), label, ...extra };
  });
const chairSeat = (c, l, label, reach = 0.85, extra = {}) => ({ x: c.x, z: c.z, l, yaw: c.yaw, y: 0.18, exit: place(c, 0, reach), label, ...extra });

export const SEATS = [
  ...sofaSeats(SOFA, 0, 'the sofa', { screen: true }),
  { x: CHAISE.x, z: CHAISE.z - 0.1, l: 0, yaw: 0, y: 0.2, exit: [CHAISE.x + 0.85, CHAISE.z + 0.1], label: 'the chaise', screen: true },
  chairSeat(ARMCHAIR, 0, 'the armchair', 0.85, { screen: true }),
  ...DINING_CHAIRS.map((c) => ({ ...chairSeat(c, 0, 'the dining table', -0.62), y: 0.2 })),
  ...STOOLS.map((s) => ({ x: s.x, z: s.z, l: 0, yaw: 0, y: 0.46, exit: [s.x, s.z - 0.62], label: s.label })),
  ...sofaSeats(PATIO_SOFA, 0, 'the patio sofa'),
  ...sofaSeats(PATIO_SOFA_2, 0, 'the patio sofa'),
  { x: GYM.bench.x, z: GYM.bench.z, l: 0, yaw: -Math.PI / 2, y: 0.22, exit: [GYM.bench.x - 0.62, GYM.bench.z], label: 'the gym bench' },
  ...BED_BENCH.seats.map((dx) => ({ x: BED_BENCH.x + dx, z: BED_BENCH.z, l: 1, yaw: Math.PI, y: 0.2, exit: [BED_BENCH.x + dx, BED_BENCH.z - 0.7], label: 'the bench by the bed' })),
  chairSeat(BED_CHAIR, 1, 'the lounge chair'),
  { x: DESK_CHAIR.x, z: DESK_CHAIR.z, l: 1, yaw: 0, y: 0.26, exit: [DESK_CHAIR.x - 0.8, DESK_CHAIR.z - 0.1], label: 'the desk' },
  ...GUEST_CHAIRS.map((c) => chairSeat(c, 1, 'a chair in the study')),
  ...sofaSeats(HALL_SOFA, 1, 'the landing sofa'),
  ...sofaSeats(TERRACE_SOFA, 1, 'the terrace sofa'),
  ...TERRACE_CHAIRS.map((c) => chairSeat(c, 1, 'a terrace chair', -0.85)),
];

const inStairs = (x, z) => x > STAIRS.x0 - 0.02 && x < STAIRS.x1 + 0.02 && z > STAIRS.zLow && z < STAIRS.zHigh;

/** Is this spot on the stair between the two floors? */
export const onStairs = inStairs;

/** Height of the floor under a point, for someone on the given level. */
export function floorHeight(x, z, level) {
  if (inStairs(x, z)) return (LEVEL_H * (z - STAIRS.zLow)) / (STAIRS.zHigh - STAIRS.zLow);
  return level ? LEVEL_H : 0;
}

/** True where the upper floor has open sky above it. */
export const underSky = (x, z) => x > UPPER.terrace[0] || z < HOUSE.z0;

/**
 * Slide a circle of PLAYER_RADIUS out of every obstacle on its level and keep
 * it on the plot. Returns [x, z, level]: the level changes halfway up the stair.
 */
export function resolveCollisions(x, z, level) {
  const r = PLAYER_RADIUS;
  if (inStairs(x, z)) level = z > (STAIRS.zLow + STAIRS.zHigh) / 2 ? 1 : 0;
  const { boxes, circles } = OBSTACLES[level];
  for (let pass = 0; pass < 2; pass++) {
    for (const [x0, x1, z0, z1] of boxes) {
      const cx = Math.min(x1, Math.max(x0, x));
      const cz = Math.min(z1, Math.max(z0, z));
      const dx = x - cx;
      const dz = z - cz;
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
    for (const c of circles) {
      let dx = x - c.x;
      const dz = z - c.z;
      const min = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4;
      if (d2 < 1e-8) dx = 1;
      x = c.x + (dx / d) * min;
      z = c.z + (dz / d) * min;
    }
  }
  const b = LEVELS[level];
  x = Math.min(b.x1, Math.max(b.x0, x));
  z = Math.min(b.z1, Math.max(b.z0, z));
  return [x, z, level];
}

/** True in the plane of the glass front, where a window post would fill the camera's view. */
export function cameraAwkward(x, z) {
  return Math.abs(z - HOUSE.z0) < 0.5 && x > HOUSE.x0 - 0.5 && x < HOUSE.x1 + 0.5;
}

/**
 * Would a camera at this point be inside a slab, a wall or the hillside?
 * Pass no level for someone on the stairs: the floor is then read from the
 * camera's own height, so it can sit in the hall below or on the landing above.
 */
export function cameraBlocked(x, y, z, level) {
  if (y < 0.3) return true;
  const H = HOUSE;
  // The stairwell is open from the treads to the roof.
  if (x > STAIRS.x0 + 0.15 && x < STAIRS.x1 - 0.15 && z > STAIRS.zLow - 0.3 && z < STAIRS.zHigh) {
    const tread = (LEVEL_H * Math.max(0, z - STAIRS.zLow)) / (STAIRS.zHigh - STAIRS.zLow);
    return y < tread + 0.6 || y > H.top - 0.3;
  }
  if (level == null) level = y < LEVEL_H ? 0 : 1;
  // Only the house itself gets in the way; out on the grounds the camera is free.
  if (x < H.x0 - 0.6 || x > H.x1 + 0.6 || z < H.balcony - 1.2 || z > H.z1 + 0.8) return false;
  if (z > H.z1 - 0.3) return true;
  if (z > H.z0 && (Math.abs(x - H.x0) < 0.4 || (level === 0 && Math.abs(x - H.x1) < 0.4))) return true;
  if (level === 0) {
    if (y > H.ceil - 0.3) return true;
  } else {
    if (y < LEVEL_H + 0.3) return true;
    if (x < H.roofX1 + 0.3 && y > H.top - 0.3) return true;
  }
  for (const [x0, x1, z0, z1] of CAMERA_WALLS[level]) {
    if (x > x0 - 0.25 && x < x1 + 0.25 && z > z0 - 0.25 && z < z1 + 0.25) return true;
  }
  return false;
}
