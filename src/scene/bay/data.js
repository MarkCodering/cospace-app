// The game never sends the player's location to a map provider. One local,
// little-endian file contains the DEM grid, street lines and triangulated
// footprints. Its source and packing code are in scripts/build-bay.py.
export function readBay(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x42415931) throw new Error('Unknown Bay Area map format');
  const size = view.getUint32(4, true);
  const roadCount = view.getUint32(8, true);
  const buildingCount = view.getUint32(12, true);
  let cursor = 16;
  const bytes = (n) => new Uint8Array(buffer, (cursor += n) - n, n);
  const i16 = () => view.getInt16((cursor += 2) - 2, true);
  const axis = new Int16Array(buffer, cursor, size);
  cursor += 2 * size;
  const heights = new Int16Array(buffer, cursor, size * size);
  cursor += 2 * size * size;

  const roads = [];
  for (let i = 0; i < roadCount; i++) {
    const [kind, n] = bytes(2);
    roads.push({ kind, points: new Int16Array(buffer, cursor, n * 2) });
    cursor += n * 4;
  }
  // A roof can end at an odd byte offset, so use DataView for the
  // variable-length building records, not unaligned Int16Array views.
  const buildings = [];
  for (let i = 0; i < buildingCount; i++) {
    const [n, triangles] = bytes(2);
    const height = i16() * 0.25;
    const base = i16() * 0.25;
    const points = new Int16Array(n * 2);
    for (let j = 0; j < points.length; j++) points[j] = i16();
    buildings.push({ height, base, points, roof: bytes(triangles * 3) });
  }
  if (cursor !== buffer.byteLength) throw new Error('Invalid Bay Area map length');
  return { axis, heights, roads, buildings };
}
