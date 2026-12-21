// Local tangent plane, in metres, at the fictional CoSpace plot. +z in
// layout.js points into the house. On Telegraph Hill that is southeast.
export const SITE = { lon: -122.4054, lat: 37.80165, elevation: 88, bearing: 135 * Math.PI / 180 };
export const EAST_M = 88070;
export const NORTH_M = 110990;
const cos = Math.cos(SITE.bearing);
const sin = Math.sin(SITE.bearing);

export function local(east, up, north) {
  return [east * cos - north * sin, up, east * sin + north * cos];
}

export function at(lon, lat, elevation = 0) {
  return local((lon - SITE.lon) * EAST_M, elevation - SITE.elevation, (lat - SITE.lat) * NORTH_M);
}

/** The same projection for light directions and the celestial frame. */
export function houseDirection([east, up, north]) {
  return local(east, up, north);
}
