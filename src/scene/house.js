// Builds the house and its grounds: a two-storey concrete, walnut and glass
// home on a hillside, with a warm strip of light under every step, slab and
// shelf. The sky and the daylight over it are in sky.js, on the host's clock.
//
// The glass front faces south and is drawn as frames only, so the camera can
// look (and pull back) straight through it.

import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { Scene } from '@babylonjs/core/scene';
import { Constants } from '@babylonjs/core/Engines/constants';

import * as L from './layout.js';
import * as T from './textures.js';
import { Builder, makeMaterials, unlit, scaleUVs } from './builder.js';
import { furnish } from './rooms.js';
import { makeVehicle } from './vehicle.js';

const Y1 = L.LEVEL_H; // upstairs floor
const { x0: X0, x1: X1, z0: Z0, z1: Z1, ceil: CEIL, top: TOP, balcony: BALCONY, roofX1: ROOF_X1 } = L.HOUSE;
const LAMP = new Color3(1, 0.78, 0.56);
const FOG = Color3.FromHexString('#3a3050').toLinearSpace();

/**
 * Which lamps light which part of the house. Each zone is lit by its own lamp
 * and its neighbours' (so a wall between two rooms is lit from both sides) and
 * by nothing else: there are more lamps here than one surface can take.
 */
const LIT_BY = {
  gym: ['gym', 'living', 'patio'],
  patio: ['patio', 'gym', 'front'],
  living: ['living', 'screen', 'kitchen', 'gym'],
  kitchen: ['kitchen', 'living', 'hall', 'screen'],
  hall: ['hall', 'kitchen', 'garage', 'landing'],
  garage: ['garage', 'hall', 'front'],
  outside: ['front', 'patio', 'garage', 'living'],
  bedroom: ['bedroom', 'study'],
  study: ['study', 'bedroom', 'landing'],
  landing: ['landing', 'study', 'terrace', 'hall'],
  terrace: ['terrace', 'landing'],
  shell: [],
};
const UPSTAIRS = ['bedroom', 'study', 'landing', 'terrace'];

// ---------------------------------------------------------------- shell ---

