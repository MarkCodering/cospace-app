// The sky over the house, on the host's clock.
//
// Whoever opened the room shares their time zone; from it every guest works
// out the same place, and from the place and the time where the sun and the
// moon are. The sky dome is a shader: a gradient that follows the sun, the
// sun and the moon (lit from the side the sun is really on, so the phase is
// right), stars turning about the pole, clouds, and the hills with the town
// at their feet, whose windows light up after dark. The same numbers dim the
// lamps by day, bring them up at dusk, move the sunlight and its shadows, and
// repaint the reflections.

import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Effect } from '@babylonjs/core/Materials/effect';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { sunPosition, moonPosition, celestialFrame, direction, placeForZone, sunTimes, zoneOffset } from '../../shared/sky.js';
import { rng } from './textures.js';
import { houseDirection } from './bay/projection.js';

const DEG = Math.PI / 180;
const DAY_MS = 86_400_000;

// ------------------------------------------------------------ the look ---

/**
 * The sky and the light, keyed on the sun's altitude in degrees. Colours are
 * hex in the same space as the rest of the house's painted light.
 */
const SKY = [
  // alt   zenith     horizon    towards the sun
  [-18, '#02030a', '#070a18', '#070a18'],
  [-12, '#05081a', '#11152e', '#161834'],
  [-8, '#0c1030', '#262348', '#3c2a55'],
  [-5, '#141336', '#6a3c74', '#b8607a'],
  [-2, '#15152e', '#dd8474', '#f6b27a'], // the dusk the house was first painted at
  [1, '#26306a', '#e8987a', '#ffbe80'],
  [5, '#3a5aa4', '#d0aca4', '#ffd49c'],
  [12, '#3a6cc0', '#acc8e8', '#f0dcc4'],
  [25, '#2e66c8', '#9ec4ee', '#d0e2f4'],
  [60, '#245cc4', '#94bef0', '#bcd6f4'],
];

/** Everything else that follows the sun. Numbers are lerped, arrays are colours. */
const LIGHT = [
  {
    alt: -18,
    hemi: 0.32, hemiSky: [0.42, 0.5, 0.85], hemiGround: [0.1, 0.1, 0.13],
    lamps: 1, pools: 1, exposure: 1.45, fog: '#070914', fogDensity: 0.011, env: 0.5,
    stars: 1, town: 1, farHill: '#0b0d1a', nearHill: '#05060c', cloudShade: '#0d1020', cloudLit: '#1a1f36', clouds: 0.45,
    glow: 0, glowColor: [1, 0.5, 0.3], violet: 30, bloom: 1.15,
  },
  {
    alt: -8,
    hemi: 0.45, hemiSky: [0.55, 0.55, 0.92], hemiGround: [0.2, 0.16, 0.17],
    lamps: 1, pools: 1, exposure: 1.42, fog: '#1d1a33', fogDensity: 0.011, env: 0.75,
    stars: 0.75, town: 1, farHill: '#241c3c', nearHill: '#15112a', cloudShade: '#2a2240', cloudLit: '#5a3c64', clouds: 0.6,
    glow: 0.15, glowColor: [1, 0.45, 0.4], violet: 30, bloom: 1.15,
  },
  {
    // The dusk the house was first drawn at.
    alt: -3,
    hemi: 0.68, hemiSky: [0.72, 0.64, 0.95], hemiGround: [0.34, 0.25, 0.22],
    lamps: 1, pools: 1, exposure: 1.4, fog: '#3a3050', fogDensity: 0.011, env: 1,
    stars: 0.2, town: 1, farHill: '#3b2c56', nearHill: '#251d3a', cloudShade: '#6a4878', cloudLit: '#ffae90', clouds: 0.8,
    glow: 0.55, glowColor: [1, 0.62, 0.42], violet: 30, bloom: 1.15,
  },
  {
    alt: 2,
    hemi: 0.78, hemiSky: [0.8, 0.72, 0.9], hemiGround: [0.4, 0.3, 0.24],
    lamps: 0.85, pools: 0.6, exposure: 1.3, fog: '#8a6a78', fogDensity: 0.009, env: 1,
    stars: 0, town: 0.35, farHill: '#5a4a6c', nearHill: '#34304a', cloudShade: '#a07a8c', cloudLit: '#ffd0a0', clouds: 0.8,
    glow: 0.7, glowColor: [1, 0.66, 0.4], violet: 22, bloom: 1.6,
  },
  {
    alt: 10,
    hemi: 0.95, hemiSky: [0.78, 0.84, 1], hemiGround: [0.44, 0.38, 0.3],
    lamps: 0.45, pools: 0, exposure: 1.12, fog: '#9aaca4', fogDensity: 0.007, env: 1.05,
    stars: 0, town: 0, farHill: '#7d8ea6', nearHill: '#4c6258', cloudShade: '#b8c0d0', cloudLit: '#fff4e4', clouds: 0.75,
    glow: 0.4, glowColor: [1, 0.86, 0.66], violet: 12, bloom: 2.6,
  },
  {
    alt: 35,
    hemi: 1.05, hemiSky: [0.78, 0.86, 1], hemiGround: [0.46, 0.41, 0.32],
    lamps: 0.35, pools: 0, exposure: 1.0, fog: '#93a89e', fogDensity: 0.006, env: 1.1,
    stars: 0, town: 0, farHill: '#7b90aa', nearHill: '#46604f', cloudShade: '#c4ccda', cloudLit: '#ffffff', clouds: 0.7,
    glow: 0.25, glowColor: [1, 0.95, 0.86], violet: 8, bloom: 3,
  },
];

