import { SITE, local } from './projection.js';

/** Heights in the house's vertical datum. Match the exact triangles in
 * terrain() so tyres and roadside objects always rest on the same surface. */
export function surface(axis, heights) {
  const n = axis.length;
  const elevation = new Float32Array(heights.length);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const v = j*n+i;
    const [x,,z] = local(axis[i],0,axis[j]);
    let h = heights[v]/8-SITE.elevation;
    // Cut a level pad for the house. Ease the transition on the downhill
    // side so the driveway meets Telegraph Hill Blvd without a sharp crest.
    const t = Math.max(0, Math.min(1,(Math.hypot(x,z+3)-25)/54));
    if (t < 1) h = -.04 + (Math.min(-.3,h)+.04)*t;
    elevation[v] = h;
  }
  function cell(value) {
    let lo = 0, hi = n-1;
    while (hi-lo > 1) {
      const mid = (hi+lo)>>1;
      if (axis[mid] <= value) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  function height(east,north) {
    const i = cell(east), j = cell(north), v = j*n+i;
    const u = (east-axis[i])/(axis[i+1]-axis[i]);
    const w = (north-axis[j])/(axis[j+1]-axis[j]);
    const h = elevation[v], diag = elevation[v+n+1]-h;
    return h + Math.min(u,w)*diag + (u>w ? (u-w)*(elevation[v+1]-h) : (w-u)*(elevation[v+n]-h));
  }
  return { axis, elevation, height };
}