function buildShell(b, m) {
  // Ground floor finishes, room by room.
  const f = 0.004;
  b.zone = 'gym';
  b.floor(X0, -9, Z0, Z1, f, m.gym, 1);
  b.zone = 'living';
  b.floor(-9, 0, Z0, Z1, f, m.tile, 2.4);
  b.zone = 'kitchen';
  b.floor(0, 6, Z0, Z1, f, m.tile, 2.4);
  b.zone = 'hall';
  b.floor(6, 8.5, Z0, Z1, f, m.tile, 2.4);
  b.zone = 'garage';
  b.floor(8.5, X1, Z0, Z1, f, m.epoxy);

  // The slab between the floors, with the stairwell cut out of it. It runs on
  // past the glass to make the balcony, and its front edge carries a strip of light.
  const sx0 = L.STAIRS.x0 - 0.1;
  const sx1 = L.STAIRS.x1 + 0.1;
  const edge = (x0, x1, zone) => {
    b.slab(x0, x1, CEIL - 0.03, CEIL, BALCONY + 0.06, BALCONY + 0.1, m.led, { cast: false, receive: false, zone });
    b.slab(x0, x1, CEIL, Y1, BALCONY - 0.02, BALCONY, m.concreteDark, { cast: false, zone });
  };
  b.slab(X0 - 0.3, -9, CEIL, Y1, BALCONY, Z1 + 0.15, m.ceiling, { zone: 'gym' });
  b.slab(-9, sx0, CEIL, Y1, BALCONY, Z1 + 0.15, m.ceiling, { zone: 'living' });
  b.slab(sx0, sx1, CEIL, Y1, BALCONY, L.STAIRS.zLow, m.ceiling, { zone: 'hall' });
  b.slab(sx0, sx1, CEIL, Y1, L.STAIRS.zHigh, Z1 + 0.15, m.ceiling, { zone: 'hall' });
  b.slab(sx1, X1 + 0.3, CEIL, Y1, BALCONY, Z1 + 0.15, m.ceiling, { zone: 'garage' });
  edge(X0 - 0.3, -9, 'patio');
  edge(-9, X1 + 0.3, 'outside');

  // Upstairs finishes: timber indoors, stone on the balcony and the roof terrace.
  const u = Y1 + f;
  b.zone = 'bedroom';
  b.floor(X0, -7.5, Z0, Z1, u, m.wood, 3);
  b.floor(X0 - 0.3, -7.5, BALCONY, Z0, u, m.paving, 2.4);
  b.zone = 'study';
  b.floor(-7.5, -0.5, Z0, Z1, u, m.wood, 3);
  b.floor(-7.5, -0.5, BALCONY, Z0, u, m.paving, 2.4);
  b.zone = 'landing';
  b.floor(-0.5, sx0, Z0, Z1, u, m.wood, 3);
  b.floor(sx1, 8.5, Z0, Z1, u, m.wood, 3);
  b.floor(sx0, sx1, Z0, L.STAIRS.zLow, u, m.wood, 3);
  b.floor(sx0, sx1, L.STAIRS.zHigh, Z1, u, m.wood, 3);
  b.floor(-0.5, 8.5, BALCONY, Z0, u, m.paving, 2.4);
  b.zone = 'terrace';
  b.floor(8.5, X1 + 0.3, BALCONY, Z1 + 0.15, u, m.paving, 2.4);

  // Outer walls. The back wall is one finish per room, floor by floor.
  const back = (x0, x1, y0, y1, material, zone) => b.slab(x0, x1, y0, y1, Z1, Z1 + 0.3, material, { zone });
  back(X0 - 0.3, -9, 0, CEIL, m.concreteDark, 'gym');
  back(-9, 0, 0, CEIL, m.concrete, 'living');
  back(0, 6, 0, CEIL, m.concrete, 'kitchen');
  back(6, 8.5, 0, CEIL, m.concrete, 'hall');
  back(8.5, X1 + 0.3, 0, CEIL, m.concreteDark, 'garage');
  back(X0 - 0.3, -7.5, Y1, TOP, m.concrete, 'bedroom');
  back(-7.5, -0.5, Y1, TOP, m.concrete, 'study');
  back(-0.5, 8.5, Y1, TOP, m.concrete, 'landing');
  b.plane(7.5, TOP - Y1, -11.25, (Y1 + TOP) / 2, Z1 - 0.005, m.slats, { tile: [1.6, 1.6], zone: 'bedroom' });
  b.plane(9, CEIL, -4.5, CEIL / 2, Z1 - 0.005, m.slats, { tile: [1.6, 1.6], zone: 'living' });
  b.slab(X0 - 0.3, X0, 0, CEIL, Z0, Z1, m.concrete, { zone: 'gym' });
  b.slab(X0 - 0.3, X0, Y1, TOP, Z0, Z1, m.concrete, { zone: 'bedroom' });
  b.slab(X1, X1 + 0.3, 0, CEIL, Z0, Z1, m.concrete, { zone: 'garage' });

  // Walls between rooms.
  const wall = (x, z0, z1, y0, y1, material, zone) => b.slab(x - 0.12, x + 0.12, y0, y1, z0, z1, material, { zone });
  wall(L.ROOMS.gym[1], 0, Z1, 0, CEIL, m.concrete, 'gym');
  wall(L.ROOMS.hall[0], -1, Z1, 0, CEIL, m.plaster, 'kitchen');
  wall(L.ROOMS.hall[1], -1.5, Z1, 0, CEIL, m.plaster, 'hall');
  wall(L.UPPER.bedroom[1], -1, Z1, Y1, TOP, m.plaster, 'study');
  wall(L.UPPER.study[1], -1, Z1, Y1, TOP, m.plaster, 'study');
  wall(L.UPPER.terrace[0], 0, Z1, Y1, TOP, m.concrete, 'landing');

  // The front. Solid piers where the plan says so, black steel around the openings.
  const pier = (x0, x1, y0, y1, material, zone) => b.slab(x0, x1, y0, y1, Z0 - 0.14, Z0 + 0.14, material, { zone });
  pier(X0 - 0.3, -14.2, 0, CEIL, m.concrete, 'gym');
  pier(-10, -8.6, 0, CEIL, m.slats, 'living');
  pier(7.6, 9.2, 0, CEIL, m.concrete, 'hall');
  pier(X0 - 0.3, -13, Y1, TOP, m.concrete, 'bedroom');
  pier(-9, -6, Y1, TOP, m.slats, 'study');
  pier(-2, 0, Y1, TOP, m.concrete, 'landing');
  const post = (x, y0, y1, zone) => b.slab(x - 0.04, x + 0.04, y0, y1, Z0 - 0.05, Z0 + 0.05, m.steel, { zone });
  for (const x of [-14.2, -10, -8.6, 0, 6.4, 7.6, 9.2, X1]) post(x, 0, CEIL, 'outside');
  for (const x of [-13, -9, -6, -2, 0, 4.25, 8.5]) post(x, Y1, TOP, 'landing');
  b.slab(X0, X1, CEIL - 0.1, CEIL, Z0 - 0.05, Z0 + 0.05, m.steel, { zone: 'outside', cast: false });
  b.slab(X0, 8.5, TOP - 0.1, TOP, Z0 - 0.05, Z0 + 0.05, m.steel, { zone: 'landing', cast: false });
  // Kitchen and dining look out through fixed glass.
  for (const x of [1.6, 3.2, 4.8]) post(x, 0, CEIL, 'outside');
  b.plane(6.4, CEIL - 0.1, 3.2, (CEIL - 0.1) / 2, Z0, m.glass, { zone: 'kitchen' });
  // The front door: walnut slats, standing open.
  b.box(0.07, 2.9, 1.15, 7.52, 1.45, Z0 + 0.6, m.slats, { zone: 'hall' });
  b.box(0.03, 0.5, 0.03, 7.47, 1.1, Z0 + 1.05, m.steel, { zone: 'hall', cast: false });

  // The roof: a thick slab sailing out past the glass, lit along its front edge,
  // with a row of downlights let into the soffit.
  for (const [x0, x1, zone] of [[X0 - 1, -7.5, 'bedroom'], [-7.5, -0.5, 'study'], [-0.5, ROOF_X1, 'landing']]) b.slab(x0, x1, TOP, TOP + 0.34, BALCONY - 0.9, Z1 + 0.5, m.concrete, { zone });
  b.zone = 'landing';
  b.slab(X0 - 1, ROOF_X1, TOP - 0.03, TOP, BALCONY - 0.82, BALCONY - 0.78, m.led, { cast: false, receive: false });
  for (let x = X0 + 0.9; x < ROOF_X1 - 0.5; x += 1.75) b.cyl(0.14, 0.14, 0.02, x, TOP - 0.008, BALCONY + 0.5, m.spot, { cast: false, receive: false, tess: 12 });
  b.slab(ROOF_X1 - 0.24, ROOF_X1 - 0.1, Y1, TOP, BALCONY + 0.02, BALCONY + 0.16, m.steel);

  // Glass rail around the balcony and the terrace.
  const rail = (x0, x1, z0, z1, zone) => {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = along ? x1 - x0 : z1 - z0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    b.plane(len, 0.98, cx, Y1 + 0.53, cz, m.glass, { rot: [0, along ? 0 : Math.PI / 2, 0], zone });
    b.box(along ? len : 0.05, 0.035, along ? 0.05 : len, cx, Y1 + 1.04, cz, m.steel, { zone, cast: false });
    b.box(along ? len : 0.04, 0.05, along ? 0.04 : len, cx, Y1 + 0.03, cz, m.steel, { zone, cast: false });
  };
  rail(X0 - 0.25, -7.5, BALCONY + 0.05, BALCONY + 0.05, 'bedroom');
  rail(-7.5, -0.5, BALCONY + 0.05, BALCONY + 0.05, 'study');
  rail(-0.5, 8.5, BALCONY + 0.05, BALCONY + 0.05, 'landing');
  rail(8.5, X1 + 0.25, BALCONY + 0.05, BALCONY + 0.05, 'terrace');
  rail(X1 + 0.25, X1 + 0.25, BALCONY + 0.05, Z1 + 0.1, 'terrace');
  rail(8.6, X1 + 0.25, Z1 + 0.1, Z1 + 0.1, 'terrace');
  rail(X0 - 0.25, X0 - 0.25, BALCONY + 0.05, Z0, 'bedroom');

  buildStairs(b, m);
  buildDownlights(b, m);
}

