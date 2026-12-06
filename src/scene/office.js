// Builds the office: shell, windows, furniture, lamps and light.
// Static geometry is merged per material at the end so the whole room is a
// few dozen draw calls rather than several hundred.

import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import { Constants } from '@babylonjs/core/Engines/constants';

import * as L from './layout.js';
import * as T from './textures.js';

const hex = (h) => Color3.FromHexString(h).toLinearSpace();
// Emissive lamp surfaces are kept deliberately orange and below clipping: pushed
// harder, the tone mapper drags them towards a sickly yellow.
const LAMP_GLOW = new Color3(1, 0.66, 0.37);
const LAMP = new Color3(1, 0.8, 0.58); // the light they throw is a softer tungsten

export const MAX_LIGHTS = 8;

// Things hung on the south wall. They fade out when the camera backs out through it.
const SOUTH = 'south';

/** Collects static meshes and merges them per material once the room is built. */
class Builder {
  constructor(scene) {
    this.scene = scene;
    this.statics = [];
    this.nodes = [];
    this.n = 0;
  }

  group(x, y, z, yaw = 0) {
    const node = new TransformNode(`g${this.n++}`, this.scene);
    node.position.set(x, y, z);
    node.rotation.y = yaw;
    this.nodes.push(node);
    return node;
  }

  add(mesh, material, x, y, z, o = {}) {
    mesh.position.set(x, y, z);
    if (o.rot) mesh.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    if (o.parent) mesh.parent = o.parent;
    mesh.material = material;
    this.statics.push({ mesh, cast: o.cast ?? true, receive: o.receive ?? true, tag: o.tag ?? '' });
    return mesh;
  }

  box(w, h, d, x, y, z, material, o) {
    return this.add(CreateBox(`b${this.n++}`, { width: w, height: h, depth: d }, this.scene), material, x, y, z, o);
  }

  cyl(dTop, dBottom, h, x, y, z, material, o = {}) {
    const mesh = CreateCylinder(
      `c${this.n++}`,
      { diameterTop: dTop, diameterBottom: dBottom, height: h, tessellation: o.tess ?? 24 },
      this.scene,
    );
    return this.add(mesh, material, x, y, z, o);
  }

  ball(d, x, y, z, material, o = {}) {
    const mesh = CreateSphere(`s${this.n++}`, { diameter: d, segments: o.seg ?? 12 }, this.scene);
    if (o.scale) mesh.scaling.set(o.scale[0], o.scale[1], o.scale[2]);
    return this.add(mesh, material, x, y, z, o);
  }

  /** A wall-sized plane whose texture repeats every `tile` metres. */
  plane(w, h, x, y, z, material, o = {}) {
    const mesh = CreatePlane(`p${this.n++}`, { width: w, height: h }, this.scene);
    if (o.tile) scaleUVs(mesh, w / o.tile[0], h / o.tile[1]);
    return this.add(mesh, material, x, y, z, o);
  }

  finalize(shadow) {
    const groups = new Map();
    const tagged = {};
    for (const s of this.statics) {
      const key = `${s.mesh.material.uniqueId}|${s.cast}|${s.receive}|${s.tag}`;
      if (!groups.has(key)) groups.set(key, { ...s, meshes: [] });
      groups.get(key).meshes.push(s.mesh);
    }
    for (const g of groups.values()) {
      const material = g.meshes[0].material;
      const merged = g.meshes.length > 1 ? Mesh.MergeMeshes(g.meshes, true, true) : g.meshes[0];
      merged.material = material;
      merged.receiveShadows = g.receive;
      merged.isPickable = false;
      if (g.cast) shadow.addShadowCaster(merged);
      merged.freezeWorldMatrix();
      merged.doNotSyncBoundingInfo = true;
      if (g.tag) (tagged[g.tag] ??= []).push(merged);
    }
    for (const node of this.nodes) node.dispose();
    return tagged;
  }
}

function scaleUVs(mesh, su, sv) {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] *= su;
    uvs[i + 1] *= sv;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

