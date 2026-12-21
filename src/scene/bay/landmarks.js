// Buildings with distinctive silhouettes, plus the two crossings. Heights
// in this file are metres above the bay. Beam widths are slightly enlarged
// so the suspension cables stay legible from the terrace.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Batch } from './geometry.js';
import { at, SITE } from './projection.js';

const STONE = [.76, .73, .66, 0];
const PEARL = [.91, .88, .79, 0];
const METAL = [.48, .51, .53, 0];
const DECK = [.34, .36, .37, 0];
const GOLD = [.89, .6, .27, 3];
const BEACON = [.95, .11, .04, 3];
const VERMILION = [.84, .245, .105, 0];
const GLASS = [.39, .57, .66, 2.68];

function beam(batch, a, b, width, depth, color) {
  const start = Vector3.FromArray(a);
  const end = Vector3.FromArray(b);
  const axis = end.subtract(start).normalize();
  const side = Vector3.Cross(axis, Math.abs(axis.y) > .999 ? Vector3.Right() : Vector3.Up()).normalize();
  const up = Vector3.Cross(axis, side).normalize();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => side.scale(x * width / 2).add(up.scale(y * depth / 2)));
  const from = corners.map(c => start.add(c).asArray());
  const to = corners.map(c => end.add(c).asArray());
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    batch.face(from[i], from[j], to[j], to[i], color);
  }
  batch.face(...to, color);
  batch.face(...from.reverse(), color);
}

function towers(batch) {
  const frame = (lon, lat, degrees) => {
    const [x, , z] = at(lon, lat);
    const angle = degrees * Math.PI / 180 - SITE.bearing;
    const c = Math.cos(angle), s = Math.sin(angle);
    return (u, h, v) => [x + u * c + v * s, h - SITE.elevation, z - u * s + v * c];
  };
  const box = (p, x, z, y0, y1, w, d, color, taper = 1) => {
    const ring = (y, f) => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => p(x + u * w * f / 2, y, z + v * d * f / 2));
    const a = ring(y0, 1), b = ring(y1, taper);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      batch.face(a[i], a[j], b[j], b[i], color);
    }
    batch.face(...b, color);
  };
  const spire = (p, profile, sides) => {
    let last;
    for (const [h, radius, color] of profile) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const angle = i * 2 * Math.PI / sides;
        return p(Math.cos(angle) * radius, h, -Math.sin(angle) * radius);
      });
      if (last) for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        batch.face(last[i], last[j], ring[j], ring[i], color);
      }
      last = ring;
    }
  };

  const pyramid = frame(-122.402775, 37.79518, -10);
  box(pyramid, 0, 0, 2, 21, 55, 55, STONE);
  box(pyramid, 0, 0, 21, 203, 61, 61, [.92,.91,.83,1.42], .25);
  box(pyramid, 0, 0, 203, 265, 15.5, 15.5, PEARL, .024);
  for (const side of [-1,1]) {
    box(pyramid, side * 14, 0, 120, 200, 7.5, 13, PEARL, .82);
    for (let i = -2; i <= 2; i++) {
      beam(batch, pyramid(i*10-5, 5, side*27), pyramid(i*10+5, 25, side*27), 2, 2, PEARL);
      beam(batch, pyramid(i*10+5, 5, side*27), pyramid(i*10-5, 25, side*27), 2, 2, PEARL);
    }
  }
  box(pyramid, 0, 0, 264, 266, 1.7, 1.7, GOLD);

  // Salesforce Tower's softly tapering curtain wall and illuminated crown.
  const salesforce = frame(-122.39691, 37.78979, 0);
  spire(salesforce, [[2,35],[124,35,GLASS],[212,32,GLASS],[264,27,GLASS],
    [295,23,GLASS],[317,18,[.66,.78,.85,2.72]],[331,11,[.47,.64,.75,3]],[331,.1,PEARL]], 24);
  spire(frame(-122.39518,37.78915,0), [[0,23],[233,23,[.46,.56,.62,2.25]],[249,20,GLASS],[249,.1,METAL]], 12);
  box(frame(-122.39543,37.78643,44), 0, 0, 0, 197, 43, 47, [.34,.48,.55,2.87]);

  const coit = frame(-122.4058475, 37.80243, 0);
  spire(coit, [[84,8],[94,8,STONE],[95,6.1,PEARL],[135,5.05,STONE],[137,5.7,PEARL],
    [141,5.7,[.46,.43,.39,0]],[142.5,6,STONE],[142.5,.1,PEARL]], 20);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const rib = (r, y) => coit(Math.sin(a)*r, y, Math.cos(a)*r);
    beam(batch, rib(6,94), rib(5,135), .6, .6, PEARL);
    beam(batch, rib(5.6,137), rib(5.6,141.2), .9, .9, PEARL);
  }

  const ferry = frame(-122.39349,37.79553,-36);
  box(ferry, 0, 0, 0, 17, 40, 195, [.85,.76,.62,1.5]);
  box(ferry, 0, 0, 17, 22, 42, 198, [.5,.31,.23,0], .69);
  box(ferry, 0, 0, 21, 58, 15, 15, STONE);
  box(ferry, 0, 0, 57, 60, 17, 17, STONE);
  box(ferry, 0, 0, 60, 75, 14, 14, [.4,.49,.44,0], .08);
  for (const s of [-1,1]) box(ferry, s*7.5, 0, 46, 53, .3, 7, GOLD);
}