function buildStairs(b, m) {
  const { x0, x1, zLow, zHigh, steps } = L.STAIRS;
  const run = (zHigh - zLow) / steps;
  const rise = Y1 / steps;
  const cx = (x0 + x1) / 2;
  const w = x1 - x0;
  b.zone = 'hall';
  for (let i = 0; i < steps; i++) {
    const top = (i + 1) * rise;
    const z = zLow + (i + 0.5) * run;
    b.box(w, top, run, cx, top / 2, z, m.concrete, { cast: i % 4 === 0 });
    b.box(w, 0.035, run + 0.03, cx, top + 0.017, z - 0.015, m.walnut, { cast: false });
    // The light under the nose of each tread.
    b.box(w - 0.12, 0.016, 0.014, cx, top - 0.03, z - run / 2 - 0.022, m.led, { cast: false, receive: false });
  }
  // Slatted walnut down both flanks, and glass above it once the stair clears the floor.
  for (const x of [x0 - 0.05, x1 + 0.05]) {
    const yaw = x < cx ? Math.PI / 2 : -Math.PI / 2;
    b.plane(zHigh - zLow, CEIL, x + (x < cx ? -0.052 : 0.052), CEIL / 2, (zLow + zHigh) / 2, m.slats, { rot: [0, yaw, 0], tile: [1.6, 1.6] });
    b.slab(x - 0.05, x + 0.05, 0, CEIL, zLow, zHigh, m.walnut, { cast: false });
  }
  b.slab(x0 - 0.1, x1 + 0.1, 0, CEIL, zHigh, zHigh + 0.1, m.walnut, { cast: false });
  // Upstairs, a glass rail around three sides of the opening.
  b.zone = 'landing';
  const glass = (gx0, gx1, gz0, gz1) => {
    const along = gx1 - gx0 > gz1 - gz0;
    const len = along ? gx1 - gx0 : gz1 - gz0;
    b.plane(len, 1.0, (gx0 + gx1) / 2, Y1 + 0.52, (gz0 + gz1) / 2, m.glass, { rot: [0, along ? 0 : Math.PI / 2, 0] });
    b.box(along ? len : 0.05, 0.035, along ? 0.05 : len, (gx0 + gx1) / 2, Y1 + 1.03, (gz0 + gz1) / 2, m.steel, { cast: false });
  };
  glass(x0 - 0.05, x0 - 0.05, zLow, zHigh);
  glass(x1 + 0.05, x1 + 0.05, zLow, zHigh);
  glass(x0 - 0.05, x1 + 0.05, zLow, zLow);
  // Three globes hung down the well from the roof.
  [[cx - 0.2, 5.3, 0.2], [cx + 0.25, 4.7, 1.0], [cx - 0.1, 5.75, 1.8]].forEach(([x, y, z]) => {
    b.cyl(0.012, 0.012, TOP - y, x, (TOP + y) / 2, z, m.black, { tess: 6, cast: false });
    b.ball(0.34, x, y, z, m.shade, { cast: false, receive: false, seg: 14 });
  });
}