function makeMaterials(scene) {
  const pbr = (name, o = {}) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = o.color ? hex(o.color) : Color3.White();
    if (o.tex) m.albedoTexture = o.tex;
    m.roughness = o.rough ?? 0.8;
    m.metallic = o.metal ?? 0;
    if (o.emissive) {
      m.emissiveColor = o.emissive;
      m.emissiveIntensity = o.glow ?? 1;
    }
    m.maxSimultaneousLights = MAX_LIGHTS;
    m.environmentIntensity = o.env ?? 0.55;
    return m;
  };
  const glow = (name, color, level) => {
    const m = new StandardMaterial(name, scene);
    m.disableLighting = true;
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveColor = color.scale(level);
    return m;
  };

  return {
    pbr,
    glow,
    floor: pbr('floor', { tex: T.woodFloor(scene), rough: 0.38, env: 0.9 }),
    brick: pbr('brick', { tex: T.brick(scene), rough: 0.92, env: 0.3 }),
    slats: pbr('slats', { tex: T.slats(scene), rough: 0.6, env: 0.4 }),
    plaster: pbr('plaster', { tex: T.plaster(scene), rough: 0.95, env: 0.35 }),
    rug: pbr('rug', { tex: T.rug(scene), rough: 1, env: 0.15 }),
    ceiling: pbr('ceiling', { color: '#33241a', rough: 0.95, env: 0.2 }),
    beam: pbr('beam', { color: '#5a3a22', rough: 0.75 }),
    walnut: pbr('walnut', { color: '#6b4226', rough: 0.5, env: 0.7 }),
    oak: pbr('oak', { color: '#b98a55', rough: 0.55, env: 0.6 }),
    steel: pbr('steel', { color: '#1b1a1a', rough: 0.45, metal: 0.85, env: 0.9 }),
    chrome: pbr('chrome', { color: '#d8d2c8', rough: 0.22, metal: 1, env: 1.2 }),
    brass: pbr('brass', { color: '#c9964a', rough: 0.3, metal: 1, env: 1.2 }),
    velvet: pbr('velvet', { color: '#3d6f6a', rough: 0.85, env: 0.35 }),
    leather: pbr('leather', { color: '#9c5a2c', rough: 0.5, env: 0.6 }),
    mustard: pbr('mustard', { color: '#d59a32', rough: 0.9, env: 0.3 }),
    terracotta: pbr('terracotta', { color: '#b5553a', rough: 0.85, env: 0.3 }),
    cream: pbr('cream', { color: '#efe2cc', rough: 0.6, env: 0.5 }),
    charcoal: pbr('charcoal', { color: '#262422', rough: 0.7, env: 0.4 }),
    forest: pbr('forest', { color: '#2f5148', rough: 0.65, env: 0.4 }),
    leaf: pbr('leaf', { color: '#3f6b3a', rough: 0.7, env: 0.4 }),
    leafDark: pbr('leafDark', { color: '#27492c', rough: 0.7, env: 0.4 }),
    soil: pbr('soil', { color: '#2a1d14', rough: 1, env: 0.1 }),
    books: pbr('books', { rough: 0.8, env: 0.3 }),
    bulb: glow('bulb', new Color3(1, 0.62, 0.32), 2.6),
    shade: glow('shade', LAMP_GLOW, 1.2),
  };
}

// ---------------------------------------------------------------- shell ---

