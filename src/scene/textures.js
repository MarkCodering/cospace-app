// Every surface in the office is painted on a canvas at load time, so the app
// ships no image files and nothing is fetched from a CDN.

import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';

/** Small deterministic PRNG so the room looks the same for everybody. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(scene, name, w, h, paint, { mip = true } = {}) {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, mip, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = tex.getContext();
  paint(ctx, w, h);
  tex.update(true);
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

function speckle(ctx, w, h, rand, count, alpha, dark = true) {
  for (let i = 0; i < count; i++) {
    const v = dark ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * alpha})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
}

const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

export function woodFloor(scene) {
  return canvasTexture(scene, 'tex-floor', 1024, 1024, (ctx, w, h) => {
    const rand = rng(11);
    const rows = 12;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rand() * 300;
      while (x < w) {
        const len = 240 + rand() * 260;
        const hue = 24 + rand() * 8;
        const light = 30 + rand() * 12;
        ctx.fillStyle = hsl(hue, 48 + rand() * 10, light);
        ctx.fillRect(x, r * rh, len, rh);
        // Grain: long, faint streaks running along the plank.
        for (let g = 0; g < 26; g++) {
          const gy = r * rh + rand() * rh;
          ctx.strokeStyle = `rgba(${rand() > 0.5 ? '40,20,8' : '255,220,170'},${0.04 + rand() * 0.09})`;
          ctx.lineWidth = 0.6 + rand() * 1.4;
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.bezierCurveTo(x + len * 0.3, gy + (rand() - 0.5) * 6, x + len * 0.6, gy + (rand() - 0.5) * 6, x + len, gy + (rand() - 0.5) * 4);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(20,10,4,0.55)';
        ctx.fillRect(x + len - 2, r * rh, 2, rh);
        x += len;
      }
      ctx.fillStyle = 'rgba(20,10,4,0.6)';
      ctx.fillRect(0, r * rh, w, 2);
    }
    speckle(ctx, w, h, rand, 5000, 0.12);
  });
}

export function brick(scene) {
  return canvasTexture(scene, 'tex-brick', 1024, 1024, (ctx, w, h) => {
    const rand = rng(23);
    ctx.fillStyle = '#5b4a40';
    ctx.fillRect(0, 0, w, h);
    const rows = 16;
    const cols = 6;
    const bh = h / rows;
    const bw = w / cols;
    const m = 5;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + off;
        const hue = 14 + rand() * 12;
        const sat = 26 + rand() * 16;
        const light = rand() < 0.12 ? 24 + rand() * 6 : 34 + rand() * 13;
        ctx.fillStyle = hsl(hue, sat, light);
        ctx.fillRect(x + m / 2, r * bh + m / 2, bw - m, bh - m);
        // A soft top highlight and bottom shade fake some depth without a normal map.
        ctx.fillStyle = 'rgba(255,225,190,0.07)';
        ctx.fillRect(x + m / 2, r * bh + m / 2, bw - m, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x + m / 2, (r + 1) * bh - m / 2 - 3, bw - m, 3);
      }
    }
    speckle(ctx, w, h, rand, 9000, 0.2);
    speckle(ctx, w, h, rand, 2500, 0.1, false);
  });
}

export function slats(scene) {
  return canvasTexture(scene, 'tex-slats', 512, 512, (ctx, w, h) => {
    const rand = rng(37);
    const n = 16;
    const sw = w / n;
    for (let i = 0; i < n; i++) {
      const g = ctx.createLinearGradient(i * sw, 0, (i + 1) * sw, 0);
      const light = 25 + rand() * 6;
      g.addColorStop(0, hsl(24, 40, light + 7));
      g.addColorStop(0.62, hsl(23, 42, light));
      g.addColorStop(0.7, '#090605');
      g.addColorStop(1, '#090605');
      ctx.fillStyle = g;
      ctx.fillRect(i * sw, 0, sw, h);
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = `rgba(255,210,160,${rand() * 0.05})`;
        ctx.fillRect(i * sw + rand() * sw * 0.6, 0, 1, h);
      }
    }
  });
}

export function plaster(scene) {
  return canvasTexture(scene, 'tex-plaster', 512, 512, (ctx, w, h) => {
    const rand = rng(41);
    ctx.fillStyle = '#d8c3a5';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 20 + rand() * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = rand() > 0.5 ? '255,240,215' : '120,90,60';
      g.addColorStop(0, `rgba(${tone},${0.03 + rand() * 0.04})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(ctx, w, h, rand, 6000, 0.07);
  });
}

export function rug(scene) {
  return canvasTexture(scene, 'tex-rug', 1024, 704, (ctx, w, h) => {
    const rand = rng(53);
    ctx.fillStyle = '#74352a';
    ctx.fillRect(0, 0, w, h);
    const frame = (inset, color, lw) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    frame(26, '#e2c391', 10);
    frame(52, '#2c3a3d', 22);
    frame(84, '#e2c391', 5);
    // Field of diamonds.
    const cols = 9;
    const rows = 5;
    const fx = 120;
    const fy = 120;
    const cw = (w - fx * 2) / cols;
    const ch = (h - fy * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = fx + cw * (c + 0.5);
        const cy = fy + ch * (r + 0.5);
        const diamond = (s, color) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(cx, cy - (ch / 2) * s);
          ctx.lineTo(cx + (cw / 2) * s, cy);
          ctx.lineTo(cx, cy + (ch / 2) * s);
          ctx.lineTo(cx - (cw / 2) * s, cy);
          ctx.closePath();
          ctx.fill();
        };
        diamond(0.92, (r + c) % 2 ? '#c9793e' : '#a84a2b');
        diamond(0.56, '#e2c391');
        diamond(0.28, '#2c3a3d');
      }
    }
    // Weave: fine horizontal threads plus worn patches.
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + rand() * 0.07})`;
      ctx.fillRect(0, y, w, 1);
    }
    speckle(ctx, w, h, rand, 9000, 0.16);
    speckle(ctx, w, h, rand, 4000, 0.1, false);
  });
}

/** Golden-hour sky with a skyline, seen through the west windows. */
export function sunsetBackdrop(scene) {
  return canvasTexture(
    scene,
    'tex-sky',
    2048,
    1024,
    (ctx, w, h) => {
      const rand = rng(67);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#27335e');
      sky.addColorStop(0.28, '#6f4f86');
      sky.addColorStop(0.5, '#d9705a');
      sky.addColorStop(0.66, '#f6a25a');
      sky.addColorStop(0.78, '#ffcf7e');
      sky.addColorStop(1, '#ffdf9a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      // The sun, low and a little north of centre.
      const sx = w * 0.6;
      const sy = h * 0.7;
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.6);
      glow.addColorStop(0, 'rgba(255,250,225,1)');
      glow.addColorStop(0.06, 'rgba(255,238,180,0.95)');
      glow.addColorStop(0.28, 'rgba(255,180,100,0.4)');
      glow.addColorStop(1, 'rgba(255,140,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      // Streaky clouds catching the light.
      for (let i = 0; i < 30; i++) {
        const cx = rand() * w;
        const cy = h * (0.12 + rand() * 0.5);
        const cw = 200 + rand() * 500;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cw);
        g.addColorStop(0, `rgba(255,${130 + rand() * 70},${110 + rand() * 60},${0.12 + rand() * 0.18})`);
        g.addColorStop(1, 'rgba(255,170,130,0)');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, 0.08 + rand() * 0.07);
        ctx.translate(-cx, -cy);
        ctx.fillStyle = g;
        ctx.fillRect(cx - cw, cy - cw, cw * 2, cw * 2);
        ctx.restore();
      }
      // Skyline, seen from a few floors up: a hazy far layer and a darker near
      // one with lit windows, both kept low so the windows are mostly sky.
      const layer = (base, minH, maxH, minW, maxW, color, lit) => {
        let x = 0;
        while (x < w) {
          const bw = minW + rand() * (maxW - minW);
          const bh = minH + rand() * (maxH - minH) * (rand() < 0.15 ? 1.6 : 1);
          ctx.fillStyle = color;
          ctx.fillRect(x, base - bh, bw, bh + 4);
          if (lit) {
            for (let wy = base - bh + 6; wy < base - 5; wy += 8) {
              for (let wx = x + 4; wx < x + bw - 5; wx += 7) {
                if (rand() < 0.28) {
                  ctx.fillStyle = `rgba(255,${205 + rand() * 40},${130 + rand() * 60},${0.55 + rand() * 0.45})`;
                  ctx.fillRect(wx, wy, 3, 4);
                }
              }
            }
          }
          x += bw + rand() * 8;
        }
      };
      layer(h * 0.8, 14, 60, 18, 50, 'rgba(176,104,92,0.6)', false);
      layer(h * 0.83, 18, 84, 22, 64, 'rgba(112,60,70,0.85)', false);
      layer(h * 0.87, 24, 110, 26, 72, '#3a2530', true);
      ctx.fillStyle = '#2a1b22';
      ctx.fillRect(0, h * 0.87, w, h * 0.13);
    },
    { mip: false },
  );
}