/** Recessed downlights: small lit discs let into every ceiling. */
function buildDownlights(b, m) {
  const grid = (zone, x0, x1, y, material, step = 2.2, zs = [-2.6, 1.4]) => {
    const n = Math.max(1, Math.round((x1 - x0) / step));
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
      for (const z of zs) b.cyl(0.13, 0.13, 0.02, x, y - 0.008, z, material, { cast: false, receive: false, tess: 10, zone });
    }
  };
  grid('living', -9, 0, CEIL, m.spotLiving);
  grid('kitchen', 0, 6, CEIL, m.spot, 2, [-3.6, 0.6, 3.6]);
  grid('hall', 7.6, 8.4, CEIL, m.spot, 1, [-3.6, 0.5, 4.3]);
  grid('bedroom', X0, -7.5, TOP, m.spot, 2.6);
  grid('study', -7.5, -0.5, TOP, m.spot, 2.4, [-2.6, 0.2, 3.6]);
  grid('landing', -0.5, 5.6, TOP, m.spot, 2.2, [-2.6, 3.9]);
  // The gym and the garage get long lines of light instead.
  for (const x of [-13.6, -10.4]) b.box(0.1, 0.03, 7.6, x, CEIL - 0.015, 0, m.white, { cast: false, receive: false, zone: 'gym' });
  for (const x of [10.2, 13.2]) b.box(0.1, 0.03, 8, x, CEIL - 0.015, 0, m.white, { cast: false, receive: false, zone: 'garage' });
  for (const z of [-3.2, 0, 3.2]) b.box(4.6, 0.03, 0.08, 11.7, CEIL - 0.015, z, m.white, { cast: false, receive: false, zone: 'garage' });
}

// -------------------------------------------------------------- grounds ---

function tree(b, m, x, z, s, rand) {
  b.cyl(0.22 * s, 0.34 * s, 3.2 * s, x, 1.6 * s, z, m.bark, { tess: 7 });
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 1.5 * s;
    b.ico((1.0 + rand() * 0.9) * s, x + Math.cos(a) * r, (3.4 + rand() * 1.9) * s, z + Math.sin(a) * r, i % 3 ? m.leafDark : m.leaf, { scale: [1, 0.8, 1] });
  }
}

function shrub(b, m, x, z, s, rand) {
  for (let i = 0; i < 4; i++) b.ico((0.28 + rand() * 0.2) * s, x + (rand() - 0.5) * 0.6 * s, (0.25 + rand() * 0.25) * s, z + (rand() - 0.5) * 0.6 * s, i % 2 ? m.leafDark : m.leaf, { cast: false });
}