function buildShell(b, m) {
  const { w, d, h } = L.ROOM;
  const hx = L.HALF.x;
  const hz = L.HALF.z;

  // Floor: planks run east-west, one texture tile covers 3 m.
  const floor = CreatePlane('floor', { width: w, height: d }, b.scene);
  scaleUVs(floor, w / 3, d / 3);
  floor.rotation.x = Math.PI / 2;
  floor.material = m.floor;
  floor.receiveShadows = true;
  floor.freezeWorldMatrix();
  floor.metadata = { floor: true };

  b.plane(w, h, 0, h / 2, hz, m.slats, { tile: [1.6, 1.6], cast: false });
  b.plane(d, h, hx, h / 2, 0, m.brick, { tile: [1.5, 1.5], rot: [0, Math.PI / 2, 0], cast: false });
  b.plane(w, h, 0, h / 2, -hz, m.plaster, { tile: [2.5, 2.5], rot: [0, Math.PI, 0], cast: false });
  // Solid backing behind the monitor wall: the sun sits a little north of west and
  // would otherwise slip past the wall plane and light up the north-east corner.
  b.box(w + 0.8, h + 0.3, 0.3, 0, (h + 0.3) / 2, hz + 0.17, m.ceiling);
  // The south side is the open "fourth wall" of the set: its plane only draws from
  // inside, so the camera can pull back through it. Give the cut edge a lip.
  b.box(w + 0.6, 0.5, 0.3, 0, -0.26, -hz - 0.15, m.charcoal, { cast: false });

  // West wall is real geometry: it has to cast the window-shaped shadows.
  const t = 0.3;
  const wx = -hx - t / 2;
  const { spans, y0, y1 } = L.WINDOWS;
  const edges = [-hz - 0.3, ...spans.flat(), hz + 0.3];
  for (let i = 0; i < edges.length; i += 2) {
    const z0 = edges[i];
    const z1 = edges[i + 1];
    b.box(t, h + 0.3, z1 - z0, wx, (h + 0.3) / 2, (z0 + z1) / 2, m.plaster);
  }
  for (const [z0, z1] of spans) {
    const zc = (z0 + z1) / 2;
    const zw = z1 - z0;
    b.box(t, y0, zw, wx, y0 / 2, zc, m.plaster);
    b.box(t, h + 0.3 - y1, zw, wx, (y1 + h + 0.3) / 2, zc, m.plaster);
    b.box(0.5, 0.05, zw + 0.1, -hx + 0.1, y0 + 0.025, zc, m.walnut); // sill
    // Steel grid: 3 columns by 4 rows of panes.
    const fx = -hx - 0.1;
    const bar = 0.05;
    for (let c = 0; c <= 3; c++) b.box(0.07, y1 - y0, bar, fx, (y0 + y1) / 2, z0 + (zw * c) / 3, m.steel);
    for (let r = 0; r <= 4; r++) b.box(0.07, bar, zw, fx, y0 + ((y1 - y0) * r) / 4, zc, m.steel);
  }

  // Ceiling slab (casts: without it the low sun would light the far wall) and beams.
  b.box(w + 0.8, 0.3, d + 0.8, 0, h + 0.15, 0, m.ceiling);
  for (const z of [-3.4, -1.15, 1.15, 3.4]) b.box(w, 0.26, 0.2, 0, h - 0.13, z, m.beam, { cast: false });

  // Baseboards.
  b.box(w, 0.12, 0.03, 0, 0.06, hz - 0.015, m.charcoal, { cast: false });
  b.box(w, 0.12, 0.03, 0, 0.06, -hz + 0.015, m.charcoal, { cast: false, tag: SOUTH });
  b.box(0.03, 0.12, d, hx - 0.015, 0.06, 0, m.charcoal, { cast: false });

  // The view: an unlit sunset painted on a big card outside the windows.
  const sky = CreatePlane('sky', { width: 30, height: 15 }, b.scene);
  sky.position.set(-hx - 7, 4.6, 0.6);
  sky.rotation.y = -Math.PI / 2;
  const skyMat = new StandardMaterial('sky', b.scene);
  skyMat.disableLighting = true;
  skyMat.diffuseColor = Color3.Black();
  skyMat.specularColor = Color3.Black();
  skyMat.emissiveTexture = T.sunsetBackdrop(b.scene);
  skyMat.emissiveTexture.level = 1.35;
  sky.material = skyMat;
  sky.isPickable = false;
  sky.freezeWorldMatrix();
  // Black flats, like the wings of a stage: from outside the open south side they
  // hide the sky card, which would otherwise show beside and above the west wall.
  const black = new StandardMaterial('flat', b.scene);
  black.disableLighting = true;
  black.diffuseColor = Color3.Black();
  black.specularColor = Color3.Black();
  for (const [z0, z1, fy0, fy1] of [[-hz - 9, -hz - 0.3, -4, 12.5], [-hz - 0.3, hz + 0.6, h + 0.3, 12.5]]) {
    const flat = CreateBox('flat', { width: 0.1, height: fy1 - fy0, depth: z1 - z0 }, b.scene);
    flat.position.set(-hx - 0.36, (fy0 + fy1) / 2, (z0 + z1) / 2);
    flat.material = black;
    flat.isPickable = false;
    flat.freezeWorldMatrix();
  }

  // Door and a pair of framed prints on the south wall.
  b.box(1.3, 2.34, 0.06, 0, 1.17, -hz + 0.03, m.charcoal, { cast: false, tag: SOUTH });
  b.box(1.1, 2.2, 0.08, 0, 1.1, -hz + 0.05, m.walnut, { cast: false, tag: SOUTH });
  b.ball(0.07, 0.42, 1.05, -hz + 0.13, m.brass, { cast: false, tag: SOUTH });
  const prints = [
    [-2.0, 2.05, 0.9, 1.2, ['#e9d9bd', '#c9793e', '#2c4a47']],
    [-3.1, 2.25, 0.7, 0.9, ['#2c3a3d', '#e2a25c', '#efe2cc']],
  ];
  prints.forEach(([x, y, pw, ph, palette], i) => {
    b.box(pw + 0.08, ph + 0.08, 0.04, x, y, -hz + 0.03, m.charcoal, { cast: false, tag: SOUTH });
    const art = m.pbr(`print${i}`, { tex: printTexture(b.scene, i, palette), rough: 0.9, env: 0.2 });
    b.plane(pw, ph, x, y, -hz + 0.055, art, { rot: [0, Math.PI, 0], cast: false, tag: SOUTH });
  });
}

function printTexture(scene, seed, [bg, a, c]) {
  const tex = new DynamicTexture(`tex-print${seed}`, { width: 256, height: 340 }, scene, true);
  const ctx = tex.getContext();
  const rand = T.rng(90 + seed);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 340);
  ctx.fillStyle = a;
  ctx.beginPath();
  ctx.arc(128 + (rand() - 0.5) * 60, 130, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(0, 340);
  ctx.bezierCurveTo(60, 200 + rand() * 40, 180, 300, 256, 210 + rand() * 40);
  ctx.lineTo(256, 340);
  ctx.closePath();
  ctx.fill();
  tex.update(true);
  return tex;
}

// ------------------------------------------------------------ furniture ---