/** The sun as a light: how strong, and what colour, by its altitude. */
const SUNLIGHT = [
  [-12, 0, [0.8, 0.5, 0.75]],
  [-6, 0.7, [0.95, 0.6, 0.72]],
  [-2, 1.25, [1, 0.68, 0.66]], // the afterglow of the original drawing
  [1, 1.3, [1, 0.58, 0.4]],
  [6, 1.8, [1, 0.74, 0.54]],
  [15, 2.4, [1, 0.88, 0.76]],
  [40, 2.9, [1, 0.97, 0.92]],
];

const hexRgb = (h) => {
  const c = Color3.FromHexString(h);
  return [c.r, c.g, c.b];
};
const SKY_KEYS = SKY.map(([alt, ...cols]) => [alt, ...cols.map(hexRgb)]);
const LIGHT_KEYS = LIGHT.map((k) => Object.fromEntries(Object.entries(k).map(([key, v]) => [key, typeof v === 'string' ? hexRgb(v) : v])));

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : lerp(a, b, t));
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Find where `x` falls in a table sorted by `at(row)` and blend the two rows around it. */
function keyed(rows, at, x, blend) {
  if (x <= at(rows[0])) return rows[0];
  for (let i = 1; i < rows.length; i++) {
    if (x <= at(rows[i])) {
      const a = rows[i - 1];
      const b = rows[i];
      return blend(a, b, (x - at(a)) / (at(b) - at(a)));
    }
  }
  return rows[rows.length - 1];
}

const skyAt = (alt) => keyed(SKY_KEYS, (r) => r[0], alt, (a, b, t) => a.map((v, i) => mix(v, b[i], t)));
const lightAt = (alt) => keyed(LIGHT_KEYS, (r) => r.alt, alt, (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], t)])));
const sunlightAt = (alt) => keyed(SUNLIGHT, (r) => r[0], alt, (a, b, t) => a.map((v, i) => mix(v, b[i], t)));

// ----------------------------------------------------------- the shader ---