function lavender(b, m, x, z, rand) {
  for (let i = 0; i < 5; i++) {
    const px = x + (rand() - 0.5) * 0.7;
    const pz = z + (rand() - 0.5) * 0.7;
    b.ico(0.22, px, 0.16, pz, m.leafDark, { cast: false, scale: [1, 0.7, 1] });
    for (let k = 0; k < 3; k++) b.cyl(0.0, 0.07, 0.32, px + (rand() - 0.5) * 0.24, 0.46 + rand() * 0.08, pz + (rand() - 0.5) * 0.24, m.lavender, { tess: 5, cast: false });
  }
}

function planter(b, m, x, y, z, rand, zone) {
  b.cyl(0.62, 0.5, 0.55, x, y + 0.275, z, m.concreteDark, { tess: 18, zone });
  for (let i = 0; i < 5; i++) b.ico(0.26 + rand() * 0.16, x + (rand() - 0.5) * 0.4, y + 0.75 + rand() * 0.5, z + (rand() - 0.5) * 0.4, i % 2 ? m.leaf : m.leafDark, { zone, scale: [1, 1.25, 1] });
}

function buildGrounds(b, m, scene) {
  const rand = T.rng(717);
  b.zone = 'outside';

  // Lawn to the horizon, and the wet stone forecourt in front of the house.
  const lawn = CreateDisc('lawn', { radius: 21, tessellation: 64 }, scene);
  scaleUVs(lawn, 17, 17);
  lawn.rotation.x = Math.PI / 2;
  lawn.position.y = -0.03;
  lawn.material = m.grass;
  lawn.receiveShadows = true;
  lawn.isPickable = false;
  lawn.metadata = { zone: 'outside' };
  lawn.freezeWorldMatrix();
  b.floor(-9.4, 17.4, -13.9, Z0, 0, m.paving, 2.4);
  b.floor(9.84, 14.96, -18.6, -13.9, 0, m.paving, 2.4);
  b.floor(X1 + 0.3, 17.4, Z0, Z1, 0, m.paving, 2.4);
  // A kerb of light where the forecourt meets the grass, and along the foot of the house.
  for (const [a,c] of [[-9.4,9.84],[14.96,17.4]]) {
    b.slab(a, c, 0, 0.05, -13.98, -13.9, m.concreteDark, { cast: false });
    b.slab(a+.1, c-.1, 0.02, 0.035, -13.89, -13.86, m.led, { cast: false, receive: false });
  }
  b.slab(-8.6, 15, 0.005, 0.02, Z0 - 0.2, Z0 - 0.17, m.led, { cast: false, receive: false });

  // Patio: a timber deck under a slatted pergola.
  b.zone = 'patio';
  const P = L.PATIO;
  b.slab(P.x0 - 0.3, P.x1, -0.02, 0.012, P.z0 - 0.1, Z0, m.deck, { cast: false });
  b.slab(P.x0 - 0.3, P.x1, 0.0, 0.016, P.z0 - 0.13, P.z0 - 0.1, m.led, { cast: false, receive: false });
  for (const [x, z] of L.POSTS) b.box(0.14, 3.05, 0.14, x, 1.525, z, m.steel);
  b.slab(P.x0 - 0.07, P.x1 + 0.07, 2.98, 3.12, P.z0 - 0.07, P.z0 + 0.07, m.steel);
  for (const x of [P.x0, P.x1]) b.slab(x - 0.07, x + 0.07, 2.98, 3.12, P.z0, Z0, m.steel);
  for (let x = P.x0 + 0.35; x < P.x1; x += 0.42) b.slab(x - 0.03, x + 0.03, 3.0, 3.12, P.z0, Z0, m.walnut, { cast: false });
  b.slab(P.x0 + 0.1, P.x1 - 0.1, 2.955, 2.975, P.z0 + 0.08, P.z0 + 0.11, m.led, { cast: false, receive: false });

  // The stone by the drive with the name on it.
  b.zone = 'outside';
  const S = L.SIGN;
  b.box(S.w, 1.15, S.d, S.x, 0.575, S.z, m.boulder);
  b.box(S.w + 0.3, 0.12, S.d + 0.3, S.x, 0.06, S.z, m.concreteDark);
  b.slab(S.x - S.w / 2, S.x + S.w / 2, 0.12, 0.135, S.z - S.d / 2 - 0.04, S.z - S.d / 2 - 0.01, m.led, { cast: false, receive: false });
  for (let i = 0; i < 7; i++) lavender(b, m, S.x - 2.4 + i * 0.8, S.z + 0.75 + (i % 2) * 0.3, rand);
  for (const [dx, dz, r] of [[-2.2, -0.2, 0.42], [2.3, 0.1, 0.55], [2.9, 0.7, 0.3]]) b.ico(r, S.x + dx, r * 0.5, S.z + dz, m.boulder, { scale: [1.2, 0.7, 1] });

  // Bollard lights along the drive.
  for (const [x, z] of L.BOLLARDS) {
    b.cyl(0.13, 0.13, 0.72, x, 0.36, z, m.steel, { tess: 12 });
    b.cyl(0.135, 0.135, 0.07, x, 0.6, z, m.led, { tess: 12, cast: false, receive: false });
  }

  // Planting: trees behind and beside the house, shrubs and boulders at its corners.
  for (const [x, z, s] of L.TREES) tree(b, m, x, z, s, rand);
  planter(b, m, 9.2, 0, -5.9, rand, 'outside');
  planter(b, m, -8.3, 0, -5.9, rand, 'outside');
  for (let i = 0; i < 16; i++) {
    const west = i % 2 === 0;
    const x = west ? -16.6 - rand() * 3.5 : 17.9 + rand() * 3;
    const z = -12 + rand() * 16;
    if (rand() < 0.3) b.ico(0.3 + rand() * 0.5, x, 0.2, z, m.boulder, { scale: [1.3, 0.7, 1], cast: false });
    else if (rand() < 0.5) lavender(b, m, x, z, rand);
    else shrub(b, m, x, z, 1 + rand(), rand);
  }
  for (let x = -15; x < -9.8; x += 1.1) shrub(b, m, x, -10.5 - rand() * 0.5, 0.9 + rand() * 0.5, rand);
  for (let x = -9; x < 16; x += 1.6) if (x<9 || x>15) shrub(b, m, x, -14.7 - rand(), 1 + rand() * 0.8, rand);
}