function buildLounge(b, m) {
  // Rug, a hair above the floor.
  const { RUG, SOFA, COFFEE_TABLE } = L;
  b.plane(RUG.w, RUG.d, RUG.x, 0.012, RUG.z, m.rug, { rot: [Math.PI / 2, 0, 0], cast: false });

  // Sofa, facing the monitor.
  const s = b.group(SOFA.x, 0, SOFA.z);
  const o = { parent: s };
  b.box(SOFA.w, 0.26, SOFA.d, 0, 0.25, 0, m.velvet, o);
  b.box(SOFA.w, 0.62, 0.24, 0, 0.62, -SOFA.d / 2 + 0.12, m.velvet, o);
  for (const side of [-1, 1]) b.box(0.22, 0.34, SOFA.d, side * (SOFA.w / 2 - 0.11), 0.55, 0, m.velvet, o);
  for (const x of [-0.89, 0, 0.89]) {
    b.box(0.86, 0.15, 0.7, x, 0.445, 0.1, m.velvet, o);
    b.box(0.86, 0.42, 0.16, x, 0.72, -0.2, m.velvet, { parent: s, rot: [-0.14, 0, 0] });
  }
  b.box(0.42, 0.42, 0.12, -1.12, 0.74, -0.06, m.mustard, { parent: s, rot: [-0.3, 0.25, 0.1] });
  b.box(0.38, 0.38, 0.12, 1.14, 0.72, -0.06, m.terracotta, { parent: s, rot: [-0.3, -0.3, -0.12] });
  for (const x of [-1.4, 1.4]) for (const z of [-0.38, 0.38]) b.cyl(0.05, 0.035, 0.12, x, 0.06, z, m.brass, { parent: s, tess: 10 });

  // Coffee table with the usual clutter.
  const t = b.group(COFFEE_TABLE.x, 0, COFFEE_TABLE.z);
  const to = { parent: t };
  b.box(COFFEE_TABLE.w, 0.05, COFFEE_TABLE.d, 0, 0.4, 0, m.walnut, to);
  b.box(COFFEE_TABLE.w - 0.2, 0.03, COFFEE_TABLE.d - 0.16, 0, 0.16, 0, m.walnut, to);
  for (const x of [-0.68, 0.68]) for (const z of [-0.3, 0.3]) b.box(0.035, 0.38, 0.035, x, 0.19, z, m.steel, to);
  b.box(0.3, 0.035, 0.22, -0.4, 0.443, 0.05, m.terracotta, { parent: t, rot: [0, 0.2, 0] });
  b.box(0.27, 0.03, 0.2, -0.4, 0.475, 0.05, m.cream, { parent: t, rot: [0, -0.1, 0] });
  mug(b, m, 0.3, 0.425, -0.12, t);
  mug(b, m, 0.48, 0.425, 0.14, t);

  // Leather armchairs angled in towards the screen.
  for (const a of L.ARMCHAIRS) {
    const g = b.group(a.x, 0, a.z, a.yaw);
    const go = { parent: g };
    b.box(0.86, 0.22, 0.8, 0, 0.3, 0, m.leather, go);
    b.box(0.66, 0.14, 0.62, 0, 0.44, 0.06, m.leather, go);
    b.box(0.86, 0.6, 0.18, 0, 0.66, -0.33, m.leather, { parent: g, rot: [-0.12, 0, 0] });
    for (const side of [-1, 1]) b.box(0.12, 0.3, 0.74, side * 0.38, 0.52, 0.02, m.leather, go);
    for (const x of [-0.36, 0.36]) for (const z of [-0.32, 0.32]) b.cyl(0.04, 0.03, 0.2, x, 0.1, z, m.walnut, { parent: g, tess: 10 });
  }

  // Arc floor lamp at the end of the sofa.
  const { x, z } = L.FLOOR_LAMP;
  b.cyl(0.34, 0.34, 0.03, x, 0.015, z, m.brass);
  b.cyl(0.028, 0.028, 1.5, x, 0.76, z, m.brass, { tess: 10 });
  b.cyl(0.3, 0.42, 0.36, x, 1.62, z, m.shade, { cast: false });
}

function mug(b, m, x, y, z, parent) {
  b.cyl(0.085, 0.075, 0.09, x, y + 0.045, z, m.cream, { parent, tess: 14 });
}

function buildMediaWall(b, m) {
  const z = L.HALF.z - 0.27;
  b.box(6.9, 0.46, 0.5, 0, 0.27, z, m.walnut);
  b.box(6.94, 0.03, 0.54, 0, 0.515, z, m.walnut);
  for (const x of [-3.2, 3.2]) b.box(0.05, 0.04, 0.4, x, 0.02, z, m.steel);
  b.box(2.6, 0.09, 0.12, 0, 0.575, z - 0.12, m.charcoal); // soundbar
  b.box(0.3, 0.035, 0.22, -2.6, 0.548, z - 0.05, m.cream);
  b.box(0.26, 0.03, 0.2, -2.6, 0.58, z - 0.05, m.terracotta, { rot: [0, 0.25, 0] });
  b.cyl(0.16, 0.12, 0.2, 2.7, 0.63, z - 0.04, m.cream, { tess: 16 });
  b.ball(0.3, 2.7, 0.83, z - 0.04, m.leaf, { scale: [1, 0.8, 1], seg: 8 });
}