/** A point along the deck: longitudinal station, elevation and offset. */
function span(start, end) {
  const [ax, , az] = at(...start), [bx, , bz] = at(...end);
  const length = Math.hypot(bx - ax,bz - az);
  const c = (bx - ax) / length, s = (bz - az) / length;
  const point = (u, h, v = 0) => [ax + u*c - v*s, h - SITE.elevation, az + u*s + v*c];
  return { point, length };
}

function suspension(batch, start, end, golden) {
  const { point: p, length } = span(start, end);
  const color = golden ? VERMILION : METAL;
  const h = golden ? 227 : 154;
  const deck = golden ? 75 : 70;
  const side = golden ? 14 : 15;
  beam(batch, p(0,deck-4), p(length,deck-4), 2*side, golden ? 8 : 13, color);
  beam(batch, p(0,deck+2), p(length,deck+2), 2*side-1, 2, DECK);
  const count = golden ? 1 : 2;
  const run = length/count;
  const main = golden ? 1280 : 704;
  const approach = (run-main)/2;
  if (!golden) beam(batch,p(run,-2),p(run,deck+9),50,48,STONE);
  for (let i = 0; i < count; i++) {
    const a = i*run;
    const t1 = a+approach, t2 = t1+main;
    for (const u of [t1,t2]) {
      beam(batch,p(u,-2),p(u,9),52,36,STONE);
      for (const sign of [-1,1]) {
        beam(batch,p(u,7,sign*(side+4)),p(u,h,sign*side),10,12,color);
        beam(batch,p(u,h,sign*side),p(u,h+2.5,sign*side),3,3,BEACON);
      }
      for (const y of [15,deck-7,deck+33,h-9,...(golden?[h-42,h-75]:[])]) {
        beam(batch,p(u,y,-side),p(u,y,side),9,7,color);
      }
      if (!golden) for (const sign of [-1,1]) {
        beam(batch,p(u,deck+33,sign*side),p(u,h-10,-sign*side),3,3,color);
        beam(batch,p(u,16,sign*side),p(u,deck-9,-sign*side),4,4,color);
      }
    }
    for (const sign of [-1,1]) {
      const v = sign*side;
      const cable = (u0, u1, curve) => {
        const n = Math.ceil((u1-u0)/(golden?24:21));
        let prev;
        for (let k = 0; k <= n; k++) {
          const t = k/n, u = u0+(u1-u0)*t;
          const y = deck+8+(h-deck-8)*curve(t);
          const q = p(u,y,v);
          if (prev) beam(batch,prev,q,golden?3.4:2.3,golden?3.4:2.3,color);
          if (k && k<n) beam(batch,p(u,deck+2,v),q,1.15,1.15,color);
          prev = q;
        }
      };
      cable(a,t1,t=>t*t);
      cable(t1,t2,t=>(t*2-1)**2);
      cable(t2,a+run,t=>(1-t)**2);
    }
  }
  for (let u = 10; u<length; u+=39) {
    beam(batch,p(u,deck+3,side),p(u+3.2,deck+3,side),2.5,3.1,GOLD);
  }
}

function approaches(batch) {
  // The eastern span rises over the ship channel then descends to Oakland.
  const path = [[-122.3639,37.8113,63],[-122.35835,37.81434,64],
    [-122.3504,37.8167,61],[-122.3409,37.8181,49],[-122.3292,37.8191,25],[-122.3121,37.8206,9]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i];
    const { point:p,length } = span(a,b);
    beam(batch, at(...a), at(...b), 56, 7, STONE);
    for (let u = 40; u<length; u+=143) {
      beam(batch,p(u,-1),p(u,a[2]+(b[2]-a[2])*u/length),26,10,METAL);
    }
    if (i === 2) {
      beam(batch,p(244,-1),p(244,160),15,14,PEARL);
      for (const v of [-24,24]) for (let u=80; u<670; u+=48) {
        beam(batch,p(244,158),p(u,63,v),1.7,1.7,PEARL);
      }
    }
  }
  const feeder = [[-122.3941,37.7841,29],[-122.39185,37.78534,46],[-122.38814,37.78856,70]];
  for (let i = 1; i < feeder.length; i++) beam(batch,at(...feeder[i-1]),at(...feeder[i]),31,10,METAL);
}

export function landmarks(scene, material) {
  const city = new Batch();
  towers(city);
  city.mesh(scene,'bay-landmarks',material);
  const gate = new Batch();
  suspension(gate,[-122.47756,37.81129],[-122.4814,37.8287],true);
  gate.mesh(scene,'golden-gate',material);
  const bridge = new Batch();
  suspension(bridge,[-122.38814,37.78856],[-122.36746,37.80785],false);
  approaches(bridge);
  bridge.mesh(scene,'bay-bridge',material);
}
