// The kit the house is built from: a mesh collector that merges everything
// static into a few dozen draw calls, the materials, and small helpers.

import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import * as T from './textures.js';

export const hex = (h) => Color3.FromHexString(h).toLinearSpace();

/** Most lights any one static surface is lit by. See the zones in house.js. */
export const MAX_LIGHTS = 8;

/**
 * Collects static meshes and merges them once the house is built. Meshes are
 * merged per material and per zone (a room, more or less): each lamp only
 * lights the zones near it, which is what lets the house have more lamps than
 * a material can take at once.
 */
export class Builder {
  constructor(scene) {
    this.scene = scene;
    this.statics = [];
    this.nodes = [];
    this.n = 0;
    this.zone = 'shell';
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
    this.statics.push({ mesh, cast: o.cast ?? true, receive: o.receive ?? true, zone: o.zone ?? this.zone });
    return mesh;
  }

  box(w, h, d, x, y, z, material, o) {
    return this.add(CreateBox(`b${this.n++}`, { width: w, height: h, depth: d }, this.scene), material, x, y, z, o);
  }

  /** A box given by its corners rather than its centre: handy for walls and slabs. */
  slab(x0, x1, y0, y1, z0, z1, material, o) {
    return this.box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, material, o);
  }

  cyl(dTop, dBottom, h, x, y, z, material, o = {}) {
    const mesh = CreateCylinder(`c${this.n++}`, { diameterTop: dTop, diameterBottom: dBottom, height: h, tessellation: o.tess ?? 20 }, this.scene);
    return this.add(mesh, material, x, y, z, o);
  }

  ball(d, x, y, z, material, o = {}) {
    const mesh = CreateSphere(`s${this.n++}`, { diameter: d, segments: o.seg ?? 12 }, this.scene);
    if (o.scale) mesh.scaling.set(o.scale[0], o.scale[1], o.scale[2]);
    return this.add(mesh, material, x, y, z, o);
  }

  /** A faceted lump: foliage, boulders. */
  ico(r, x, y, z, material, o = {}) {
    const mesh = CreateIcoSphere(`i${this.n++}`, { radius: r, subdivisions: o.sub ?? 1, flat: true }, this.scene);
    if (o.scale) mesh.scaling.set(o.scale[0], o.scale[1], o.scale[2]);
    return this.add(mesh, material, x, y, z, o);
  }

  torus(d, thickness, x, y, z, material, o = {}) {
    const mesh = CreateTorus(`t${this.n++}`, { diameter: d, thickness, tessellation: o.tess ?? 18 }, this.scene);
    return this.add(mesh, material, x, y, z, o);
  }

  tube(points, radius, material, o = {}) {
    const mesh = CreateTube(`u${this.n++}`, { path: points.map((p) => new Vector3(p[0], p[1], p[2])), radius, tessellation: 6 }, this.scene);
    return this.add(mesh, material, 0, 0, 0, { cast: false, ...o });
  }

  /** A flat panel whose texture repeats every `tile` metres. Faces south unless turned. */
  plane(w, h, x, y, z, material, o = {}) {
    const mesh = CreatePlane(`p${this.n++}`, { width: w, height: h }, this.scene);
    if (o.tile) scaleUVs(mesh, w / o.tile[0], h / o.tile[1]);
    return this.add(mesh, material, x, y, z, { cast: false, ...o });
  }

  /** A stretch of floor, facing up. */
  floor(x0, x1, z0, z1, y, material, tile, o = {}) {
    return this.plane(x1 - x0, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, material, { rot: [Math.PI / 2, 0, 0], tile: tile ? [tile, tile] : undefined, ...o });
  }

  /** Merge everything. Returns the merged meshes; each carries its zone in metadata. */
  finalize(shadow, movingParent = null) {
    const groups = new Map();
    for (const s of this.statics) {
      const key = `${s.mesh.material.uniqueId}|${s.cast}|${s.receive}|${s.zone}`;
      if (!groups.has(key)) groups.set(key, { ...s, meshes: [] });
      groups.get(key).meshes.push(s.mesh);
    }
    const out = [];
    for (const g of groups.values()) {
      const material = g.meshes[0].material;
      const merged = g.meshes.length > 1 ? Mesh.MergeMeshes(g.meshes, true, true) : g.meshes[0];
      if (g.meshes.length === 1) {
        // A single mesh may still hang off a group node that is about to go.
        merged.computeWorldMatrix(true);
        merged.bakeCurrentTransformIntoVertices();
        merged.parent = null;
      }
      merged.material = material;
      merged.receiveShadows = g.receive;
      merged.isPickable = false;
      merged.metadata = { zone: g.zone };
      if (g.cast) shadow?.addShadowCaster(merged);
      if (movingParent) {
        merged.parent = movingParent;
      } else {
        merged.freezeWorldMatrix();
        merged.doNotSyncBoundingInfo = true;
      }
      out.push(merged);
    }
    for (const node of this.nodes) node.dispose();
    this.statics = [];
    return out;
  }
}

