// Everything inside the house (and on the patio and the terrace): furniture,
// kitchen, gym kit, the car and the bike. Positions come from layout.js, so
// what you see is where collision and seating think it is.

import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';

import * as L from './layout.js';
import * as T from './textures.js';
import { unlit } from './builder.js';

const Y1 = L.LEVEL_H;
const CEIL = L.HOUSE.ceil;
const TOP = L.HOUSE.top;
const NORTH = L.HOUSE.z1;

// ------------------------------------------------------------- pieces ---

/** A straight sofa with one seat cushion per place, facing its own +z. */
function sofa(b, m, S, y0, fabric, pillows = []) {
  const s = b.group(S.x, y0, S.z, S.yaw ?? 0);
  const o = { parent: s };
  b.box(S.w, 0.26, S.d, 0, 0.25, 0, fabric, o);
  b.box(S.w, 0.5, 0.22, 0, 0.6, -S.d / 2 + 0.11, fabric, o);
  for (const side of [-1, 1]) b.box(0.2, 0.3, S.d, side * (S.w / 2 - 0.1), 0.53, 0, fabric, o);
  const span = Math.abs(S.seats[S.seats.length - 1] - S.seats[0]) / Math.max(1, S.seats.length - 1) || S.w - 0.5;
  for (const x of S.seats) {
    b.box(span - 0.05, 0.15, S.d - 0.3, x, 0.445, 0.1, fabric, o);
    b.box(span - 0.05, 0.4, 0.16, x, 0.7, -S.d / 2 + 0.3, fabric, { parent: s, rot: [-0.14, 0, 0] });
  }
  pillows.forEach((mat, i) => {
    const side = i % 2 ? 1 : -1;
    b.box(0.4, 0.4, 0.12, side * (S.w / 2 - 0.42 - (i > 1 ? 0.4 : 0)), 0.72, -0.06, mat, { parent: s, rot: [-0.3, side * -0.25, side * -0.1] });
  });
  b.box(S.w - 0.1, 0.1, S.d - 0.1, 0, 0.07, 0, m.black, { parent: s, cast: false });
}

function armchair(b, m, a, y0, fabric) {
  const g = b.group(a.x, y0, a.z, a.yaw);
  const go = { parent: g };
  b.box(0.84, 0.2, 0.8, 0, 0.3, 0, fabric, go);
  b.box(0.64, 0.14, 0.62, 0, 0.43, 0.06, fabric, go);
  b.box(0.84, 0.56, 0.18, 0, 0.64, -0.33, fabric, { parent: g, rot: [-0.14, 0, 0] });
  for (const side of [-1, 1]) b.box(0.12, 0.28, 0.74, side * 0.37, 0.5, 0.02, fabric, go);
  for (const x of [-0.34, 0.34]) for (const z of [-0.32, 0.32]) b.cyl(0.035, 0.025, 0.2, x, 0.1, z, m.steel, { parent: g, tess: 8 });
}