/** Lettering and marks: lit, see-through planes fixed to walls. */
function buildSigns(scene) {
  const sign = (name, texture, w, h, x, y, z, yaw = 0, level = 1.15) => {
    const mat = unlit(scene, name, texture, level);
    mat.opacityTexture = texture;
    texture.hasAlpha = true;
    const plane = CreatePlane(name, { width: w, height: h }, scene);
    plane.position.set(x, y, z);
    plane.rotation.y = yaw;
    plane.material = mat;
    plane.isPickable = false;
    plane.freezeWorldMatrix();
    return plane;
  };
  const S = L.SIGN;
  sign('sign-name', T.lettering(scene, 'name', 1024, 384, [['Mark Chen', 150, 600, 'serif'], ['Mindify AI', 92, 500, 'sans', '#ffd2a0']], { mark: true }), 2.75, 1.03, S.x, 0.62, S.z - S.d / 2 - 0.012);
  // On the pier by the front door.
  sign('sign-motto', T.lettering(scene, 'motto', 512, 512, [['Build.', 104, 500, 'serif'], ['Learn.', 104, 500, 'serif'], ['Iterate.', 104, 500, 'serif']]), 1.2, 1.2, 8.4, 1.55, Z0 - 0.152);
  // The mark, upstairs, on the concrete between the study and the landing.
  sign('sign-mark', T.markTexture(scene), 1.7, 1.7, -1, Y1 + 1.8, Z0 - 0.152, 0, 1.3);
  sign('sign-hyrox', T.lettering(scene, 'hyrox', 1024, 256, [['HYROX', 200, 800, 'sans', '#fff6c8']], { glow: '#f2c230' }), 3.2, 0.8, -12.2, 2.78, Z1 - 0.012);
}