export function scaleUVs(mesh, su, sv) {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] *= su;
    uvs[i + 1] *= sv;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

/** A material that ignores the lights and just shows its emissive colour or texture. */
export function unlit(scene, name, texture, level = 1) {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  if (texture) {
    m.emissiveTexture = texture;
    texture.level = level;
  }
  return m;
}

export function makeMaterials(scene) {
  const pbr = (name, o = {}) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = o.color ? hex(o.color) : Color3.White();
    if (o.tex) m.albedoTexture = o.tex;
    m.roughness = o.rough ?? 0.8;
    m.metallic = o.metal ?? 0;
    m.maxSimultaneousLights = MAX_LIGHTS;
    m.environmentIntensity = o.env ?? 0.5;
    // Wet and polished floors mirror the lamps: keep those highlights from burning out.
    if (o.spec !== undefined) m.specularIntensity = o.spec;
    if (o.alpha) {
      m.alpha = o.alpha;
      m.backFaceCulling = false;
    }
    return m;
  };
  // Lit surfaces of lamps and strips. They stay a touch below clipping: pushed
  // harder, the tone mapper drags amber towards a sickly yellow.
  const glow = (name, color, level) => {
    const m = unlit(scene, name);
    m.emissiveColor = color.scale(level);
    m.metadata = { glow: color.scale(level) }; // full brightness, for dimming later
    return m;
  };
  const AMBER = new Color3(1, 0.36, 0.1);

  return {
    pbr,
    glow,
    concrete: pbr('concrete', { tex: T.concrete(scene), rough: 0.9, env: 0.3 }),
    concreteDark: pbr('concrete-dark', { tex: T.concrete(scene), color: '#8d8881', rough: 0.9, env: 0.3 }),
    plaster: pbr('plaster', { tex: T.plaster(scene), rough: 0.95, env: 0.3 }),
    ceiling: pbr('ceiling', { color: '#d9d0c4', rough: 0.95, env: 0.25 }),
    tile: pbr('tile', { tex: T.stoneTiles(scene, 'tile', 34, 62, 21), rough: 0.3, env: 0.8, spec: 0.35 }),
    paving: pbr('paving', { tex: T.stoneTiles(scene, 'paving', 250, 34, 22), rough: 0.2, env: 1.5, spec: 0.1 }),
    deck: pbr('deck', { tex: T.woodFloor(scene), color: '#c9b49a', rough: 0.5, env: 0.6 }),
    wood: pbr('wood', { tex: T.woodFloor(scene), rough: 0.4, env: 0.8 }),
    gym: pbr('gym', { tex: T.gymFloor(scene), rough: 0.75, env: 0.35 }),
    epoxy: pbr('epoxy', { color: '#6d6d70', rough: 0.25, env: 1.0, spec: 0.3 }),
    grass: pbr('grass', { tex: T.grass(scene), rough: 1, env: 0.2 }),
    turf: pbr('turf', { color: '#16191a', rough: 1, env: 0.15 }),
    slats: pbr('slats', { tex: T.slats(scene), rough: 0.55, env: 0.5 }),
    rug: pbr('rug', { tex: T.rug(scene), rough: 1, env: 0.15 }),
    walnut: pbr('walnut', { color: '#6b4226', rough: 0.5, env: 0.7 }),
    oak: pbr('oak', { color: '#b98a55', rough: 0.55, env: 0.6 }),
    steel: pbr('steel', { color: '#141414', rough: 0.45, metal: 0.85, env: 0.9 }),
    chrome: pbr('chrome', { color: '#d8d2c8', rough: 0.22, metal: 1, env: 1.2 }),
    stone: pbr('stone', { color: '#8c8782', rough: 0.55, env: 0.6 }),
    marble: pbr('marble', { color: '#e6e0d6', rough: 0.25, env: 0.9 }),
    linen: pbr('linen', { color: '#cfc3ae', rough: 0.95, env: 0.25 }),
    boucle: pbr('boucle', { color: '#ebe3d4', rough: 1, env: 0.2 }),
    greige: pbr('greige', { color: '#8f8676', rough: 0.95, env: 0.25 }),
    leather: pbr('leather', { color: '#b0784a', rough: 0.5, env: 0.6 }),
    charcoal: pbr('charcoal', { color: '#262422', rough: 0.7, env: 0.4 }),
    black: pbr('black', { color: '#0c0c0d', rough: 0.6, env: 0.4 }),
    rubber: pbr('rubber', { color: '#0d0d0e', rough: 0.9, env: 0.2 }),
    cream: pbr('cream', { color: '#efe2cc', rough: 0.6, env: 0.5 }),
    terracotta: pbr('terracotta', { color: '#b5553a', rough: 0.85, env: 0.3 }),
    mustard: pbr('mustard', { color: '#d59a32', rough: 0.9, env: 0.3 }),
    hazard: pbr('hazard', { color: '#f2c230', rough: 0.6, env: 0.4 }),
    cherry: pbr('cherry', { color: '#a5322a', rough: 0.35, metal: 0.3, env: 0.9 }),
    paint: pbr('paint', { color: '#6a7078', rough: 0.34, metal: 0.75, env: 1.2, spec: 0.25 }),
    tint: pbr('tint', { color: '#08090c', rough: 0.12, metal: 0.6, env: 1.4, spec: 0.12 }),
    glass: pbr('glass', { color: '#9fb0b8', rough: 0.05, env: 1.3, alpha: 0.16 }),
    leaf: pbr('leaf', { color: '#3f6b3a', rough: 0.7, env: 0.4 }),
    leafDark: pbr('leaf-dark', { color: '#27492c', rough: 0.7, env: 0.4 }),
    lavender: pbr('lavender', { color: '#7b62b5', rough: 0.8, env: 0.3 }),
    bark: pbr('bark', { color: '#3a2b20', rough: 0.9, env: 0.2 }),
    boulder: pbr('boulder', { color: '#77726c', rough: 0.9, env: 0.3 }),
    soil: pbr('soil', { color: '#2a1d14', rough: 1, env: 0.1 }),
    books: pbr('books', { rough: 0.8, env: 0.3 }),
    // Light. `led` is the strip under every step, slab and shelf; `ledLiving`
    // and `spotLiving` are the same in the living room, which dims for a film.
    led: glow('led', AMBER, 1.5),
    ledLiving: glow('led-living', AMBER, 1.5),
    spot: glow('spot', new Color3(1, 0.72, 0.48), 1.7),
    spotLiving: glow('spot-living', new Color3(1, 0.72, 0.48), 1.7),
    shade: glow('shade', new Color3(1, 0.66, 0.37), 1.25),
    fire: glow('fire', new Color3(1, 0.42, 0.12), 2.8),
    white: glow('white', new Color3(0.9, 0.95, 1), 2.2),
    red: glow('red', new Color3(1, 0.08, 0.05), 2.2),
    green: glow('green', new Color3(0.3, 1, 0.55), 1.6),
  };
}