Effect.ShadersStore.cospaceSkyVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(void) {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
  gl_Position.z = gl_Position.w;
}`;

Effect.ShadersStore.cospaceSkyFragmentShader = `
precision highp float;
varying vec3 vDir;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunside;
uniform vec3 ground;
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform vec3 sunDisc;
uniform vec3 glowColor;
uniform float glow;
uniform float stars;
uniform float moonGlow;
uniform vec3 pole;
uniform vec3 meridian;
uniform vec3 east;
uniform float mapped;
uniform float sidereal;
uniform vec3 cloudShade;
uniform vec3 cloudLit;
uniform float clouds;
uniform vec3 farHill;
uniform vec3 nearHill;
uniform float town;
uniform sampler2D starMap;
uniform sampler2D cloudMap;
uniform sampler2D landMap;

const float PI = 3.14159265;
const float SUN_R = 0.012;   // a touch larger than life, so it reads on screen
const float MOON_R = 0.02;

void main(void) {
  vec3 d = normalize(vDir);
  float e = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, d.z);

  // The gradient: deep overhead, paler at the horizon, warmest under the sun.
  vec2 across = normalize(d.xz + vec2(1e-5));
  vec2 sunFlat = normalize(sunDir.xz + vec2(1e-5));
  float side = pow(dot(across, sunFlat) * 0.5 + 0.5, 3.0);
  float low = pow(1.0 - max(e, 0.0) / (0.5 * PI), 2.2);
  vec3 col = mix(zenith, mix(horizon, sunside, side), low);

  // Stars where they really are, turning about the pole through the night.
  if (stars > 0.001) {
    float h = atan(-dot(d, east), dot(d, meridian));
    float dec = asin(clamp(dot(d, pole), -1.0, 1.0));
    float ra = sidereal - h;
    vec3 s = texture2D(starMap, vec2(fract(ra / (2.0 * PI)), dec / PI + 0.5)).rgb;
    col += s * stars * smoothstep(-0.02, 0.25, e);
  }

  // The halo around the sun, and the sun itself.
  float cs = dot(d, sunDir);
  col += glowColor * glow * (pow(max(cs, 0.0), 6.0) * 0.6 + pow(max(cs, 0.0), 90.0) * 0.8);
  col += sunDisc * smoothstep(cos(SUN_R), cos(SUN_R * 0.8), cs);

  // The moon: a ball lit from wherever the sun is, so its phase comes out right.
  float cm = dot(d, moonDir);
  if (cm > cos(MOON_R * 1.2)) {
    vec3 q = (d - moonDir * cm) / sin(MOON_R);
    float r2 = dot(q, q);
    float disc = 1.0 - smoothstep(0.82, 1.0, r2);
    vec3 n = q - moonDir * sqrt(max(0.0, 1.0 - r2));
    float lit = smoothstep(-0.05, 0.12, dot(n, sunDir));
    vec3 face = vec3(0.92, 0.94, 1.0) * (0.85 + 0.15 * sin(q.x * 13.0) * sin(q.y * 11.0));
    col = mix(col, col * 0.35 + vec3(0.01, 0.012, 0.02), disc * stars); // the dark side hides the stars
    col += face * lit * disc * 1.15;
  }
  col += vec3(0.6, 0.7, 1.0) * moonGlow * pow(max(cm, 0.0), 300.0);

  // Long, thin clouds, lit from the sun's side.
  if (e > 0.0 && e < 0.72) {
    float c = texture2D(cloudMap, vec2(az / (2.0 * PI) + 0.5, e / 0.72)).r;
    vec3 tint = mix(cloudShade, cloudLit, pow(max(cs, 0.0) * 0.5 + 0.5, 3.0));
    col = mix(col, tint, c * clouds);
  }

  // Below the horizon there is only the plain, lost in haze.
  col = mix(col, ground, 1.0 - smoothstep(-0.04, 0.0, e));

  // Two ridges of hills, the near one darker, and the town at their feet.
  float v = (e + 5.0 * PI / 180.0) / (20.0 * PI / 180.0);
  if (mapped < 0.5 && v > 0.0 && v < 1.0) {
    vec3 land = texture2D(landMap, vec2(az / (2.0 * PI) + 0.5, v)).rgb;
    col = mix(col, farHill, land.r);
    col = mix(col, nearHill, land.g);
    col += vec3(1.0, 0.72, 0.42) * land.b * town;
  }

  gl_FragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------- the layers ---