/** Pools and streaks of lamp light painted onto the surfaces beneath them. */
function buildLightDecals(scene) {
  const make = (name, texture, list, alpha) => {
    const meshes = list.map(([x, y, z, w, d], i) => {
      const p = CreatePlane(`${name}${i}`, { width: w, height: d }, scene);
      p.rotation.x = Math.PI / 2;
      p.position.set(x, y, z);
      return p;
    });
    const merged = Mesh.MergeMeshes(meshes, true, true);
    const mat = unlit(scene, name, texture);
    mat.alphaMode = Constants.ALPHA_ADD;
    mat.alpha = alpha;
    mat.disableDepthWrite = true;
    merged.material = mat;
    merged.isPickable = false;
    merged.freezeWorldMatrix();
    return mat;
  };
  const pool = T.lightPool(scene);
  const pools = make('pools', pool, [
    ...L.BOLLARDS.map(([x, z]) => [x, 0.012, z, 3.4, 3.4]),
    [L.SIGN.x, 0.014, L.SIGN.z - 1.1, 5, 2.6],
    [L.DINING.x, 0.815, L.DINING.z, 4.2, 1.5],
    [L.DINING.x, 0.016, L.DINING.z, 6, 4],
    [L.ISLAND.x, 0.96, L.ISLAND.z, 3.6, 1.2],
    [L.FIRE_TABLE.x, 0.03, L.FIRE_TABLE.z, 5, 4.4],
    [L.MAKER_ISLAND.x, 0.96, L.MAKER_ISLAND.z, 2.8, 1.2],
    [7, 0.016, -3.6, 3, 3.4],
    [L.BED.x, Y1 + 0.016, L.BED.z - 0.6, 5.4, 4.6],
    [L.DESK.x, Y1 + 0.83, L.DESK.z, 3.4, 1.4],
    [L.TERRACE_FIRE.x, Y1 + 0.02, L.TERRACE_FIRE.z, 5.6, 4.6],
    [L.HALL_SOFA.x, Y1 + 0.016, L.HALL_SOFA.z - 0.9, 4.4, 3],
  ], 0.3);
  const living = make('pools-living', pool, [
    [L.COFFEE_TABLE.x, 0.02, L.COFFEE_TABLE.z, 6.5, 4.4],
    [L.ARMCHAIR.x + 0.6, 0.02, L.ARMCHAIR.z + 0.9, 3.4, 3.4],
  ], 0.26);
  // The wet forecourt: each lit opening leaves a long streak towards you.
  const streaks = make('streaks', T.streak(scene), [
    [-4.3, 0.011, -8.4, 7.6, 6.6],
    [3.2, 0.011, -8.2, 5.6, 6.2],
    [7, 0.012, -8.6, 1.5, 7],
    [12, 0.011, -8.6, 5.4, 7],
  ], 0.2);
  return { pools, living, streaks };
}

// ---------------------------------------------------------------- light ---

function buildLights(scene) {
  // What is left of the daylight: violet from above, a little warmth bounced off the ground.
  const hemi = new HemisphericLight('ambient', new Vector3(0.1, 1, -0.2), scene);
  hemi.intensity = 0.68;
  hemi.diffuse = new Color3(0.72, 0.64, 0.95);
  hemi.groundColor = new Color3(0.34, 0.25, 0.22);
  hemi.specular = Color3.Black();

  // The afterglow, low in the south-west. It models the front of the house and
  // is the one light that casts shadows.
  const dir = new Vector3(0.42, -0.62, 0.66).normalize();
  const sun = new DirectionalLight('afterglow', dir, scene);
  sun.position = dir.scale(-40).add(new Vector3(0, 2, 0));
  sun.intensity = 1.25;
  sun.diffuse = new Color3(1, 0.68, 0.66);
  sun.specular = new Color3(1, 0.7, 0.66);

  const shadow = new ShadowGenerator(2048, sun);
  shadow.usePercentageCloserFiltering = true;
  shadow.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  shadow.bias = 0.003;
  shadow.normalBias = 0.02;
  shadow.darkness = 0.25;

  const lamps = {};
  const point = (name, x, y, z, color, intensity, range) => {
    const light = new PointLight(name, new Vector3(x, y, z), scene);
    light.diffuse = color;
    light.specular = color;
    light.intensity = intensity;
    light.range = range;
    lamps[name] = light;
    return light;
  };
  const cool = new Color3(0.86, 0.9, 1);
  point('gym', -12, 2.9, 0, cool, 30, 12);
  point('patio', L.FIRE_TABLE.x, 1.5, L.FIRE_TABLE.z, new Color3(1, 0.55, 0.26), 26, 10);
  point('living', -4.5, 2.4, 0.4, LAMP, 32, 12);
  point('kitchen', 3, 2.4, 0.4, LAMP, 32, 12);
  point('hall', 7.6, 2.8, -2.6, LAMP, 20, 9);
  point('garage', 11.8, 2.9, 0.2, cool, 34, 12);
  point('front', 6, 3.0, -9.5, LAMP, 11, 16);
  point('bedroom', -11.3, Y1 + 2.2, 0.6, LAMP, 24, 12);
  point('study', -4, Y1 + 2.2, 0.8, LAMP, 26, 12);
  point('landing', 3.6, Y1 + 2.2, 0.4, LAMP, 24, 12);
  point('terrace', L.TERRACE_FIRE.x, Y1 + 1.6, L.TERRACE_FIRE.z, new Color3(1, 0.58, 0.3), 26, 11);
  const screenGlow = point('screen', L.MONITOR.x, 2.2, L.MONITOR.z - 2.2, new Color3(0.6, 0.7, 0.85), 10, 12);

  return { hemi, sun, shadow, lamps, screenGlow };
}

