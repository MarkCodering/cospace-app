// Every surface of the house is painted on a canvas at load time, so the app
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
    ctx.fillStyle = '#d9d0c2';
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

/** A quiet hand-woven rug: oatmeal, with a darker band near the edge. */
export function rug(scene) {
  return canvasTexture(scene, 'tex-rug', 1024, 704, (ctx, w, h) => {
    const rand = rng(53);
    ctx.fillStyle = '#cfc6b6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a89c88';
    ctx.lineWidth = 10;
    ctx.strokeRect(46, 46, w - 92, h - 92);
    ctx.lineWidth = 3;
    ctx.strokeRect(66, 66, w - 132, h - 132);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(60,48,36,${0.04 + rand() * 0.07})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 7) {
      ctx.fillStyle = `rgba(255,250,240,${rand() * 0.07})`;
      ctx.fillRect(x, 0, 2, h);
    }
    speckle(ctx, w, h, rand, 9000, 0.1);
    speckle(ctx, w, h, rand, 4000, 0.1, false);
  });
}

/** Soft pool of lamp light, laid on the floor under each pendant. */
export function lightPool(scene) {
  return canvasTexture(
    scene,
    'tex-pool',
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,150,70,1)');
      g.addColorStop(0.35, 'rgba(255,140,62,0.5)');
      g.addColorStop(0.7, 'rgba(255,130,56,0.12)');
      g.addColorStop(1, 'rgba(255,124,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { mip: false },
  );
}


const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = '"Avenir Next", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';

/** Board-formed concrete: soft blotches, a few pinholes, faint panel joints. */
export function concrete(scene) {
  return canvasTexture(scene, 'tex-concrete', 512, 512, (ctx, w, h) => {
    const rand = rng(51);
    ctx.fillStyle = '#b3aba0';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 30 + rand() * 110;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = rand() > 0.5 ? '255,250,240' : '60,52,46';
      g.addColorStop(0, `rgba(${v},${0.03 + rand() * 0.05})`);
      g.addColorStop(1, `rgba(${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(ctx, w, h, rand, 5000, 0.12);
    speckle(ctx, w, h, rand, 2500, 0.1, false);
    ctx.fillStyle = 'rgba(40,34,30,0.22)';
    ctx.fillRect(0, 0, w, 2);
    ctx.fillRect(0, 0, 2, h);
    for (const [x, y] of [[40, 40], [w - 40, 40], [40, h - 40], [w - 40, h - 40]]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Large stone slabs with tight joints. One texture tile is two slabs by two. */
export function stoneTiles(scene, name, hue, light, seed) {
  return canvasTexture(scene, `tex-${name}`, 512, 512, (ctx, w, h) => {
    const rand = rng(seed);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = hsl(hue, 7, light + rand() * 5 - 2.5);
        ctx.fillRect((c * w) / 2, (r * h) / 2, w / 2, h / 2);
      }
    }
    for (let i = 0; i < 50; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 20 + rand() * 80;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = rand() > 0.5 ? '255,250,245' : '20,18,22';
      g.addColorStop(0, `rgba(${v},${0.03 + rand() * 0.05})`);
      g.addColorStop(1, `rgba(${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(ctx, w, h, rand, 3000, 0.1);
    ctx.fillStyle = 'rgba(12,10,12,0.75)';
    for (const k of [0, 0.5]) {
      ctx.fillRect(k * w - 1.5, 0, 3, h);
      ctx.fillRect(0, k * h - 1.5, w, 3);
    }
    ctx.fillRect(w - 1.5, 0, 1.5, h);
    ctx.fillRect(0, h - 1.5, w, 1.5);
  });
}

/** Rubber gym flooring: near black, flecked. */
export function gymFloor(scene) {
  return canvasTexture(scene, 'tex-gym', 256, 256, (ctx, w, h) => {
    const rand = rng(63);
    ctx.fillStyle = '#1b1b1e';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rand, 2600, 0.28, false);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, w, h);
  });
}

/** Mown grass at dusk. */
export function grass(scene) {
  return canvasTexture(scene, 'tex-grass', 256, 256, (ctx, w, h) => {
    const rand = rng(67);
    ctx.fillStyle = '#3b4d30';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = `hsla(${95 + rand() * 30}, ${25 + rand() * 20}%, ${16 + rand() * 20}%, 0.6)`;
      ctx.fillRect(rand() * w, rand() * h, 1.5, 2 + rand() * 3);
    }
  });
}

/**
 * The whole sky, as one panorama: violet overhead, rose and apricot at the
 * horizon, two ranges of hills and the lights of a town in the valley.
 */