function layer(scene, name, w, h, paint) {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
  const ctx = tex.getContext();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  paint(ctx, w, h);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/** The whole sky in right ascension and declination, with the Milky Way across it. */
function starMap(scene) {
  return layer(scene, 'sky-stars', 2048, 1024, (ctx, w, h) => {
    const rand = rng(1607);
    const at = (ra, dec) => [(ra / (Math.PI * 2)) * w, (0.5 - dec / Math.PI) * h];
    // The galactic plane: a great circle tilted 62.9 degrees, crossing the equator at 282.9 degrees.
    const node = 282.86 * DEG;
    const tilt = 62.87 * DEG;
    for (let i = 0; i < 9000; i++) {
      const ra = rand() * Math.PI * 2;
      const band = Math.atan(Math.tan(tilt) * Math.sin(ra - node));
      const dec = band + (rand() + rand() + rand() - 1.5) * 0.16;
      const [x, y] = at(ra, dec);
      ctx.fillStyle = `rgba(190,200,255,${0.03 + rand() * 0.05})`;
      const s = 2 + rand() * 7;
      ctx.fillRect(x - s / 2, y - s / 2, s, s * 0.7);
    }
    // Stars: many faint ones, a few bright. Even over the sphere, not over the map.
    for (let i = 0; i < 4200; i++) {
      const ra = rand() * Math.PI * 2;
      const dec = Math.asin(rand() * 2 - 1);
      const [x, y] = at(ra, dec);
      const bright = Math.pow(rand(), 6);
      const warm = rand();
      const r = Math.round(200 + warm * 55);
      const b = Math.round(255 - warm * 70);
      ctx.fillStyle = `rgba(${r},230,${b},${0.25 + bright * 0.75})`;
      const s = 1.2 + bright * 2.4;
      // Stretch towards the poles, where the map squeezes the sky.
      const sx = Math.min(8, s / Math.max(0.15, Math.cos(dec)));
      ctx.fillRect(x - sx / 2, y - s / 2, sx, s);
    }
  });
}

/** Long, thin clouds, as coverage in the red channel. Bottom of the map is the horizon. */
function cloudMap(scene) {
  return layer(scene, 'sky-clouds', 1024, 256, (ctx, w, h) => {
    const rand = rng(301);
    for (let i = 0; i < 38; i++) {
      const cx = rand() * w;
      const e = Math.pow(rand(), 1.6) * 0.7; // most clouds sit low
      const cy = h * (1 - e);
      const len = 60 + rand() * 220;
      const thick = 2 + rand() * 9 * (1 - e * 0.5);
      const a = 0.25 + rand() * 0.35;
      for (const dx of [-w, 0, w]) {
        const g = ctx.createRadialGradient(cx + dx, cy, 0, cx + dx, cy, len / 2);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save();
        ctx.translate(cx + dx, cy);
        ctx.scale(1, thick / len);
        ctx.translate(-cx - dx, -cy);
        ctx.fillStyle = g;
        ctx.fillRect(cx + dx - len / 2, cy - len / 2, len, len);
        ctx.restore();
      }
    }
  });
}

/**
 * The land around the house, from 5 degrees below the horizon to 15 above:
 * far ridge in red, near ridge in green, town windows in blue.
 */
function landMap(scene) {
  return layer(scene, 'sky-land', 2048, 256, (ctx, w, h) => {
    const rand = rng(509);
    const perDeg = h / 20;
    const horizonY = h - 5 * perDeg;
    const ridge = (baseDeg, ampDeg, phases) => {
      const ys = [];
      for (let x = 0; x <= w; x += 2) {
        const a = (x / w) * Math.PI * 2;
        let y = 0;
        phases.forEach(([f, p, k]) => (y += Math.sin(a * f + p) * k));
        ys.push(horizonY - (baseDeg + y * ampDeg) * perDeg);
      }
      return ys;
    };
    const fill = (ys, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ys.forEach((y, i) => ctx.lineTo(i * 2, y));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };
    ctx.globalCompositeOperation = 'lighter';
    // Whole-number frequencies, so each ridge line meets itself at the seam.
    fill(ridge(4.6, 2.8, [[3, 0.4, 1], [7, 1.9, 0.5], [13, 4.2, 0.28], [29, 2.2, 0.1]]), 'rgb(255,0,0)');
    const near = ridge(1.8, 1.9, [[4, 2.6, 1], [9, 0.3, 0.55], [17, 5.1, 0.3], [37, 1.2, 0.12]]);
    fill(near, 'rgb(0,255,0)');
    // The town: warm windows in clusters along the foot of the hills.
    for (let i = 0; i < 1500; i++) {
      const a = rand();
      const cluster = 0.5 + 0.5 * Math.sin(a * Math.PI * 2 * 5 + 1.3) * Math.sin(a * Math.PI * 2 * 2 + 0.4);
      if (rand() > cluster * 0.9 + 0.08) continue;
      const x = a * w;
      const top = near[Math.min(near.length - 1, Math.round(x / 2))];
      const y = Math.max(top + 2, horizonY - 1 - rand() * rand() * 4 * perDeg);
      ctx.fillStyle = `rgba(0,0,255,${0.45 + rand() * 0.55})`;
      const s = rand() > 0.9 ? 2.2 : 1.4;
      ctx.fillRect(x, y, s, s);
    }
  });
}

// -------------------------------------------------------- reflections ---

/**
 * A small painted cubemap of the sky as it is now, for the reflections and the
 * soft fill light of every material. The north face carries the lit house,
 * which the wet driveway mirrors, once the lamps are bright enough to show.
 */
function paintEnvironment(scene, look, onReady) {
  const S = 48;
  const faceDir = [
    (x, y) => [1, -y, -x], // +x
    (x, y) => [x, 1, y], // +y
    (x, y) => [x, -y, 1], // +z
    (x, y) => [-1, -y, x], // -x
    (x, y) => [x, -1, -y], // -y
    (x, y) => [-x, -y, -1], // -z
  ];
  const urls = faceDir.map((dirOf, f) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const [dx, dy, dz] = dirOf((2 * (i + 0.5)) / S - 1, (2 * (j + 0.5)) / S - 1);
        const len = Math.hypot(dx, dy, dz);
        const col = skyColor(look, dx / len, dy / len, dz / len);
        const k = (j * S + i) * 4;
        img.data[k] = Math.min(255, col[0] * 255);
        img.data[k + 1] = Math.min(255, col[1] * 255);
        img.data[k + 2] = Math.min(255, col[2] * 255);
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (f === 2 && look.lamps > 0.5) {
      ctx.globalAlpha = Math.min(1, (look.lamps - 0.5) * 2);
      ctx.fillStyle = '#ffb872';
      ctx.fillRect(4, 11, 30, 5); // upstairs windows
      ctx.fillRect(3, 19, 42, 6); // and the ground floor, lit from end to end
    }
    return c.toDataURL('image/png');
  });
  const cube = new CubeTexture('', scene, null, false, urls, () => onReady(cube));
  cube.gammaSpace = true;
  return cube;
}