export function buildHouse(scene) {
  scene.environmentTexture = T.houseEnvironment(scene);
  scene.environmentIntensity = 1;
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.011;
  scene.fogColor = FOG;

  const m = makeMaterials(scene);
  const lights = buildLights(scene);
  const b = new Builder(scene);

  buildShell(b, m);
  buildGrounds(b, m, scene);
  const extras = furnish(b, m, scene);
  const statics = [...b.finalize(lights.shadow), ...extras, scene.getMeshByName('lawn')];
  for (const mesh of extras) {
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    lights.shadow.addShadowCaster(mesh);
    mesh.freezeWorldMatrix();
  }
  // Glass never throws a shadow.
  for (const mesh of statics) if (mesh.material === m.glass) lights.shadow.removeShadowCaster(mesh);

  // Keep every lamp off the parts of the house it has no business lighting.
  for (const [name, light] of Object.entries(lights.lamps)) {
    light.excludedMeshes = statics.filter((mesh) => !LIT_BY[mesh.metadata?.zone ?? 'shell']?.includes(name));
    light.metadata = { level: UPSTAIRS.includes(name) ? 1 : 0 };
  }

  buildSigns(scene);
  const decals = buildLightDecals(scene);

  // Invisible sheets the pointer is tested against, one per floor.
  const picks = L.LEVELS.map((lv, i) => {
    const sheet = CreatePlane(`pick${i}`, { width: lv.x1 - lv.x0, height: lv.z1 - lv.z0 }, scene);
    sheet.rotation.x = Math.PI / 2;
    sheet.position.set((lv.x0 + lv.x1) / 2, i * Y1 + 0.01, (lv.z0 + lv.z1) / 2);
    sheet.isVisible = false;
    sheet.metadata = { floor: true, level: i };
    sheet.freezeWorldMatrix();
    return sheet;
  });

  /** Light a mesh made elsewhere (the screen's frame, say) as part of a zone. */
  const adopt = (mesh, zone) => {
    for (const [name, light] of Object.entries(lights.lamps)) if (!LIT_BY[zone].includes(name)) light.excludedMeshes.push(mesh);
  };

  /**
   * People are lit only by the lamps on their own floor. Call when someone
   * arrives or changes floor; `level` null takes their meshes out again.
   */
  const lightPerson = (meshes, level) => {
    for (const light of Object.values(lights.lamps)) {
      const list = light.excludedMeshes;
      const off = level === null || light.metadata.level !== level;
      for (const mesh of meshes) {
        const at = list.indexOf(mesh);
        if (level !== null && off && at < 0) list.push(mesh);
        else if ((level === null || !off) && at >= 0) list.splice(at, 1);
      }
    }
  };

  // Two things turn the lamps up and down. Movie night: `mood` runs from 0 (the
  // house as it is) to 1 (the living room down low so the screen carries it).
  // Daylight: `lamps` is 1 after dark and less by day, when only a warm accent
  // is left; `pools` fades the painted light pools and the wet streaks.
  const lerp = (a, z, k) => a + (z - a) * k;
  const base = Object.fromEntries(Object.entries(lights.lamps).map(([name, light]) => [name, light.intensity]));
  const FILM = { living: 0.14, kitchen: 0.55 };
  const FIRES = ['patio', 'terrace']; // a fire is a fire, day or night
  const full = { pools: decals.pools.alpha, living: decals.living.alpha, streaks: decals.streaks.alpha };
  const level = { mood: 0, lamps: 1, pools: 1 };
  const apply = () => {
    const { mood, lamps, pools } = level;
    for (const [name, light] of Object.entries(lights.lamps)) {
      if (name === 'screen') continue; // the screen's glow belongs to the monitor
      const day = FIRES.includes(name) ? Math.max(lamps, 0.6) : lamps;
      light.intensity = base[name] * day * (FILM[name] ? lerp(1, FILM[name], mood) : 1);
    }
    decals.pools.alpha = full.pools * pools;
    decals.streaks.alpha = full.streaks * pools;
    decals.living.alpha = full.living * pools * lerp(1, 0.25, mood);
    for (const mat of [m.led, m.spot, m.shade, m.white]) mat.metadata.glow.scaleToRef(lamps, mat.emissiveColor);
    for (const [mat, low] of [[m.spotLiving, 0.1], [m.ledLiving, 0.55]]) mat.metadata.glow.scaleToRef(lamps * lerp(1, low, mood), mat.emissiveColor);
  };
  const set = (key, value) => {
    value = Math.min(1, Math.max(0, value));
    if (Math.abs(value - level[key]) < 0.002) return;
    level[key] = value;
    apply();
  };
  const setMood = (k) => set('mood', k);
  const setDaylight = (lamps, pools) => {
    set('lamps', lamps);
    set('pools', pools);
  };
  apply();

  const house = { ...lights, materials: m, setMood, setDaylight, lightPerson, adopt, picks };
  house.vehicle = makeVehicle(scene,house);
  return house;
}