export function skyDome(scene) {
  return canvasTexture(
    scene,
    'tex-sky',
    2048,
    1024,
    (ctx, w, h) => {
      const rand = rng(301);
      const horizon = h / 2;
      // The dome reads the picture bottom-up, so paint it upside down.
      ctx.translate(0, h);
      ctx.scale(1, -1);
      const g = ctx.createLinearGradient(0, 0, 0, horizon);
      g.addColorStop(0, '#15152e');
      g.addColorStop(0.35, '#2c2454');
      g.addColorStop(0.62, '#5d3a78');
      g.addColorStop(0.8, '#a8557f');
      g.addColorStop(0.92, '#dd8474');
      g.addColorStop(1, '#f3b07a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, horizon);
      ctx.fillStyle = '#3a3050';
      ctx.fillRect(0, horizon, w, h - horizon);

      // Stars, only where the sky is dark enough to show them.
      for (let i = 0; i < 520; i++) {
        const y = rand() * rand() * horizon * 0.62;
        ctx.fillStyle = `rgba(255,244,230,${0.25 + rand() * 0.6})`;
        const s = rand() > 0.93 ? 2.4 : 1.3;
        ctx.fillRect(rand() * w, y, s, s);
      }

      // The afterglow sits in the west, to the left of the house.
      const glow = ctx.createRadialGradient(w * 0.42, horizon, 0, w * 0.42, horizon, w * 0.3);
      glow.addColorStop(0, 'rgba(255,196,128,0.6)');
      glow.addColorStop(0.4, 'rgba(255,140,110,0.24)');
      glow.addColorStop(1, 'rgba(255,120,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, horizon);

      // Long, thin clouds catching the last light from below. Drawn twice so they wrap.
      for (let i = 0; i < 46; i++) {
        const cx = rand() * w;
        const cy = horizon * (0.42 + rand() * 0.5);
        const len = 120 + rand() * 420;
        const thick = 5 + rand() * 20;
        const lit = (cy / horizon - 0.4) / 0.6;
        for (const dx of [-w, 0, w]) {
          const cg = ctx.createRadialGradient(cx + dx, cy, 0, cx + dx, cy, len / 2);
          cg.addColorStop(0, `rgba(${Math.round(150 + lit * 105)},${Math.round(96 + lit * 70)},${Math.round(150 - lit * 20)},${0.2 + rand() * 0.2})`);
          cg.addColorStop(1, 'rgba(120,80,140,0)');
          ctx.save();
          ctx.translate(cx + dx, cy);
          ctx.scale(1, thick / len);
          ctx.translate(-cx - dx, -cy);
          ctx.fillStyle = cg;
          ctx.fillRect(cx + dx - len / 2, cy - len / 2, len, len);
          ctx.restore();
        }
      }

      // Hills. Whole-number frequencies, so the ridge line meets itself at the seam.
      const ridge = (base, amp, phases, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 4) {
          const a = (x / w) * Math.PI * 2;
          let y = 0;
          phases.forEach(([f, p, k]) => (y += Math.sin(a * f + p) * k));
          ctx.lineTo(x, horizon - base - y * amp);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      };
      ridge(26, 16, [[3, 0.4, 1], [7, 1.9, 0.5], [13, 4.2, 0.28], [29, 2.2, 0.1]], '#3b2c56');
      ridge(10, 11, [[4, 2.6, 1], [9, 0.3, 0.55], [17, 5.1, 0.3], [37, 1.2, 0.12]], '#251d3a');

      // The town: a scatter of warm windows along the foot of the hills.
      for (let i = 0; i < 1500; i++) {
        const a = rand();
        const cluster = 0.5 + 0.5 * Math.sin(a * Math.PI * 2 * 5 + 1.3) * Math.sin(a * Math.PI * 2 * 2 + 0.4);
        if (rand() > cluster * 0.9 + 0.08) continue;
        const y = horizon - 2 - rand() * rand() * 22;
        const warm = rand();
        ctx.fillStyle = `rgba(255,${Math.round(170 + warm * 60)},${Math.round(90 + warm * 110)},${0.5 + rand() * 0.5})`;
        const s = rand() > 0.9 ? 2.2 : 1.3;
        ctx.fillRect(a * w, y, s, s);
      }
      const haze = ctx.createLinearGradient(0, horizon - 40, 0, horizon + 6);
      haze.addColorStop(0, 'rgba(255,170,120,0)');
      haze.addColorStop(1, 'rgba(255,170,120,0.2)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizon - 40, w, 46);
    },
    { mip: false },
  );
}

/**
 * A tiny painted cubemap standing in for an HDRI: dusk sky above, a band of
 * afterglow at the horizon, and the lit house to the north, which is what the
 * wet driveway mirrors when you look back at the house from outside.
 */
export function houseEnvironment(scene) {
  const face = (paint) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    paint(ctx, 64);
    return c.toDataURL('image/png');
  };
  const side = (glow) => (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#2a2350');
    g.addColorStop(0.34, '#6a4680');
    g.addColorStop(0.5, glow);
    g.addColorStop(0.56, '#2a2230');
    g.addColorStop(1, '#17141c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  };
  const px = face(side('#c9787a'));
  const nx = face(side('#f0a274'));
  const py = face((ctx, s) => {
    ctx.fillStyle = '#211d44';
    ctx.fillRect(0, 0, s, s);
  });
  const ny = face((ctx, s) => {
    ctx.fillStyle = '#1b1714';
    ctx.fillRect(0, 0, s, s);
  });
  const pz = face((ctx, s) => {
    side('#c9787a')(ctx, s);
    ctx.fillStyle = '#ffb872';
    ctx.fillRect(6, 15, 40, 7); // upstairs windows
    ctx.fillRect(4, 25, 56, 8); // and the ground floor, lit from end to end
    ctx.fillStyle = '#ffe0b0';
    ctx.fillRect(4, 23, 56, 1);
  });
  const nz = face(side('#d98a78'));
  const cube = new CubeTexture('', scene, null, false, [px, py, pz, nx, ny, nz]);
  cube.gammaSpace = true;
  return cube;
}

/** Draw the mark: a letter A picked out as a constellation, stars joined by lines. */
function drawMark(ctx, x, y, size, color = '#ffd9a8', glow = '#ff9a3c') {
  const P = {
    top: [0.5, 0.04], l1: [0.39, 0.3], r1: [0.61, 0.3], l2: [0.29, 0.56], r2: [0.71, 0.56],
    l3: [0.14, 0.94], r3: [0.86, 0.94], mid: [0.5, 0.56], out: [0.93, 0.2], low: [0.5, 0.8],
  };
  const at = (k) => [x + P[k][0] * size, y + P[k][1] * size];
  const lines = [['top', 'l1'], ['l1', 'l2'], ['l2', 'l3'], ['top', 'r1'], ['r1', 'r2'], ['r2', 'r3'], ['l2', 'mid'], ['mid', 'r2'], ['l1', 'mid'], ['mid', 'r1'], ['r1', 'out'], ['mid', 'low']];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = glow;
  ctx.shadowBlur = size * 0.07;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.016);
  for (const [a, b2] of lines) {
    ctx.globalAlpha = a === 'mid' || b2 === 'mid' || b2 === 'out' ? 0.6 : 1;
    ctx.beginPath();
    ctx.moveTo(...at(a));
    ctx.lineTo(...at(b2));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff4e0';
  for (const k of Object.keys(P)) {
    const big = k === 'top' || k === 'l3' || k === 'r3';
    ctx.beginPath();
    ctx.arc(...at(k), size * (big ? 0.04 : k === 'out' || k === 'low' ? 0.02 : 0.03), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
export { drawMark };

/** The mark on its own, glowing, on a transparent ground. */
export function markTexture(scene) {
  return canvasTexture(scene, 'tex-mark', 512, 512, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    drawMark(ctx, w * 0.14, w * 0.12, w * 0.72);
  });
}

/** Lit lettering on a transparent ground. `lines` are [text, size, weight, family, colour]. */
export function lettering(scene, name, w, h, lines, { mark = false, glow = '#ff9a3c', align = 'center' } = {}) {
  return canvasTexture(scene, `tex-${name}`, w, h, (ctx) => {
    ctx.clearRect(0, 0, w, h);
    let left = align === 'center' ? w / 2 : 24;
    if (mark) {
      drawMark(ctx, h * 0.12, h * 0.12, h * 0.76);
      left = h * 1.02;
    }
    ctx.textAlign = mark || align !== 'center' ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = glow;
    const total = lines.reduce((sum, l) => sum + l[1] * 1.22, 0);
    let y = (h - total) / 2;
    for (const [text, size, weight, family, color] of lines) {
      ctx.font = `${weight} ${size}px ${family === 'serif' ? SERIF : SANS}`;
      ctx.fillStyle = color ?? '#ffe6c4';
      ctx.shadowBlur = size * 0.22;
      ctx.fillText(text, left, y + size * 0.61, w - left - 16);
      y += size * 1.22;
    }
  });
}

/** The painting over the bed: ranges of mountains under a pale evening sky. */
export function painting(scene) {
  return canvasTexture(scene, 'tex-painting', 512, 256, (ctx, w, h) => {
    const rand = rng(88);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#d8c8c0');
    sky.addColorStop(0.6, '#f0c9a4');
    sky.addColorStop(1, '#e8a888');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,240,220,0.85)';
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.4, 20, 0, Math.PI * 2);
    ctx.fill();
    ['#b9a3a8', '#8f8296', '#5f5f7c', '#3d4560', '#27304a'].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      let y = h * (0.42 + i * 0.1);
      for (let x = 0; x <= w; x += 16) {
        y += (rand() - 0.5) * (30 - i * 4);
        y = Math.min(h * (0.56 + i * 0.1), Math.max(h * (0.3 + i * 0.1), y));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    });
  });
}

/** A screenful of code, for the monitors in the study. */
export function codeScreen(scene, seed) {
  return canvasTexture(scene, `tex-code${seed}`, 320, 180, (ctx, w, h) => {
    const rand = rng(70 + seed);
    ctx.fillStyle = '#10151d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#19212c';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, 12, 44, h);
    const colors = ['#e8a25c', '#8fb7c9', '#d9c7ad', '#c9793e', '#9bbf8a', '#b99be0'];
    for (let y = 22; y < h - 8; y += 9) {
      let x = 52 + Math.floor(rand() * 3) * 12;
      while (x < w - 60 && rand() > 0.14) {
        const len = 10 + rand() * 44;
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(x, y, len, 3);
        x += len + 6;
      }
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(8, y, 28 * rand() + 4, 3);
    }
  });
}

/** The status board on the garage wall. */
export function garageScreen(scene) {
  return canvasTexture(scene, 'tex-garage', 1024, 512, (ctx, w, h) => {
    const rand = rng(404);
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0d1420');
    bg.addColorStop(1, '#171226');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    drawMark(ctx, 44, 36, 92, '#ffd9a8', '#ff9a3c');
    ctx.fillStyle = '#fff1dc';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 58px ${SERIF}`;
    ctx.fillText('Garage & Maker Zone', 160, 104);
    ctx.fillStyle = 'rgba(255,225,190,0.6)';
    ctx.font = `500 24px ${SANS}`;
    ctx.fillText('Build. Learn. Iterate.', 162, 140);
    const card = (x, y, cw, ch, title) => {
      ctx.fillStyle = 'rgba(255,240,220,0.06)';
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, 14);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,225,190,0.6)';
      ctx.font = `600 20px ${SANS}`;
      ctx.fillText(title, x + 20, y + 34);
    };
    card(44, 180, 300, 290, 'Charging');
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(194, 340, 84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#7fd6a2';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(194, 340, 84, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.82);
    ctx.stroke();
    ctx.fillStyle = '#fff1dc';
    ctx.textAlign = 'center';
    ctx.font = `600 54px ${SANS}`;
    ctx.fillText('82%', 194, 358);
    ctx.textAlign = 'left';
    card(364, 180, 300, 290, 'Print queue');
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(384, 240 + i * 54, 260, 10);
      ctx.fillStyle = ['#e8a25c', '#8fb7c9', '#b99be0', '#7fd6a2'][i];
      ctx.fillRect(384, 240 + i * 54, 260 * (0.25 + rand() * 0.7), 10);
      ctx.fillStyle = 'rgba(255,225,190,0.5)';
      ctx.fillRect(384, 262 + i * 54, 90 + rand() * 80, 5);
    }
    card(684, 180, 296, 290, 'Workshop power');
    ctx.strokeStyle = '#e8a25c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const x = 704 + (i * 256) / 24;
      const y = 400 - (0.3 + 0.5 * Math.sin(i * 0.5) * Math.sin(i * 0.17 + 1) + rand() * 0.2) * 110;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  });
}

/** A soft dark disc: the contact shadow under each person. */
export function blobShadow(scene) {
  return canvasTexture(
    scene,
    'tex-blob',
    64,
    64,
    (ctx, w) => {
      ctx.clearRect(0, 0, w, w);
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.62)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    },
    { mip: false },
  );
}

/** A streak of light: what a lamp leaves on wet stone. */
export function streak(scene) {
  return canvasTexture(
    scene,
    'tex-streak',
    64,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,160,80,0)');
      g.addColorStop(0.12, 'rgba(255,160,80,0.9)');
      g.addColorStop(0.5, 'rgba(255,140,70,0.3)');
      g.addColorStop(1, 'rgba(255,130,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const side = ctx.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,1)');
      side.addColorStop(0.5, 'rgba(0,0,0,0)');
      side.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = side;
      ctx.fillRect(0, 0, w, h);
    },
    { mip: false },
  );
}