/** The shader's gradient, in plain JavaScript, for painting the reflections. */
function skyColor(look, x, y, z) {
  if (y < -0.02) return look.fog.map((v) => v * 0.7);
  const flat = Math.hypot(x, z) || 1;
  const sf = Math.hypot(look.sunDir[0], look.sunDir[2]) || 1;
  const side = Math.pow(((x * look.sunDir[0] + z * look.sunDir[2]) / flat / sf) * 0.5 + 0.5, 3);
  const low = Math.pow(1 - Math.max(Math.asin(y), 0) / (Math.PI / 2), 2.2);
  const cs = Math.max(0, x * look.sunDir[0] + y * look.sunDir[1] + z * look.sunDir[2]);
  const g = look.glow * Math.pow(cs, 6) * 0.6;
  return look.zenith.map((zc, i) => lerp(zc, lerp(look.horizon[i], look.sunside[i], side), low) + look.glowColor[i] * g);
}

// -------------------------------------------------------------- clock ---

/**
 * `?time=21:30` pins the host's clock to that time of day (it carries on from
 * there), and `?speed=600` runs it 600 times faster: handy for seeing a whole
 * day go by.
 */
function clockOverride() {
  const params = new URLSearchParams(location.search);
  const m = /^(\d{1,2}):(\d{2})$/.exec(params.get('time') ?? '');
  const speed = Number(params.get('speed'));
  return {
    minutes: m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null,
    speed: Number.isFinite(speed) && speed > 0 ? Math.min(speed, 100_000) : 1,
    since: Date.now(),
  };
}