function buildWorkbench(b, m, scene) {
  const { BENCH, DESK_Z } = L;
  b.box(BENCH.w, 0.06, BENCH.d, BENCH.x, 0.77, BENCH.z, m.oak);
  for (const z of [BENCH.z - BENCH.d / 2 + 0.1, BENCH.z, BENCH.z + BENCH.d / 2 - 0.1]) {
    b.box(BENCH.w - 0.16, 0.04, 0.05, BENCH.x, 0.72, z, m.steel);
    for (const x of [BENCH.x - BENCH.w / 2 + 0.1, BENCH.x + BENCH.w / 2 - 0.1]) b.box(0.05, 0.72, 0.05, x, 0.36, z, m.steel);
  }

  const screenMat = new StandardMaterial('desk-screen', scene);
  screenMat.disableLighting = true;
  screenMat.diffuseColor = Color3.Black();
  screenMat.specularColor = Color3.Black();
  screenMat.emissiveTexture = codeTexture(scene);

  for (const z of DESK_Z) {
    // Display, facing west towards whoever sits at the desk.
    b.box(0.03, 0.4, 0.68, 6.52, 1.16, z, m.charcoal);
    b.plane(0.64, 0.36, 6.5, 1.16, z, screenMat, { rot: [0, Math.PI / 2, 0], cast: false, receive: false });
    b.box(0.05, 0.2, 0.06, 6.56, 0.9, z, m.charcoal);
    b.box(0.2, 0.015, 0.26, 6.54, 0.808, z, m.charcoal);
    b.box(0.14, 0.02, 0.42, 6.02, 0.81, z, m.charcoal); // keyboard
    mug(b, m, 6.0, 0.8, z + 0.42, null);
    // Task chair.
    const c = b.group(4.98, 0, z, Math.PI / 2);
    const co = { parent: c };
    b.box(0.46, 0.07, 0.44, 0, 0.46, 0, m.forest, co);
    b.box(0.44, 0.4, 0.06, 0, 0.78, -0.22, m.forest, { parent: c, rot: [-0.1, 0, 0] });
    b.cyl(0.05, 0.05, 0.4, 0, 0.24, 0, m.steel, { parent: c, tess: 10 });
    b.cyl(0.5, 0.5, 0.03, 0, 0.03, 0, m.steel, { parent: c, tess: 5 });
    // Pendant above each station.
    pendant(b, m, 5.9, 2.75, z, 0.4);
  }

  // Neon on the brick.
  const neon = new StandardMaterial('neon', scene);
  neon.disableLighting = true;
  neon.diffuseColor = Color3.Black();
  neon.specularColor = Color3.Black();
  neon.emissiveTexture = T.neonSign(scene, 'stay a while');
  neon.emissiveTexture.level = 1.25;
  neon.opacityTexture = neon.emissiveTexture;
  const sign = CreatePlane('neon', { width: 3.4, height: 0.85 }, scene);
  sign.position.set(L.HALF.x - 0.03, 3.25, -0.1);
  sign.rotation.y = Math.PI / 2;
  sign.material = neon;
  sign.isPickable = false;
  sign.freezeWorldMatrix();
}

function codeTexture(scene) {
  const tex = new DynamicTexture('tex-code', { width: 256, height: 144 }, scene, true);
  const ctx = tex.getContext();
  const rand = T.rng(71);
  ctx.fillStyle = '#141a22';
  ctx.fillRect(0, 0, 256, 144);
  const colors = ['#e8a25c', '#8fb7c9', '#d9c7ad', '#c9793e', '#9bbf8a'];
  for (let y = 12; y < 136; y += 9) {
    let x = 10 + Math.floor(rand() * 3) * 12;
    while (x < 200 && rand() > 0.12) {
      const len = 10 + rand() * 40;
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.fillRect(x, y, len, 3);
      x += len + 6;
    }
  }
  tex.update(true);
  return tex;
}

function pendant(b, m, x, y, z, size, tag) {
  const top = L.ROOM.h - 0.26;
  b.cyl(0.012, 0.012, top - y, x, (top + y) / 2 + 0.1, z, m.charcoal, { tess: 6, cast: false, tag });
  b.cyl(size * 0.2, size, size * 0.62, x, y + 0.1, z, m.steel, { cast: false, tag });
  b.ball(size * 0.34, x, y - 0.03, z, m.bulb, { cast: false, receive: false, tag });
}

