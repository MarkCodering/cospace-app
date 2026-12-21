import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SITE, local } from './projection.js';

/** Batched, opaque geometry. The shader reads the fourth colour channel
 * as a facade type/seed, never as opacity. */
export class Batch {
  positions = [];
  normals = [];
  indices = [];
  colors = [];
  uvs = [];

  vertex(p, n, uv, color) {
    this.positions.push(...p);
    this.normals.push(...n);
    this.uvs.push(...uv);
    this.colors.push(...color);
  }

  face(a, b, c, d, color) {
    const i = this.positions.length / 3;
    const u = b.map((v, j) => v - a[j]);
    const v = d.map((x, j) => x - a[j]);
    const w = Math.hypot(...u);
    const h = Math.hypot(...v);
    const normal = Vector3.Cross(Vector3.FromArray(u), Vector3.FromArray(v)).normalize().asArray();
    this.vertex(a, normal, [0, 0], color);
    this.vertex(b, normal, [w, 0], color);
    this.vertex(c, normal, [w, h], color);
    this.vertex(d, normal, [0, h], color);
    this.indices.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }

  mesh(scene, name, material) {
    if (!this.indices.length) return;
    const data = new VertexData();
    data.positions = new Float32Array(this.positions);
    data.normals = new Float32Array(this.normals);
    data.uvs = new Float32Array(this.uvs);
    data.colors = new Float32Array(this.colors);
    data.indices = this.positions.length / 3 > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices);
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.applyFog = false;
    mesh.material = material;
    mesh.metadata = { bay: true };
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

export function terrain(scene, material, { axis, elevation }) {
  const data = new VertexData();
  const n = axis.length;
  const positions = new Float32Array(n * n * 3);
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const east = axis[i], north = axis[j];
      const v = j * n + i;
      positions.set(local(east, elevation[v], north), 3 * v);
      if (i === 0 || j === 0) continue;
      indices.set([v - n - 1, v - n, v, v - n - 1, v, v - 1], k);
      k += 6;
    }
  }
  data.positions = positions;
  data.indices = indices;
  data.normals = new Float32Array(positions.length);
  VertexData.ComputeNormals(positions, indices, data.normals);
  const mesh = new Mesh('bay-terrain', scene);
  data.applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.applyFog = false;
  mesh.metadata = { bay: true };
  mesh.material = material;
  mesh.freezeWorldMatrix();
}

const MASONRY = [[0.75, 0.69, 0.59], [0.79, 0.78, 0.73], [0.62, 0.56, 0.52], [0.8, 0.74, 0.66], [0.68, 0.69, 0.66], [0.62, 0.43, 0.34], [0.82, 0.78, 0.73]];
const TOWERS = [[0.65, 0.67, 0.68], [0.37, 0.48, 0.55], [0.75, 0.73, 0.68], [0.49, 0.57, 0.59], [0.53, 0.47, 0.4]];

/** Each footprint is extruded in metres. UVs are also metres so windows
 * line up floor to floor on irregular and stepped facades. */
export function cityBlocks(scene, material, buildings, rand) {
  const tiles = new Map();
  for (const { points, roof, base, height } of buildings) {
    const x = points[0], z = points[1];
    const key = Math.floor(x / 1350) + ',' + Math.floor(z / 1350);
    if (!tiles.has(key)) tiles.set(key, new Batch());
    const batch = tiles.get(key);
    const palette = height > 40 ? TOWERS : MASONRY;
    const tint = palette[Math.floor(rand() * palette.length)];
    const shade = 0.85 + rand() * 0.2;
    const color = [...tint.map(v => v * shade), (height > 40 ? 2 : 1) + rand() * 0.98];
    const top = base + height - SITE.elevation;
    // Sink the skirt into the DEM on steep slopes. Keep the roof at the
    // surveyed elevation even where the street is lower at the downhill end.
    const bottom = Math.max(-SITE.elevation - 0.5, top - height - 8);
    const n = points.length / 2;
    const first = batch.positions.length / 3;
    const corners = [];
    for (let j = 0; j < n; j++) {
      const p = local(points[2 * j], top, points[2 * j + 1]);
      corners.push(p);
      batch.vertex(p, [0, 1, 0], [p[0], p[2]], [0.51, 0.5, 0.48, 0.5]);
    }
    for (const i of roof) batch.indices.push(first + i);
    for (let j = 0; j < n; j++) {
      const a = corners[j], b = corners[(j + 1) % n];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const w = Math.hypot(dx, dz);
      if (w === 0) continue;
      const normal = [dz / w, 0, -dx / w];
      const start = batch.positions.length / 3;
      batch.vertex(a, normal, [0, height], color);
      batch.vertex(b, normal, [w, height], color);
      batch.vertex([b[0], bottom, b[2]], normal, [w, height + bottom - top], color);
      batch.vertex([a[0], bottom, a[2]], normal, [0, height + bottom - top], color);
      batch.indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
    }
  }
  for (const [key, batch] of tiles) batch.mesh(scene, 'bay-block-' + key, material);
}