// ---------------------------------------------------------- the sky ---

export class Sky {
  /**
   * @param stage  what createStage returned
   * @param house  what buildHouse returned
   */
  constructor(stage, house) {
    this.stage = stage;
    this.scene = stage.scene;
    this.house = house;
    this.override = clockOverride();
    this.serverOffset = 0; // how far this machine's clock is behind the server's
    this.ownZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    this.host = null; // { tz, by } while in a room
    this.where = placeForZone(this.ownZone);
    this.look = null; // what is on screen, eased towards `target`
    this.target = null;
    this.sinceAstro = Infinity;
    this.envKey = null;
    this.envBusy = false;

    const sphere = CreateSphere('sky', { diameter: 520, segments: 32, sideOrientation: Mesh.BACKSIDE }, this.scene);
    this.material = new ShaderMaterial('sky', this.scene, 'cospaceSky', {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'zenith', 'horizon', 'sunside', 'ground', 'sunDir', 'moonDir', 'sunDisc', 'glowColor', 'glow', 'stars', 'moonGlow', 'pole', 'meridian', 'east', 'mapped', 'sidereal', 'cloudShade', 'cloudLit', 'clouds', 'farHill', 'nearHill', 'town'],
      samplers: ['starMap', 'cloudMap', 'landMap'],
    });
    this.material.backFaceCulling = false;
    this.material.setVector3('east', new Vector3(...houseDirection([1, 0, 0])));
    this.material.setFloat('mapped', 0);
    this.material.setTexture('starMap', starMap(this.scene));
    this.material.setTexture('cloudMap', cloudMap(this.scene));
    this.material.setTexture('landMap', landMap(this.scene));
    sphere.material = this.material;
    sphere.infiniteDistance = true;
    sphere.isPickable = false;
    sphere.applyFog = false;
    this.sphere = sphere;