function globePendant(b, m, x, y, z) {
  const top = L.ROOM.h - 0.26;
  b.cyl(0.012, 0.012, top - y, x, (top + y) / 2, z, m.charcoal, { tess: 6, cast: false });
  b.cyl(0.1, 0.1, 0.06, x, y + 0.2, z, m.brass, { cast: false });
  b.ball(0.38, x, y, z, m.shade, { cast: false, receive: false, seg: 16 });
}

function buildCoffeeBar(b, m) {
  const { BAR } = L;
  b.box(BAR.w, 0.92, BAR.d - 0.06, BAR.x, 0.46, BAR.z, m.forest);
  b.box(BAR.w + 0.1, 0.05, BAR.d + 0.06, BAR.x, 0.945, BAR.z + 0.02, m.walnut);
  // Espresso machine, cups, a jar or two.
  b.box(0.42, 0.36, 0.34, BAR.x - 1.1, 1.15, BAR.z - 0.05, m.chrome);
  b.box(0.44, 0.04, 0.36, BAR.x - 1.1, 1.35, BAR.z - 0.05, m.charcoal);
  b.cyl(0.03, 0.03, 0.12, BAR.x - 1.1, 1.06, BAR.z + 0.16, m.charcoal, { tess: 8 });
  for (let i = 0; i < 4; i++) mug(b, m, BAR.x - 0.55 + i * 0.13, 0.97, BAR.z - 0.1, null);
  for (let i = 0; i < 3; i++) mug(b, m, BAR.x - 0.49 + i * 0.13, 1.06, BAR.z - 0.1, null);
  b.cyl(0.13, 0.13, 0.2, BAR.x + 0.5, 1.07, BAR.z - 0.08, m.terracotta, { tess: 14 });
  b.cyl(0.11, 0.11, 0.16, BAR.x + 0.72, 1.05, BAR.z - 0.06, m.cream, { tess: 14 });
  // Floating shelf with a trailing plant.
  const t = SOUTH;
  b.box(2.9, 0.05, 0.26, BAR.x, 1.85, -L.HALF.z + 0.14, m.walnut, { tag: t });
  b.cyl(0.2, 0.15, 0.17, BAR.x + 1.0, 1.96, -L.HALF.z + 0.15, m.cream, { tess: 14, tag: t });
  b.ball(0.36, BAR.x + 1.0, 2.1, -L.HALF.z + 0.16, m.leaf, { scale: [1.1, 0.7, 0.8], seg: 8, tag: t });
  b.ball(0.2, BAR.x + 1.16, 1.86, -L.HALF.z + 0.24, m.leafDark, { scale: [0.7, 1.4, 0.6], seg: 8, tag: t });
  for (let i = 0; i < 5; i++) b.cyl(0.09, 0.09, 0.2 + (i % 2) * 0.05, BAR.x - 1.1 + i * 0.22, 1.98 + (i % 2) * 0.025, -L.HALF.z + 0.14, i % 2 ? m.mustard : m.terracotta, { tess: 12, tag: t });
  for (const x of [BAR.x - 0.7, BAR.x + 0.6]) pendant(b, m, x, 2.45, BAR.z + 0.25, 0.32, t);
  // Stools.
  for (const x of [-5.6, -4.3]) stool(b, m, x, -3.82);
}

function stool(b, m, x, z) {
  b.cyl(0.36, 0.36, 0.06, x, 0.72, z, m.leather, { tess: 18 });
  b.cyl(0.04, 0.04, 0.7, x, 0.35, z, m.steel, { tess: 8 });
  b.cyl(0.34, 0.34, 0.025, x, 0.013, z, m.steel, { tess: 18 });
  const ring = CreateTorus(`t${b.n++}`, { diameter: 0.3, thickness: 0.018, tessellation: 18 }, b.scene);
  b.add(ring, m.steel, x, 0.28, z);
}

function buildCafeTable(b, m) {
  const { x, z } = L.CAFE_TABLE;
  b.cyl(0.92, 0.92, 0.04, x, 1.0, z, m.walnut, { tess: 28 });
  b.cyl(0.06, 0.06, 0.98, x, 0.49, z, m.steel, { tess: 10 });
  b.cyl(0.5, 0.5, 0.03, x, 0.015, z, m.steel, { tess: 24 });
  mug(b, m, x - 0.2, 1.02, z + 0.08, null);
  mug(b, m, x + 0.22, 1.02, z - 0.1, null);
  stool(b, m, x - 0.85, z);
  stool(b, m, x + 0.85, z);
}