/** Warm neon script for the brick wall. */
export function neonSign(scene, text) {
  return canvasTexture(
    scene,
    'tex-neon',
    1024,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = 'italic 600 150px "Snell Roundhand", "Brush Script MT", "Segoe Script", "Apple Chancery", cursive';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(255,120,70,0.9)';
      ctx.shadowBlur = 34;
      ctx.strokeStyle = 'rgba(255,150,95,0.95)';
      ctx.lineWidth = 9;
      ctx.strokeText(text, w / 2, h / 2);
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#fff3e4';
      ctx.lineWidth = 3;
      ctx.strokeText(text, w / 2, h / 2);
    },
    { mip: false },
  );
}

/** Soft round sprite for dust motes. */
export function moteSprite(scene) {
  return canvasTexture(
    scene,
    'tex-mote',
    64,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,240,210,0.5)');
      g.addColorStop(1, 'rgba(255,220,170,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { mip: false },
  );
}

/** Gradient used on the fake light shafts: bright at the window, gone by the floor. */
export function shaftGradient(scene) {
  return canvasTexture(
    scene,
    'tex-shaft',
    8,
    256,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { mip: false },
  );
}

/**
 * A tiny painted cubemap standing in for an HDRI, so PBR surfaces pick up warm
 * window light on one side and the cool screen on the other.
 */
export function roomEnvironment(scene) {
  const face = (paint) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    paint(ctx, 64);
    return c.toDataURL('image/png');
  };
  const wall = (top, bottom) => (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  };
  const px = face(wall('#3a2418', '#4a2c1c')); // east: brick, lamps
  const nx = face((ctx, s) => {
    wall('#5a3a26', '#6b4024')(ctx, s);
    ctx.fillStyle = '#ffd9a0';
    for (const x of [6, 25, 44]) ctx.fillRect(x, 8, 14, 42); // the three windows
  });
  const py = face(wall('#24160f', '#24160f')); // ceiling
  const ny = face(wall('#5a3a22', '#5a3a22')); // floor bounce
  const pz = face((ctx, s) => {
    wall('#1c120d', '#2a1a12')(ctx, s);
    ctx.fillStyle = '#9db4c8';
    ctx.fillRect(16, 14, 32, 22); // the monitor
  });
  const nz = face(wall('#4a3020', '#55361f')); // south
  const cube = new CubeTexture('', scene, null, false, [px, py, pz, nx, ny, nz]);
  cube.gammaSpace = true;
  return cube;
}