function stool(b, m, x, z) {
  b.cyl(0.38, 0.36, 0.07, x, 0.72, z, m.leather, { tess: 18 });
  b.box(0.36, 0.16, 0.03, x, 0.82, z - 0.17, m.leather);
  for (const [dx, dz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) b.cyl(0.022, 0.022, 0.7, x + dx, 0.35, z + dz, m.steel, { tess: 6 });
  b.torus(0.4, 0.016, x, 0.26, z, m.steel);
}

function floorLamp(b, m, x, y0, z) {
  b.cyl(0.32, 0.32, 0.03, x, y0 + 0.015, z, m.steel);
  b.cyl(0.024, 0.024, 1.5, x, y0 + 0.76, z, m.steel, { tess: 8 });
  b.cyl(0.3, 0.38, 0.34, x, y0 + 1.6, z, m.shade, { cast: false, receive: false });
}

function tableLamp(b, m, x, y, z) {
  b.cyl(0.14, 0.16, 0.04, x, y + 0.02, z, m.steel, { tess: 12 });
  b.cyl(0.02, 0.02, 0.26, x, y + 0.16, z, m.steel, { tess: 6 });
  b.cyl(0.2, 0.26, 0.22, x, y + 0.38, z, m.shade, { cast: false, receive: false, tess: 14 });
}

function plant(b, m, x, y0, z, s, rand) {
  b.cyl(0.5 * s, 0.38 * s, 0.5 * s, x, y0 + 0.25 * s, z, m.concreteDark, { tess: 16 });
  b.cyl(0.04 * s, 0.05 * s, 1.0 * s, x, y0 + 0.95 * s, z, m.bark, { tess: 6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rand();
    const r = (0.16 + rand() * 0.28) * s;
    b.ico((0.2 + rand() * 0.13) * s, x + Math.cos(a) * r, y0 + (1.2 + rand() * 0.7) * s, z + Math.sin(a) * r, i % 3 ? m.leaf : m.leafDark, { scale: [1, 0.75, 1] });
  }
}

/** Rows of books with vertex colours, merged into one mesh. Returns it. */
function books(scene, rand, runs) {
  const palette = ['#b5553a', '#d59a32', '#2c4a47', '#e9d9bd', '#7d2f22', '#3b5b6b', '#c9793e', '#262422', '#8a9a6b', '#efe2cc', '#56607a'];
  const out = [];
  for (const [x0, x1, y, z] of runs) {
    let x = x0;
    while (x < x1 - 0.06) {
      if (rand() < 0.12) {
        x += 0.1 + rand() * 0.26;
        continue;
      }
      const bw = 0.03 + rand() * 0.04;
      const bh = 0.2 + rand() * 0.12;
      const c = Color3.FromHexString(palette[Math.floor(rand() * palette.length)]).toLinearSpace();
      const tint = 0.8 + rand() * 0.4;
      const col = new Color4(c.r * tint, c.g * tint, c.b * tint, 1);
      const book = CreateBox('book', { width: bw, height: bh, depth: 0.2, faceColors: [col, col, col, col, col, col] }, scene);
      book.position.set(x + bw / 2, y + bh / 2, z);
      if (rand() < 0.07) book.rotation.z = 0.2;
      out.push(book);
      x += bw + 0.004;
    }
  }
  return Mesh.MergeMeshes(out, true, true);
}

/** A wall of shelves with a line of light under each one. Returns the book runs. */
function shelving(b, m, S, y0, height, bays, levels, led) {
  const x0 = S.x - S.w / 2;
  const z = S.z;
  b.box(S.w, height, 0.03, S.x, y0 + height / 2, z + S.d / 2 - 0.02, m.charcoal, { cast: false });
  for (let i = 0; i <= bays; i++) b.box(0.04, height, S.d, x0 + (S.w * i) / bays, y0 + height / 2, z, m.walnut);
  const runs = [];
  for (let k = 0; k <= levels; k++) {
    const y = y0 + 0.08 + ((height - 0.12) * k) / levels;
    b.box(S.w, 0.04, S.d, S.x, y, z, m.walnut);
    if (k === levels) break;
    b.box(S.w - 0.1, 0.012, 0.02, S.x, y + (height - 0.12) / levels - 0.03, z + S.d / 2 - 0.06, led, { cast: false, receive: false });
    for (let i = 0; i < bays; i++) runs.push([x0 + (S.w * i) / bays + 0.06, x0 + (S.w * (i + 1)) / bays - 0.04, y + 0.02, z - 0.02]);
  }
  return runs;
}

/** A lit rectangle: a screen showing `texture`, facing south unless turned. */
function screen(b, scene, name, texture, w, h, x, y, z, rot, level = 1) {
  b.plane(w, h, x, y, z, unlit(scene, name, texture, level), { rot, receive: false });
}

function fireTable(b, m, F, y0) {
  b.box(F.w, 0.42, F.d, F.x, y0 + 0.21, F.z, m.concreteDark);
  b.box(F.w + 0.06, 0.05, F.d + 0.06, F.x, y0 + 0.445, F.z, m.stone);
  b.box(F.w - 0.4, 0.03, F.d - 0.36, F.x, y0 + 0.475, F.z, m.black, { cast: false });
  for (let i = 0; i < 7; i++) {
    const x = F.x - (F.w - 0.6) / 2 + ((F.w - 0.6) * i) / 6;
    b.cyl(0.0, 0.13, 0.2 + (i % 3) * 0.08, x, y0 + 0.6 + (i % 3) * 0.04, F.z + ((i % 2) - 0.5) * 0.08, m.fire, { tess: 5, cast: false, receive: false });
  }
}

// -------------------------------------------------------------- rooms ---

function living(b, m, scene, rand, extras) {
  b.zone = 'living';
  const { RUG, SOFA, CHAISE, COFFEE_TABLE, CONSOLE } = L;
  b.floor(RUG.x - RUG.w / 2, RUG.x + RUG.w / 2, RUG.z - RUG.d / 2, RUG.z + RUG.d / 2, 0.014, m.rug);

  // The sectional: a long sofa facing the screen, with a chaise at its west end.
  sofa(b, m, SOFA, 0, m.linen, [m.greige, m.boucle, m.boucle]);
  b.box(CHAISE.w, 0.26, CHAISE.d, CHAISE.x, 0.25, CHAISE.z, m.linen);
  b.box(CHAISE.w - 0.08, 0.15, CHAISE.d - 0.1, CHAISE.x, 0.445, CHAISE.z, m.linen);
  b.box(CHAISE.w - 0.1, 0.1, CHAISE.d - 0.1, CHAISE.x, 0.07, CHAISE.z, m.black, { cast: false });
  b.box(0.8, 0.05, 0.9, CHAISE.x, 0.545, CHAISE.z + 0.4, m.greige, { rot: [0, 0.12, 0], cast: false }); // a throw
  armchair(b, m, L.ARMCHAIR, 0, m.boucle);
  floorLamp(b, m, L.ARMCHAIR.x + 0.9, 0, L.ARMCHAIR.z + 1.1);

  // Coffee table: a stone slab on a dark plinth, with the usual clutter.
  const t = b.group(COFFEE_TABLE.x, 0, COFFEE_TABLE.z);
  const to = { parent: t };
  b.box(COFFEE_TABLE.w, 0.07, COFFEE_TABLE.d, 0, 0.385, 0, m.marble, to);
  b.box(COFFEE_TABLE.w - 0.3, 0.34, COFFEE_TABLE.d - 0.26, 0, 0.18, 0, m.charcoal, to);
  b.box(0.32, 0.035, 0.24, -0.45, 0.44, 0.05, m.terracotta, { parent: t, rot: [0, 0.2, 0] });
  b.box(0.28, 0.03, 0.2, -0.45, 0.472, 0.05, m.cream, { parent: t, rot: [0, -0.1, 0] });
  b.cyl(0.34, 0.2, 0.12, 0.35, 0.48, -0.05, m.oak, { parent: t, tess: 16 });
  b.ball(0.3, 0.35, 0.54, -0.05, m.cream, { parent: t, scale: [1, 0.5, 1], seg: 6 }); // popcorn
  b.box(0.16, 0.02, 0.05, 0.05, 0.43, 0.24, m.black, { parent: t, rot: [0, 0.5, 0] }); // the remote

  // Under the screen: a long, low walnut console with a soundbar, lit from below.
  const z = CONSOLE.z;
  b.box(CONSOLE.w, 0.4, 0.5, CONSOLE.x, 0.4, z, m.walnut);
  b.box(CONSOLE.w - 0.2, 0.012, 0.02, CONSOLE.x, 0.185, z - 0.2, m.ledLiving, { cast: false, receive: false });
  b.box(3.0, 0.09, 0.12, CONSOLE.x, 0.645, z - 0.1, m.black);
  b.cyl(0.16, 0.12, 0.24, CONSOLE.x + 2.4, 0.72, z - 0.02, m.cream, { tess: 14 });
  b.ico(0.2, CONSOLE.x + 2.4, 0.95, z - 0.02, m.leaf, { cast: false });
  b.box(0.3, 0.035, 0.22, CONSOLE.x - 2.3, 0.62, z - 0.03, m.cream);
  b.box(0.26, 0.03, 0.2, CONSOLE.x - 2.3, 0.652, z - 0.03, m.greige, { rot: [0, 0.25, 0] });
  // A halo behind the screen.
  const M = L.MONITOR;
  b.box(M.w + 0.5, 0.02, 0.02, M.x, M.y + M.h / 2 + 0.16, NORTH - 0.03, m.ledLiving, { cast: false, receive: false });
  b.box(M.w + 0.5, 0.02, 0.02, M.x, M.y - M.h / 2 - 0.16, NORTH - 0.03, m.ledLiving, { cast: false, receive: false });

  // Bookshelves either side.
  const runs = L.LIVING_SHELVES.flatMap((S) => shelving(b, m, S, 0, CEIL - 0.2, 1, 6, m.ledLiving));
  const mesh = books(scene, rand, runs);
  mesh.material = m.books;
  mesh.metadata = { zone: 'living' };
  extras.push(mesh);
}

function kitchen(b, m, rand) {
  b.zone = 'kitchen';
  const { DINING, ISLAND, COUNTER } = L;

  // Dining: a long timber table, eight chairs, a bar of light above.
  b.box(DINING.w, 0.06, DINING.d, DINING.x, 0.76, DINING.z, m.walnut);
  for (const dx of [-DINING.w / 2 + 0.5, DINING.w / 2 - 0.5]) b.box(0.08, 0.73, DINING.d - 0.4, DINING.x + dx, 0.365, DINING.z, m.steel);
  for (const c of L.DINING_CHAIRS) {
    const g = b.group(c.x, 0, c.z, c.yaw);
    const go = { parent: g };
    b.box(0.46, 0.07, 0.44, 0, 0.46, 0, m.boucle, go);
    b.box(0.44, 0.42, 0.06, 0, 0.74, -0.2, m.boucle, { parent: g, rot: [-0.1, 0, 0] });
    for (const lx of [-0.19, 0.19]) for (const lz of [-0.18, 0.18]) b.cyl(0.03, 0.022, 0.44, lx, 0.22, lz, m.steel, { parent: g, tess: 6 });
    b.cyl(0.25, 0.2, 0.014, 0, 0.798, 0.62, m.cream, { parent: g, tess: 18, cast: false });
  }
  b.cyl(0.16, 0.1, 0.3, DINING.x, 0.94, DINING.z, m.concreteDark, { tess: 14 });
  for (let i = 0; i < 5; i++) b.ico(0.11, DINING.x + (rand() - 0.5) * 0.3, 1.2 + rand() * 0.2, DINING.z + (rand() - 0.5) * 0.3, m.leaf, { cast: false });
  b.box(2.8, 0.05, 0.1, DINING.x, 2.1, DINING.z, m.black, { cast: false });
  b.box(2.7, 0.015, 0.06, DINING.x, 2.068, DINING.z, m.shade, { cast: false, receive: false });
  for (const dx of [-1.2, 1.2]) b.cyl(0.01, 0.01, CEIL - 2.1, DINING.x + dx, (CEIL + 2.1) / 2, DINING.z, m.black, { tess: 5, cast: false });

  // Island: pale stone folding down both ends of a walnut block.
  b.box(ISLAND.w - 0.16, 0.86, ISLAND.d - 0.12, ISLAND.x, 0.43, ISLAND.z + 0.04, m.walnut);
  b.box(ISLAND.w + 0.04, 0.06, ISLAND.d + 0.08, ISLAND.x, 0.91, ISLAND.z, m.marble);
  for (const side of [-1, 1]) b.box(0.06, 0.9, ISLAND.d + 0.08, ISLAND.x + side * (ISLAND.w / 2 + 0.01), 0.45, ISLAND.z, m.marble);
  b.box(ISLAND.w - 0.2, 0.012, 0.02, ISLAND.x, 0.03, ISLAND.z - ISLAND.d / 2 + 0.1, m.led, { cast: false, receive: false });
  for (const s of L.STOOLS.filter((s) => s.label === 'the kitchen island')) stool(b, m, s.x, s.z);
  b.cyl(0.36, 0.22, 0.1, ISLAND.x + 0.9, 0.99, ISLAND.z, m.oak, { tess: 16 });
  for (const [ox, oz] of [[-0.07, 0], [0.07, 0.03], [0, -0.07]]) b.ball(0.1, ISLAND.x + 0.9 + ox, 1.06, ISLAND.z + oz, m.mustard, { seg: 8, cast: false });
  b.box(0.5, 0.012, 0.34, ISLAND.x - 0.8, 0.946, ISLAND.z + 0.05, m.black, { cast: false }); // hob
  for (const dx of [-1.1, 0, 1.1]) {
    b.cyl(0.01, 0.01, CEIL - 2.2, ISLAND.x + dx, (CEIL + 2.2) / 2, ISLAND.z, m.black, { tess: 5, cast: false });
    b.cyl(0.07, 0.07, 0.36, ISLAND.x + dx, 2.02, ISLAND.z, m.black, { tess: 10, cast: false });
    b.cyl(0.066, 0.066, 0.03, ISLAND.x + dx, 1.83, ISLAND.z, m.shade, { tess: 10, cast: false, receive: false });
  }

  // The back wall: fridge, a run of walnut cabinets, stone worktop, cupboards above.
  const x0 = COUNTER.x - COUNTER.w / 2;
  const x1 = COUNTER.x + COUNTER.w / 2;
  const z = COUNTER.z;
  b.slab(x0, x0 + 0.85, 0, 2.3, z - 0.32, NORTH, m.charcoal);
  b.box(0.02, 1.2, 0.03, x0 + 0.44, 1.3, z - 0.34, m.chrome, { cast: false });
  b.slab(x0 + 0.85, x1, 0.1, 0.9, z - 0.3, NORTH, m.walnut);
  b.slab(x0 + 0.85, x1, 0.9, 0.95, z - 0.34, NORTH, m.marble);
  b.slab(x0 + 0.85, x1, 0.95, 1.5, NORTH - 0.03, NORTH, m.marble, { cast: false });
  b.slab(x0 + 0.85, x1, 1.5, 2.3, z - 0.1, NORTH, m.walnut);
  b.slab(x0 + 0.95, x1 - 0.1, 1.48, 1.495, z - 0.06, z - 0.03, m.led, { cast: false, receive: false });
  b.slab(x0 + 0.9, x1 - 0.05, 0.06, 0.075, z - 0.27, z - 0.25, m.led, { cast: false, receive: false });
  for (let x = x0 + 0.85; x < x1 - 0.1; x += 0.83) b.slab(x - 0.004, x + 0.004, 0.12, 0.88, z - 0.305, z - 0.3, m.black, { cast: false });
  b.box(0.7, 0.02, 0.4, COUNTER.x + 0.4, 0.955, z + 0.02, m.chrome, { cast: false }); // sink
  b.cyl(0.03, 0.03, 0.3, COUNTER.x + 0.4, 1.1, z + 0.24, m.chrome, { tess: 8, cast: false });
  b.box(0.36, 0.34, 0.3, COUNTER.x + 2.0, 1.12, z + 0.05, m.chrome); // coffee machine
  for (let i = 0; i < 4; i++) b.cyl(0.085, 0.075, 0.09, COUNTER.x + 1.3 + i * 0.13, 0.995, z + 0.06, m.cream, { tess: 12, cast: false });
  for (let i = 0; i < 3; i++) b.cyl(0.1, 0.1, 0.22 + i * 0.05, COUNTER.x - 1.2 + i * 0.2, 1.06 + i * 0.025, z + 0.1, i % 2 ? m.cream : m.terracotta, { tess: 10 });
}

function hall(b, m, rand) {
  b.zone = 'hall';
  // A bench and a plant in the nook behind the stair.
  b.box(1.0, 0.08, 0.4, 7.9, 0.44, 4.55, m.walnut);
  for (const dx of [-0.42, 0.42]) b.box(0.05, 0.4, 0.36, 7.9 + dx, 0.2, 4.55, m.steel);
  b.box(0.7, 0.9, 0.03, 7.9, 1.75, NORTH - 0.02, m.charcoal, { cast: false });
  plant(b, m, 6.55, 0, 4.4, 0.8, rand);
}

function gym(b, m) {
  b.zone = 'gym';
  const G = L.GYM;
  // The sled lane: turf with marks every metre and a yellow line at each end.
  const ln = G.lane;
  b.floor(ln.x - ln.w / 2, ln.x + ln.w / 2, ln.z - ln.d / 2, ln.z + ln.d / 2, 0.012, m.turf);
  for (let z = ln.z - ln.d / 2 + 0.6; z < ln.z + ln.d / 2 - 0.3; z += 1) b.floor(ln.x - ln.w / 2 + 0.1, ln.x + ln.w / 2 - 0.1, z, z + 0.04, 0.014, m.cream);
  for (const z of [ln.z - ln.d / 2 + 0.1, ln.z + ln.d / 2 - 0.2]) b.floor(ln.x - ln.w / 2, ln.x + ln.w / 2, z, z + 0.1, 0.014, m.hazard);
  // The sled itself.
  const s = G.sled;
  b.box(s.w, 0.08, s.d, s.x, 0.06, s.z, m.steel);
  for (const dx of [-0.3, 0.3]) b.cyl(0.05, 0.05, 1.0, s.x + dx, 0.56, s.z + 0.35, m.steel, { tess: 8 });
  b.cyl(0.05, 0.05, 0.3, s.x, 0.25, s.z - 0.1, m.chrome, { tess: 8 });
  for (let i = 0; i < 3; i++) b.cyl(0.45, 0.45, 0.05, s.x, 0.13 + i * 0.055, s.z - 0.1, i === 1 ? m.hazard : m.rubber, { tess: 18 });

  // Rack against the back wall, with a loaded bar.
  const r = G.rack;
  const rg = b.group(r.x, 0, r.z);
  const ro = { parent: rg };
  for (const dx of [-0.6, 0.6]) {
    for (const dz of [-0.5, 0.5]) b.box(0.08, 2.4, 0.08, dx, 1.2, dz, m.steel, ro);
    b.box(0.08, 0.08, 1.08, dx, 2.36, 0, m.steel, ro);
    b.box(0.08, 0.06, 1.08, dx, 0.03, 0, m.steel, ro);
    b.box(0.1, 0.06, 0.16, dx, 1.42, -0.58, m.hazard, ro);
  }
  b.box(1.28, 0.08, 0.08, 0, 2.36, 0.5, m.steel, ro);
  b.cyl(0.035, 0.035, 1.28, 0, 2.3, -0.5, m.chrome, { parent: rg, rot: [0, 0, Math.PI / 2], tess: 8 });
  b.cyl(0.03, 0.03, 2.2, 0, 1.5, -0.6, m.chrome, { parent: rg, rot: [0, 0, Math.PI / 2], tess: 8 });
  for (const side of [-1, 1]) for (let i = 0; i < 2; i++) b.cyl(0.45 - i * 0.07, 0.45 - i * 0.07, 0.05, side * (0.82 + i * 0.06), 1.5, -0.6, i ? m.hazard : m.rubber, { parent: rg, rot: [0, 0, Math.PI / 2], tess: 18 });

  // Treadmill, facing the garden.
  const t = b.group(G.treadmill.x, 0, G.treadmill.z, Math.PI);
  const tg = { parent: t };
  b.box(0.82, 0.16, 1.9, 0, 0.12, 0, m.charcoal, tg);
  b.box(0.6, 0.012, 1.6, 0, 0.206, -0.05, m.rubber, { parent: t, cast: false });
  for (const dx of [-0.36, 0.36]) b.box(0.06, 1.1, 0.06, dx, 0.72, 0.78, m.steel, { parent: t, rot: [0.16, 0, 0] });
  b.box(0.78, 0.3, 0.08, 0, 1.32, 0.7, m.charcoal, { parent: t, rot: [-0.5, 0, 0] });
  b.box(0.4, 0.16, 0.01, 0, 1.34, 0.655, m.green, { parent: t, rot: [-0.5, 0, 0], cast: false, receive: false });

  // Rower.
  const rw = G.rower;
  b.box(0.1, 0.08, 2.2, rw.x, 0.3, rw.z, m.steel);
  for (const dz of [-1.0, 0.9]) b.box(0.5, 0.26, 0.06, rw.x, 0.13, rw.z + dz, m.steel);
  b.cyl(0.62, 0.62, 0.14, rw.x, 0.48, rw.z - 0.95, m.charcoal, { rot: [0, 0, Math.PI / 2], tess: 20 });
  b.box(0.3, 0.06, 0.3, rw.x, 0.38, rw.z + 0.3, m.rubber);
  b.box(0.22, 0.16, 0.03, rw.x, 0.95, rw.z - 0.8, m.charcoal, { rot: [0.4, 0, 0] });

  // Bench, plyo box, and a rack of dumbbells with a few kettlebells beside it.
  const bn = G.bench;
  b.box(0.32, 0.09, bn.d, bn.x, 0.45, bn.z, m.rubber);
  for (const dz of [-0.5, 0.5]) b.box(0.4, 0.4, 0.05, bn.x, 0.2, bn.z + dz, m.steel);
  b.box(G.box.w, 0.6, G.box.d, G.box.x, 0.3, G.box.z, m.oak);
  const sh = G.shelf;
  for (const [y, tilt] of [[0.4, 0.3], [0.85, 0.3]]) {
    b.box(sh.w, 0.04, 0.4, sh.x, y, sh.z, m.steel, { rot: [-tilt, 0, 0] });
    for (let i = 0; i < 5; i++) {
      const x = sh.x - sh.w / 2 + 0.2 + i * 0.33;
      const size = 0.11 + i * 0.012;
      for (const dz of [-0.1, 0.1]) b.cyl(size, size, 0.07, x, y + 0.09, sh.z + dz - 0.02, m.rubber, { rot: [Math.PI / 2 - tilt, 0, 0], tess: 8 });
      b.cyl(0.03, 0.03, 0.14, x, y + 0.09, sh.z - 0.02, m.chrome, { rot: [Math.PI / 2 - tilt, 0, 0], tess: 6 });
    }
  }
  for (const dx of [-0.8, 0.8]) b.box(0.05, 1.0, 0.4, sh.x + dx, 0.5, sh.z, m.steel);
  for (let i = 0; i < 3; i++) {
    const x = -14.4 + i * 0.36;
    b.ball(0.22 + i * 0.03, x, 0.12 + i * 0.015, 4.3, m.rubber, { seg: 8 });
    b.torus(0.15, 0.03, x, 0.27 + i * 0.03, 4.3, m.rubber, { rot: [Math.PI / 2, 0, 0], tess: 10 });
  }
  for (let i = 0; i < 2; i++) b.ball(0.34, -14.5, 0.17, 3.2 - i * 0.45, i ? m.hazard : m.rubber, { seg: 10 });
  b.box(0.06, 2.0, 1.6, L.HOUSE.x0 + 0.04, 1.3, 2.4, m.chrome, { cast: false }); // mirror
}

function patio(b, m) {
  b.zone = 'patio';
  sofa(b, m, L.PATIO_SOFA, 0.012, m.greige, [m.boucle, m.linen]);
  sofa(b, m, L.PATIO_SOFA_2, 0.012, m.greige, [m.linen]);
  fireTable(b, m, L.FIRE_TABLE, 0.012);
}

function garage(b, m, scene) {
  b.zone = 'garage';
  const { CAR, BIKE, MAKER_BENCH: W, MAKER_ISLAND: I } = L;

  // The car: an electric SUV, nose to the street.
  const c = b.group(CAR.x, 0, CAR.z, Math.PI);
  const co = { parent: c };
  b.box(1.94, 0.56, 4.56, 0, 0.66, 0, m.paint, co);
  b.box(1.9, 0.2, 4.3, 0, 0.3, 0, m.black, co);
  b.box(1.9, 0.1, 1.2, 0, 0.92, 1.66, m.paint, { parent: c, rot: [0.1, 0, 0] }); // bonnet
  b.box(1.7, 0.5, 2.3, 0, 1.2, -0.35, m.tint, co);
  b.box(1.7, 0.6, 0.06, 0, 1.2, 0.95, m.tint, { parent: c, rot: [-0.95, 0, 0] });
  b.box(1.7, 0.56, 0.06, 0, 1.18, -1.62, m.tint, { parent: c, rot: [0.6, 0, 0] });
  b.box(1.72, 0.06, 2.25, 0, 1.47, -0.4, m.paint, co);
  for (const sx of [-1, 1]) {
    for (const sz of [-1.45, 1.45]) {
      b.cyl(0.74, 0.74, 0.26, sx * 0.86, 0.37, sz, m.rubber, { parent: c, rot: [0, 0, Math.PI / 2], tess: 20 });
      b.cyl(0.46, 0.46, 0.27, sx * 0.865, 0.37, sz, m.chrome, { parent: c, rot: [0, 0, Math.PI / 2], tess: 10 });
    }
    b.box(0.5, 0.05, 0.03, sx * 0.62, 0.8, 2.285, m.white, { parent: c, cast: false, receive: false });
    b.box(0.08, 0.16, 0.1, sx * 1.0, 1.0, 0.75, m.paint, co); // mirrors
  }
  b.box(1.8, 0.035, 0.03, 0, 0.84, -2.285, m.red, { parent: c, cast: false, receive: false });
  // Charger on the wall, and the cable to the car.
  const wx = L.ROOMS.hall[1] + 0.13;
  b.box(0.1, 0.5, 0.32, wx + 0.05, 1.3, -1.0, m.cream);
  b.box(0.012, 0.3, 0.04, wx + 0.105, 1.3, -1.0, m.green, { cast: false, receive: false });
  const sag = [];
  for (let i = 0; i <= 10; i++) {
    const k = i / 10;
    sag.push([wx + 0.1 + (CAR.x - CAR.w / 2 - wx - 0.1) * k, 1.1 - 0.3 * k - 0.75 * (1 - (2 * k - 1) ** 2), -1.0 + (CAR.z + 1.2 + 1.0) * k]);
  }
  b.tube(sag, 0.022, m.black);

  // The bike: a sport bike on its stand.
  const g = b.group(BIKE.x, 0, BIKE.z, Math.PI);
  g.rotation.z = 0.1;
  const go = { parent: g };
  for (const z of [-0.7, 0.7]) {
    b.cyl(0.62, 0.62, 0.13, 0, 0.31, z, m.rubber, { parent: g, rot: [0, 0, Math.PI / 2], tess: 20 });
    b.cyl(0.4, 0.4, 0.135, 0, 0.31, z, m.steel, { parent: g, rot: [0, 0, Math.PI / 2], tess: 10 });
  }
  b.box(0.3, 0.36, 0.52, 0, 0.5, 0.05, m.charcoal, go); // engine
  b.box(0.32, 0.26, 0.56, 0, 0.86, 0.1, m.cherry, { parent: g, rot: [-0.12, 0, 0] }); // tank
  b.box(0.26, 0.09, 0.5, 0, 0.84, -0.38, m.black, { parent: g, rot: [0.2, 0, 0] }); // seat
  b.box(0.2, 0.1, 0.4, 0, 0.95, -0.72, m.cherry, { parent: g, rot: [0.35, 0, 0] }); // tail
  b.box(0.36, 0.44, 0.5, 0, 0.82, 0.58, m.cherry, { parent: g, rot: [0.5, 0, 0] }); // fairing
  b.box(0.3, 0.2, 0.03, 0, 1.1, 0.62, m.tint, { parent: g, rot: [-0.7, 0, 0] });
  for (const sx of [-0.09, 0.09]) b.cyl(0.035, 0.035, 0.7, sx, 0.62, 0.62, m.chrome, { parent: g, rot: [-0.4, 0, 0], tess: 6 });
  b.cyl(0.03, 0.03, 0.62, 0, 1.0, 0.42, m.black, { parent: g, rot: [0, 0, Math.PI / 2], tess: 6 });
  b.cyl(0.09, 0.07, 0.6, 0.16, 0.5, -0.5, m.chrome, { parent: g, rot: [1.3, 0, 0], tess: 8 });
  b.box(0.2, 0.04, 0.03, 0, 0.86, 0.84, m.white, { parent: g, cast: false, receive: false });

  // Workbench along the back wall: timber top, steel drawers, tools on a board above.
  const x0 = W.x - W.w / 2;
  b.box(W.w, 0.07, W.d, W.x, 0.92, W.z, m.oak);
  b.slab(x0 + 0.05, x0 + W.w - 0.05, 0.08, 0.88, W.z - W.d / 2 + 0.06, NORTH, m.charcoal);
  for (let x = x0 + 0.06; x < x0 + W.w - 0.1; x += 0.97) for (const y of [0.3, 0.52, 0.74]) b.box(0.5, 0.02, 0.02, x + 0.48, y, W.z - W.d / 2 + 0.05, m.chrome, { cast: false });
  b.slab(x0 + 0.1, x0 + W.w - 0.1, 0.89, 0.9, W.z - W.d / 2 + 0.02, W.z - W.d / 2 + 0.04, m.led, { cast: false, receive: false });
  b.slab(x0, x0 + 1.9, 1.2, 2.5, NORTH - 0.04, NORTH, m.black, { cast: false });
  b.slab(W.x + 1.5, W.x + 2.9, 1.2, 2.5, NORTH - 0.04, NORTH, m.black, { cast: false });
  const tools = [m.chrome, m.cherry, m.hazard, m.chrome, m.steel, m.cherry];
  for (let i = 0; i < 6; i++) {
    b.box(0.05, 0.3 + (i % 3) * 0.1, 0.03, x0 + 0.25 + i * 0.28, 1.9 - (i % 2) * 0.3, NORTH - 0.06, tools[i], { cast: false });
    b.box(0.05, 0.26 + (i % 2) * 0.12, 0.03, W.x + 1.7 + i * 0.2, 1.95 - (i % 3) * 0.2, NORTH - 0.06, tools[(i + 2) % 6], { cast: false });
  }
  // The board on the wall, and a printer and a vice on the bench.
  b.box(2.86, 1.5, 0.06, W.x, 1.95, NORTH - 0.04, m.black);
  screen(b, scene, 'garage-screen', T.garageScreen(scene), 2.76, 1.38, W.x, 1.95, NORTH - 0.075, undefined, 0.95);
  b.box(0.5, 0.56, 0.5, W.x - 2.2, 1.24, W.z, m.charcoal);
  b.box(0.36, 0.3, 0.02, W.x - 2.2, 1.26, W.z - 0.25, m.shade, { cast: false, receive: false });
  b.box(0.24, 0.16, 0.2, W.x + 2.3, 1.04, W.z - 0.1, m.steel);

  // Island bench with two stools, and a rolling tool chest.
  b.box(I.w, 0.07, I.d, I.x, 0.92, I.z, m.oak);
  b.box(I.w - 0.3, 0.84, I.d - 0.3, I.x, 0.46, I.z + 0.05, m.charcoal);
  b.box(0.42, 0.02, 0.3, I.x - 0.5, 0.965, I.z, m.chrome, { cast: false }); // laptop
  screen(b, scene, 'laptop', T.codeScreen(scene, 4), 0.42, 0.27, I.x - 0.5, 1.1, I.z + 0.16, [-0.25, 0, 0], 0.9);
  for (const s of L.STOOLS.filter((s) => s.label === 'the maker bench')) stool(b, m, s.x, s.z);
  b.box(0.8, 0.9, 0.5, 14.5, 0.5, 1.2, m.cherry);
  for (const y of [0.3, 0.5, 0.7]) b.box(0.03, 0.02, 0.4, 14.08, y, 1.2, m.chrome, { cast: false });
  // Shelving with crates on the east wall.
  for (const y of [0.5, 1.2, 1.9]) b.box(0.5, 0.04, 2.4, 14.72, y, 3.2, m.steel);
  for (let i = 0; i < 6; i++) b.box(0.4, 0.34, 0.5, 14.72, 0.7 + Math.floor(i / 2) * 0.7, 2.6 + (i % 2) * 1.0, i % 3 ? m.charcoal : m.oak);
}

function bedroom(b, m, scene, rand) {
  b.zone = 'bedroom';
  const { BED, BED_BENCH: BB } = L;
  b.floor(BED.x - 2.4, BED.x + 2.4, 0.9, 4.4, Y1 + 0.014, m.rug);
  // Bed: a low walnut platform that seems to float on its light.
  b.box(BED.w + 0.3, 0.2, BED.d + 0.1, BED.x, Y1 + 0.26, BED.z, m.walnut);
  b.box(BED.w - 0.3, 0.16, BED.d - 0.4, BED.x, Y1 + 0.08, BED.z, m.black, { cast: false });
  b.box(BED.w + 0.1, 0.012, 0.02, BED.x, Y1 + 0.15, BED.z - BED.d / 2 - 0.03, m.led, { cast: false, receive: false });
  b.box(BED.w, 0.24, BED.d - 0.2, BED.x, Y1 + 0.48, BED.z, m.cream);
  b.box(BED.w + 0.04, 0.1, BED.d - 1.0, BED.x, Y1 + 0.62, BED.z - 0.42, m.linen);
  b.box(BED.w + 0.06, 0.05, 0.7, BED.x, Y1 + 0.68, BED.z - 0.85, m.greige, { cast: false });
  for (const dx of [-0.55, 0.55]) {
    b.box(0.8, 0.16, 0.46, BED.x + dx, Y1 + 0.7, BED.z + 0.82, m.cream, { rot: [0.25, 0, 0] });
    b.box(0.6, 0.14, 0.36, BED.x + dx * 0.95, Y1 + 0.74, BED.z + 0.56, m.greige, { rot: [0.35, 0, 0] });
  }
  b.box(BED.w + 0.9, 1.0, 0.1, BED.x, Y1 + 0.9, NORTH - 0.06, m.greige);
  // Nightstands and their lamps.
  for (const dx of [-1.6, 1.6]) {
    b.box(0.56, 0.4, 0.5, BED.x + dx, Y1 + 0.3, 4.62, m.walnut);
    b.box(0.5, 0.012, 0.02, BED.x + dx, Y1 + 0.085, 4.38, m.led, { cast: false, receive: false });
    tableLamp(b, m, BED.x + dx, Y1 + 0.5, 4.62);
  }
  b.box(BB.w, 0.14, BB.d, BB.x, Y1 + 0.4, BB.z, m.boucle);
  for (const dx of [-BB.w / 2 + 0.1, BB.w / 2 - 0.1]) b.box(0.05, 0.34, BB.d - 0.1, BB.x + dx, Y1 + 0.17, BB.z, m.steel);
  // The painting over the bed.
  b.box(2.7, 1.3, 0.05, BED.x, Y1 + 2.2, NORTH - 0.03, m.black);
  b.plane(2.6, 1.2, BED.x, Y1 + 2.2, NORTH - 0.06, m.pbr('painting', { tex: T.painting(scene), rough: 0.85, env: 0.2 }));
  b.box(2.5, 0.02, 0.03, BED.x, Y1 + 2.9, NORTH - 0.1, m.led, { cast: false, receive: false });
  // Reading corner by the glass.
  armchair(b, m, L.BED_CHAIR, Y1, m.leather);
  floorLamp(b, m, L.BED_CHAIR.x - 0.7, Y1, L.BED_CHAIR.z - 0.9);
  b.cyl(0.5, 0.5, 0.04, L.BED_CHAIR.x + 0.95, Y1 + 0.46, L.BED_CHAIR.z - 0.3, m.walnut, { tess: 20 });
  b.cyl(0.05, 0.3, 0.44, L.BED_CHAIR.x + 0.95, Y1 + 0.22, L.BED_CHAIR.z - 0.3, m.steel, { tess: 12 });
  plant(b, m, -14.2, Y1, 4.2, 0.9, rand);
  // Wardrobe along the east wall.
  b.slab(-8.3, -7.62, Y1, Y1 + 2.5, 1.2, 4.9, m.walnut);
  for (const z of [2.1, 3.05, 4.0]) b.slab(-8.31, -8.3, Y1 + 0.05, Y1 + 2.45, z - 0.005, z + 0.005, m.black, { cast: false });
}

function study(b, m, scene, rand, extras) {
  b.zone = 'study';
  const { DESK, STUDY_SHELF: S } = L;
  b.floor(DESK.x - 2.6, DESK.x + 2.6, -0.2, 3.9, Y1 + 0.014, m.rug);
  // Desk: a thick walnut top on two slab ends.
  b.box(DESK.w, 0.07, DESK.d, DESK.x, Y1 + 0.76, DESK.z, m.walnut);
  for (const dx of [-DESK.w / 2 + 0.12, DESK.w / 2 - 0.12]) b.box(0.08, 0.73, DESK.d - 0.1, DESK.x + dx, Y1 + 0.365, DESK.z, m.charcoal);
  b.box(DESK.w - 0.3, 0.4, 0.03, DESK.x, Y1 + 0.5, DESK.z + DESK.d / 2 - 0.08, m.charcoal, { cast: false });
  b.box(DESK.w - 0.4, 0.012, 0.02, DESK.x, Y1 + 0.715, DESK.z - DESK.d / 2 + 0.05, m.led, { cast: false, receive: false });
  // Three screens in an arc, facing whoever sits at the desk (and the camera).
  [-1, 0, 1].forEach((k) => {
    const g = b.group(DESK.x + k * 0.86, Y1 + 0.8, DESK.z + 0.32 - Math.abs(k) * 0.14, k * -0.32);
    b.box(0.86, 0.5, 0.03, 0, 0.36, 0.02, m.black, { parent: g });
    b.plane(0.82, 0.46, 0, 0.36, 0.003, unlit(scene, `code${k}`, T.codeScreen(scene, k + 1), 0.95), { parent: g, receive: false });
    b.box(0.05, 0.14, 0.05, 0, 0.07, 0.06, m.black, { parent: g });
    b.box(0.26, 0.012, 0.18, 0, 0.006, 0.06, m.black, { parent: g, cast: false });
  });
  b.box(0.46, 0.02, 0.15, DESK.x, Y1 + 0.805, DESK.z - 0.2, m.black, { cast: false });
  b.box(0.07, 0.025, 0.11, DESK.x + 0.4, Y1 + 0.807, DESK.z - 0.2, m.black, { cast: false });
  b.cyl(0.085, 0.075, 0.09, DESK.x - 0.6, Y1 + 0.84, DESK.z - 0.25, m.cream, { tess: 12, cast: false });
  tableLamp(b, m, DESK.x + 1.3, Y1 + 0.795, DESK.z - 0.2);
  b.box(0.3, 0.03, 0.22, DESK.x - 1.25, Y1 + 0.81, DESK.z - 0.15, m.terracotta, { rot: [0, 0.2, 0], cast: false });

  // Task chair, and two for visitors.
  const c = b.group(L.DESK_CHAIR.x, Y1, L.DESK_CHAIR.z, L.DESK_CHAIR.yaw);
  const co = { parent: c };
  b.box(0.5, 0.09, 0.48, 0, 0.5, 0, m.black, co);
  b.box(0.46, 0.6, 0.07, 0, 0.92, -0.25, m.black, { parent: c, rot: [-0.1, 0, 0] });
  b.cyl(0.05, 0.05, 0.42, 0, 0.26, 0, m.chrome, { parent: c, tess: 8 });
  b.cyl(0.56, 0.56, 0.03, 0, 0.04, 0, m.steel, { parent: c, tess: 5 });
  for (const g of L.GUEST_CHAIRS) armchair(b, m, g, Y1, m.leather);

  // The wall of books.
  const runs = shelving(b, m, S, Y1, TOP - Y1 - 0.25, 5, 5, m.led);
  const mesh = books(scene, rand, runs);
  mesh.material = m.books;
  mesh.metadata = { zone: 'study' };
  extras.push(mesh);

  // Telescope at the window.
  const { x, z } = L.TELESCOPE;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.cyl(0.02, 0.03, 1.25, x + Math.cos(a) * 0.2, Y1 + 0.6, z + Math.sin(a) * 0.2, m.steel, { rot: [Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32], tess: 6 });
  }
  b.cyl(0.13, 0.11, 0.95, x, Y1 + 1.42, z - 0.12, m.cream, { rot: [1.05, 0, 0], tess: 14 });
  b.cyl(0.04, 0.04, 0.14, x, Y1 + 1.16, z + 0.36, m.black, { rot: [1.05 + 1.2, 0, 0], tess: 8 });
}

function landing(b, m, rand) {
  b.zone = 'landing';
  const S = L.HALL_SOFA;
  sofa(b, m, S, Y1, m.linen, [m.terracotta, m.boucle]);
  b.floor(S.x - 2.1, S.x + 2.1, 1.9, 4.5, Y1 + 0.014, m.rug);
  b.cyl(0.9, 0.9, 0.05, S.x, Y1 + 0.4, S.z - 1.4, m.walnut, { tess: 24 });
  b.cyl(0.5, 0.6, 0.38, S.x, Y1 + 0.19, S.z - 1.4, m.charcoal, { tess: 16 });
  b.box(0.3, 0.035, 0.22, S.x + 0.1, Y1 + 0.445, S.z - 1.4, m.cream, { rot: [0, 0.4, 0], cast: false });
  floorLamp(b, m, S.x + 2.2, Y1, S.z + 0.2);
  plant(b, m, 0.2, Y1, -4.3, 0.9, rand);
  // Prints on the wall above the sofa.
  for (const [dx, w, tint] of [[-1.0, 0.9, m.terracotta], [0.15, 1.2, m.greige], [1.3, 0.7, m.mustard]]) {
    b.box(w + 0.08, 1.0, 0.04, S.x + dx, Y1 + 2.0, NORTH - 0.03, m.black, { cast: false });
    b.box(w, 0.92, 0.02, S.x + dx, Y1 + 2.0, NORTH - 0.05, m.cream, { cast: false });
    b.cyl(0.36, 0.36, 0.01, S.x + dx, Y1 + 2.05, NORTH - 0.062, tint, { rot: [Math.PI / 2, 0, 0], tess: 20, cast: false });
  }
}

function terrace(b, m, rand) {
  b.zone = 'terrace';
  const S = L.TERRACE_SOFA;
  sofa(b, m, S, Y1, m.greige, [m.boucle, m.terracotta, m.linen]);
  fireTable(b, m, L.TERRACE_FIRE, Y1);
  for (const c of L.TERRACE_CHAIRS) armchair(b, m, c, Y1, m.greige);
  // Umbrella, with a small table under it.
  const { x, z } = L.UMBRELLA;
  b.cyl(0.5, 0.5, 0.06, x, Y1 + 0.03, z, m.concreteDark, { tess: 16 });
  b.cyl(0.05, 0.05, 2.5, x, Y1 + 1.25, z, m.steel, { tess: 8 });
  b.cyl(0.1, 3.2, 0.5, x, Y1 + 2.6, z, m.boucle, { tess: 8 });
  b.cyl(0.7, 0.7, 0.04, x - 1.1, Y1 + 0.72, z + 0.2, m.walnut, { tess: 20 });
  b.cyl(0.05, 0.36, 0.7, x - 1.1, Y1 + 0.35, z + 0.2, m.steel, { tess: 12 });
  for (const [px, pz] of [[14.2, 4.2], [9.2, 4.3]]) plant(b, m, px, Y1, pz, 1.0, rand);
  // A strip of light along the foot of the back rail.
  b.box(5.8, 0.02, 0.03, 11.8, Y1 + 0.07, L.HOUSE.z1 + 0.04, m.led, { cast: false, receive: false });
}

/** Furnish the whole house. Returns the few meshes that are not merged by the builder. */
export function furnish(b, m, scene) {
  const rand = T.rng(131);
  const extras = [];
  living(b, m, scene, rand, extras);
  kitchen(b, m, rand);
  hall(b, m, rand);
  gym(b, m);
  patio(b, m);
  garage(b, m, scene);
  bedroom(b, m, scene, rand);
  study(b, m, scene, rand, extras);
  landing(b, m, rand);
  terrace(b, m, rand);
  b.zone = 'shell';
  return extras;
}