function buildBookshelf(b, m, scene) {
  const { SHELF } = L;
  const height = 2.5;
  const x0 = SHELF.x - SHELF.w / 2;
  b.box(SHELF.w, height, 0.03, SHELF.x, height / 2, -L.HALF.z + 0.02, m.charcoal, { cast: false, tag: SOUTH });
  for (const x of [x0, SHELF.x - SHELF.w / 6, SHELF.x + SHELF.w / 6, x0 + SHELF.w]) b.box(0.04, height, SHELF.d, x, height / 2, SHELF.z, m.walnut, { tag: SOUTH });
  const shelves = [0.06, 0.56, 1.04, 1.52, 2.0, height - 0.02];
  for (const y of shelves) b.box(SHELF.w, 0.04, SHELF.d, SHELF.x, y, SHELF.z, m.walnut, { tag: SOUTH });

  // Books: one merged mesh with vertex colours.
  const rand = T.rng(97);
  const palette = ['#b5553a', '#d59a32', '#2c4a47', '#e9d9bd', '#7d2f22', '#3b5b6b', '#c9793e', '#262422', '#8a9a6b', '#a8492b'];
  const books = [];
  for (let s = 0; s < shelves.length - 1; s++) {
    let x = x0 + 0.08;
    while (x < x0 + SHELF.w - 0.14) {
      if (rand() < 0.1) {
        x += 0.12 + rand() * 0.3; // a gap, or room for an ornament
        continue;
      }
      const bw = 0.03 + rand() * 0.045;
      const bh = 0.24 + rand() * 0.16;
      const bd = 0.2 + rand() * 0.08;
      const c = Color3.FromHexString(palette[Math.floor(rand() * palette.length)]).toLinearSpace();
      const tint = 0.8 + rand() * 0.4;
      const col = new Color4(c.r * tint, c.g * tint, c.b * tint, 1);
      const book = CreateBox('book', { width: bw, height: bh, depth: bd, faceColors: [col, col, col, col, col, col] }, scene);
      book.position.set(x + bw / 2, shelves[s] + 0.02 + bh / 2, SHELF.z + 0.02);
      if (rand() < 0.08) book.rotation.z = 0.2;
      books.push(book);
      x += bw + 0.004;
    }
  }
  const merged = Mesh.MergeMeshes(books, true, true);
  merged.material = m.books;
  return merged;
}