    this.update(0);
  }

  /** The room's sky follows this zone. Null goes back to this machine's own. */
  setHost(host) {
    this.host = host?.tz ? host : null;
    this.where = placeForZone(this.host?.tz ?? this.ownZone);
    this.sinceAstro = Infinity; // work it out again now, and ease over to it
  }

  /** The server's clock at the moment a message was sent. */
  noteServerClock(serverNow) {
    if (Number.isFinite(serverNow)) this.serverOffset = serverNow - Date.now();
  }

  /** Now, as a UTC timestamp, on the room's clock. */
  now() {
    const real = Date.now() + this.serverOffset;
    const { minutes, speed, since } = this.override;
    const run = (Date.now() - since) * speed;
    if (minutes === null) return speed === 1 ? real : since + this.serverOffset + run;
    // A pinned time of day: from the host's last midnight, plus how long we have been watching.
    const off = zoneOffset(this.where.tz, real) * 60_000;
    const midnight = Math.floor((real + off) / DAY_MS) * DAY_MS - off;
    return midnight + minutes * 60_000 + run;
  }

  /** What the clock on the wall says at the host's place, and when the sun comes and goes. */
  clock() {
    const ms = this.now();
    const tz = this.where.tz;
    const time = (t) => new Date(t).toLocaleTimeString([], { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    const day = Math.floor(ms / 600_000); // sunrise and sunset barely move: work them out every ten minutes
    if (this.timesKey !== `${tz}|${day}`) {
      this.timesKey = `${tz}|${day}`;
      this.times = sunTimes(ms, this.where.lat, this.where.lon, tz);
      this.times.tomorrow = sunTimes(ms + DAY_MS, this.where.lat, this.where.lon, tz).rise;
    }
    const alt = sunPosition(ms, this.where.lat, this.where.lon).altitude / DEG;
    const { rise, set, tomorrow } = this.times;
    let next;
    if (rise && ms < rise) next = `Sunrise ${time(rise)}`;
    else if (set && ms < set) next = `Sunset ${time(set)}`;
    else if (tomorrow) next = `Sunrise ${time(tomorrow)}`;
    else next = alt > 0 ? 'The sun does not set today' : 'The sun does not rise today';
    return {
      time: time(ms),
      date: new Date(ms).toLocaleDateString([], { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }),
      place: this.where.place,
      by: this.host?.by ?? null,
      up: alt > 0,
      next,
    };
  }

  /** Work out the sky for now: positions, colours and lights. */
  #compute() {
    const ms = this.now();
    const { lat, lon } = this.where;
    const sun = sunPosition(ms, lat, lon);
    const moon = moonPosition(ms, lat, lon);
    const alt = sun.altitude / DEG;
    const look = { ...lightAt(alt) };
    const [zenith, horizon, sunside] = skyAt(alt).slice(1);
    Object.assign(look, { zenith, horizon, sunside, alt });
    look.ground = look.fog;
    look.sunDir = houseDirection(direction(sun));
    look.moonDir = houseDirection(direction(moon));
    const frame = celestialFrame(ms, lat, lon);
    look.sidereal = frame.sidereal;
    look.latitude = frame.latitude;

    // The disc of the sun: white-hot up high, deep orange as it sets.
    const discWarm = smooth(0, 12, alt);
    look.sunDisc = mix([7, 2.6, 0.9], [9, 8.4, 7.6], discWarm).map((v) => v * smooth(-1.2, 0.4, alt));

    // The moon's light, which only counts once the sun is well down.
    const moonUp = smooth(-2, 8, moon.altitude / DEG);
    const dark = smooth(-4, -10, alt);
    look.moonLight = moon.illumination * moonUp * dark;
    look.moonGlow = look.moonLight * 0.6;
    look.stars *= 1 - look.moonLight * 0.45; // a bright moon washes the faint stars out

    // One light carries the shadows: the sun (or its afterglow), or the moon at night.
    const [sunI, sunColor] = sunlightAt(alt).slice(1);
    const moonI = 0.45 * look.moonLight;
    const bySun = sunI >= moonI;
    const from = bySun ? sun : moon;
    // Never lower than 24 degrees: grazing light would stretch the shadows across the county.
    const lightDir = direction({ altitude: Math.max(from.altitude, 24 * DEG), azimuth: from.azimuth });
    look.lightDir = houseDirection(lightDir).map((v) => -v);
    look.lightI = bySun ? sunI : moonI;
    look.lightColor = bySun ? sunColor : [0.62, 0.72, 1];
    if (!bySun && moonI < 0.04) {
      // No moon either: a faint glow from straight above keeps the forms readable.
      look.lightDir = [0.2, -1, 0.3];
      look.lightI = 0.06;
      look.lightColor = [0.55, 0.62, 0.95];
    }
    return look;
  }

  update(dt) {
    // The sun moves a quarter of a degree a minute, so once a second is plenty,
    // unless the clock is running fast.
    this.sinceAstro += dt;
    const fresh = this.sinceAstro >= (this.override.speed > 1 ? 0 : 1);
    if (fresh) {
      this.sinceAstro = 0;
      this.target = this.#compute();
    }
    // Ease towards it, so walking into a friend's room glides into their time of day.
    if (!this.look) this.look = structuredClone(this.target);
    else {
      const k = 1 - Math.exp(-dt * 1.6);
      for (const key of Object.keys(this.target)) {
        const to = this.target[key];
        // Stars turn with the sky; they do not glide.
        this.look[key] = key === 'sidereal' || key === 'latitude' ? to : mix(this.look[key], to, k);
      }
    }
    this.#apply(this.look);
  }

  #apply(look) {
    const m = this.material;
    const v3 = (a) => new Vector3(a[0], a[1], a[2]);
    const c3 = (a) => new Color3(a[0], a[1], a[2]);
    const norm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return v3(a.map((x) => x / l));
    };
    m.setColor3('zenith', c3(look.zenith).toLinearSpace());
    m.setColor3('horizon', c3(look.horizon).toLinearSpace());
    m.setColor3('sunside', c3(look.sunside).toLinearSpace());
    m.setColor3('ground', c3(look.ground).toLinearSpace());
    m.setVector3('sunDir', norm(look.sunDir));
    m.setVector3('moonDir', norm(look.moonDir));
    m.setColor3('sunDisc', c3(look.sunDisc));
    m.setColor3('glowColor', c3(look.glowColor));
    m.setFloat('glow', look.glow);
    m.setFloat('stars', look.stars);
    m.setFloat('moonGlow', look.moonGlow);
    const phi = look.latitude;
    m.setVector3('pole', v3(houseDirection([0, Math.sin(phi), Math.cos(phi)])));
    m.setVector3('meridian', v3(houseDirection([0, Math.cos(phi), -Math.sin(phi)])));
    m.setFloat('sidereal', look.sidereal);
    m.setColor3('cloudShade', c3(look.cloudShade).toLinearSpace());
    m.setColor3('cloudLit', c3(look.cloudLit).toLinearSpace());
    m.setFloat('clouds', look.clouds);
    m.setColor3('farHill', c3(look.farHill).toLinearSpace());
    m.setColor3('nearHill', c3(look.nearHill).toLinearSpace());
    m.setFloat('town', look.town);

    const { scene, stage, house } = this;
    scene.fogColor.copyFromFloats(...look.fog);
    scene.fogDensity = look.fogDensity;
    scene.environmentIntensity = look.env;

    house.hemi.intensity = look.hemi;
    house.hemi.diffuse.copyFromFloats(...look.hemiSky);
    house.hemi.groundColor.copyFromFloats(...look.hemiGround);
    const dir = norm(look.lightDir);
    house.sun.direction.copyFrom(dir);
    house.sun.position.copyFrom(dir.scale(-40).addInPlaceFromFloats(0, 2, 0));
    house.sun.intensity = look.lightI;
    house.sun.diffuse.copyFromFloats(...look.lightColor);
    house.sun.specular.copyFromFloats(...look.lightColor);
    house.setDaylight(look.lamps, look.pools);

    const ip = stage.pipeline.imageProcessing;
    ip.exposure = look.exposure;
    if (ip.colorCurves) ip.colorCurves.shadowsDensity = look.violet;
    stage.pipeline.bloomThreshold = look.bloom;

    // Repaint the reflections when the light has moved on enough to notice.
    const key = [Math.round(look.alt / 1.5), Math.round(Math.atan2(look.sunDir[0], look.sunDir[2]) / (8 * DEG)), Math.round(look.lamps * 4)].join('|');
    if (key !== this.envKey && !this.envBusy) {
      this.envKey = key;
      this.envBusy = true;
      const snapshot = structuredClone(look);
      paintEnvironment(scene, snapshot, (cube) => {
        const old = scene.environmentTexture;
        scene.environmentTexture = cube;
        if (old && old !== cube) old.dispose();
        this.envBusy = false;
      });
    }
  }
}