function buildPlants(b, m) {
  const rand = T.rng(131);
  for (const p of L.PLANTS) {
    const s = p.s;
    b.cyl(0.52 * s, 0.38 * s, 0.5 * s, p.x, 0.25 * s, p.z, m.cream, { tess: 20 });
    b.cyl(0.47 * s, 0.47 * s, 0.02, p.x, 0.5 * s, p.z, m.soil, { tess: 20, cast: false });
    b.cyl(0.04 * s, 0.055 * s, 1.1 * s, p.x, 1.0 * s, p.z, m.beam, { tess: 8 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand();
      const r = (0.18 + rand() * 0.3) * s;
      const y = (1.25 + rand() * 0.75) * s;
      const leaf = CreateIcoSphere(`leaf${b.n++}`, { radius: (0.22 + rand() * 0.14) * s, subdivisions: 1, flat: true }, b.scene);
      leaf.scaling.set(1, 0.72, 1);
      leaf.rotation.set(rand(), rand() * 3, rand());
      b.add(leaf, i % 3 ? m.leaf : m.leafDark, p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r);
    }
  }
}

// ---------------------------------------------------------------- light ---

function buildLights(scene) {
  const hemi = new HemisphericLight('ambient', new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.6;
  hemi.diffuse = new Color3(1, 0.86, 0.72);
  hemi.groundColor = new Color3(0.26, 0.24, 0.34);
  hemi.specular = Color3.Black();

  const dir = new Vector3(L.SUN_DIR.x, L.SUN_DIR.y, L.SUN_DIR.z).normalize();
  const sun = new DirectionalLight('sun', dir, scene);
  sun.position = dir.scale(-16).add(new Vector3(0, 1, 0));
  sun.intensity = 5.2;
  sun.diffuse = new Color3(1, 0.73, 0.46);
  sun.specular = new Color3(1, 0.75, 0.5);

  const shadow = new ShadowGenerator(2048, sun);
  shadow.usePercentageCloserFiltering = true;
  shadow.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  shadow.bias = 0.0015;
  shadow.normalBias = 0.012;
  shadow.darkness = 0.08;

  const point = (name, x, y, z, color, intensity, range) => {
    const light = new PointLight(name, new Vector3(x, y, z), scene);
    light.diffuse = color;
    light.specular = color;
    light.intensity = intensity;
    light.range = range;
    return light;
  };
  // Sky glow spilling in from the windows, then the practicals.
  point('window-fill', -5.6, 2.3, 0, new Color3(1, 0.72, 0.5), 30, 13);
  point('pendant-w', L.ARMCHAIRS[0].x, 2.85, L.ARMCHAIRS[0].z, LAMP, 13, 9);
  point('pendant-e', L.ARMCHAIRS[1].x, 2.85, L.ARMCHAIRS[1].z, LAMP, 15, 9);
  point('bench', 4.7, 2.5, -0.1, LAMP, 16, 10);
  point('floor-lamp', L.FLOOR_LAMP.x + 0.1, 1.45, L.FLOOR_LAMP.z + 0.2, LAMP, 6, 6);
  const screenGlow = point('screen-glow', 0, 2.5, L.MONITOR.z - 1.6, new Color3(0.6, 0.7, 0.85), 9, 11);

  return { sun, shadow, screenGlow };
}

function buildAtmosphere(scene) {
  // Fake volumetrics: sheets of additive haze that follow the sun through each window.
  const dir = L.SUN_DIR;
  const reach = (y) => y / -dir.y; // how far a ray starting at height y travels before the floor
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let strength = 1;
  const quad = (a, b2, c, d2) => {
    const i = positions.length / 3;
    for (const p of [a, b2, c, d2]) {
      positions.push(p[0], p[1], p[2]);
      colors.push(1, 1, 1, strength);
    }
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const cast = ([x, y, z]) => [x + dir.x * reach(y), 0.02, z + dir.z * reach(y)];
  const { spans, y0, y1 } = L.WINDOWS;
  const wx = -L.HALF.x;
  for (const [z0, z1] of spans) {
    // The northern window's beam passes between the sofa and the monitor: keep it faint.
    strength = z0 > 1 ? 0.3 : 1;
    for (let k = 0; k < 4; k++) {
      const z = z0 + ((z1 - z0) * (k + 0.5)) / 4;
      const top = [wx, y1, z];
      const bottom = [wx, y0, z];
      quad(bottom, top, cast(top), cast(bottom));
    }
    for (let k = 0; k < 4; k++) {
      const y = y0 + ((y1 - y0) * (k + 0.5)) / 4;
      const a = [wx, y, z0];
      const b2 = [wx, y, z1];
      quad(a, b2, cast(b2), cast(a));
    }
  }
  const shafts = new Mesh('shafts', scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.uvs = uvs;
  vd.colors = colors;
  vd.applyToMesh(shafts);
  shafts.hasVertexAlpha = true;
  const sm = new StandardMaterial('shafts', scene);
  sm.disableLighting = true;
  sm.diffuseColor = Color3.Black();
  sm.specularColor = Color3.Black();
  sm.emissiveColor = new Color3(1, 0.62, 0.3);
  sm.opacityTexture = T.shaftGradient(scene);
  sm.alpha = 0.07;
  sm.alphaMode = Constants.ALPHA_ADD;
  sm.backFaceCulling = false;
  sm.disableDepthWrite = true;
  shafts.material = sm;
  shafts.isPickable = false;
  shafts.freezeWorldMatrix();

  // Dust drifting through the light.
  const dust = new ParticleSystem('dust', 260, scene);
  dust.particleTexture = T.moteSprite(scene);
  dust.emitter = new Vector3(-2.6, 1.6, 0.4);
  dust.minEmitBox = new Vector3(-4, -1.4, -4);
  dust.maxEmitBox = new Vector3(4, 1.7, 4);
  dust.color1 = new Color4(1, 0.82, 0.55, 0.5);
  dust.color2 = new Color4(1, 0.7, 0.4, 0.3);
  dust.colorDead = new Color4(1, 0.7, 0.4, 0);
  dust.minSize = 0.012;
  dust.maxSize = 0.034;
  dust.minLifeTime = 7;
  dust.maxLifeTime = 14;
  dust.emitRate = 22;
  dust.blendMode = ParticleSystem.BLENDMODE_ADD;
  dust.gravity = new Vector3(0, -0.004, 0);
  dust.direction1 = new Vector3(-0.03, -0.02, -0.03);
  dust.direction2 = new Vector3(0.05, 0.03, 0.04);
  dust.minEmitPower = 0.2;
  dust.maxEmitPower = 0.8;
  dust.updateSpeed = 0.012;
  dust.preWarmCycles = 400;
  dust.preWarmStepOffset = 4;
  dust.start();
  return { shafts, dust };
}

export function buildOffice(scene) {
  scene.environmentTexture = T.roomEnvironment(scene);
  scene.environmentIntensity = 1;

  const m = makeMaterials(scene);
  const lights = buildLights(scene);
  const b = new Builder(scene);

  buildShell(b, m);
  buildLounge(b, m);
  buildMediaWall(b, m);
  buildWorkbench(b, m, scene);
  buildCoffeeBar(b, m);
  buildCafeTable(b, m);
  buildPlants(b, m);
  globePendant(b, m, L.ARMCHAIRS[0].x, 3.0, L.ARMCHAIRS[0].z);
  globePendant(b, m, L.ARMCHAIRS[1].x, 3.0, L.ARMCHAIRS[1].z);
  const books = buildBookshelf(b, m, scene);

  const tagged = b.finalize(lights.shadow);
  books.receiveShadows = true;
  books.isPickable = false;
  lights.shadow.addShadowCaster(books);
  books.freezeWorldMatrix();

  const atmosphere = buildAtmosphere(scene);
  return { ...lights, ...atmosphere, materials: m, southDecor: [...(tagged[SOUTH] ?? []), books] };
}
