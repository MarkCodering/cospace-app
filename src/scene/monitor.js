// The big screen in the living room. Idle, it is the house dashboard (the
// host's clock, invite code, who is in).
// When someone shares their screen it shows that stream, and the light it throws
// into the room follows the picture, ambilight style.
//
// As a TV it works differently, because a YouTube (or Vimeo, or Twitch) player
// can only live in the page, never in a WebGL texture. So the screen becomes a
// window: it is drawn fully transparent, and the real player sits behind the
// canvas, bent into the screen's perspective with a CSS transform. Anything in
// front of the screen (people, the sofa, a lamp) still covers it properly.

import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { VideoTexture } from '@babylonjs/core/Materials/Textures/videoTexture';
import '@babylonjs/core/Engines/Extensions/engine.videoTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Effect } from '@babylonjs/core/Materials/effect';

import { MONITOR } from './layout.js';
import { drawMark } from './textures.js';

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = '"Avenir Next", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
const IDLE_GLOW = new Color3(0.55, 0.68, 1);

// Writes nothing but "see through me": zero colour, zero alpha, depth as usual.
Effect.ShadersStore.cospaceWindowVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
void main(void) { gl_Position = worldViewProjection * vec4(position, 1.0); }`;
Effect.ShadersStore.cospaceWindowFragmentShader = `
precision highp float;
void main(void) { gl_FragColor = vec4(0.0); }`;

export class Monitor {
  /** @param house  what buildHouse returned */
  constructor(scene, house) {
    this.scene = scene;
    this.light = house.screenGlow;
    this.tv = false; // the TV has something on (and nobody is presenting over it)
    this.tvPlaying = false;
    this.clock = 0;
    this.info = { roomName: 'San Venturo Bay', code: '', people: [] };
    this.video = null;
    this.videoTexture = null;
    this.presenterName = '';
    this.minute = '';
    this.clockFn = null; // where the time on the dashboard comes from (the room's sky)
    this.clockCheck = 0;
    this.sampleClock = 0;
    this.glow = IDLE_GLOW.clone();
    this.glowTarget = IDLE_GLOW.clone();
    this.intensity = 8;
    this.intensityTarget = 8;

    const { w, h, x, y, z } = MONITOR;
    const bezel = CreateBox('monitor-bezel', { width: w + 0.1, height: h + 0.1, depth: 0.08 }, scene);
    bezel.position.set(x, y, z + 0.05);
    bezel.material = house.materials.black;
    bezel.receiveShadows = true;
    bezel.isPickable = false;
    house.adopt(bezel, 'living');

    // Black backing so letterboxed video sits on a dark panel.
    const back = CreatePlane('monitor-back', { width: w, height: h }, scene);
    back.position.set(x, y, z);
    const backMat = new StandardMaterial('monitor-back', scene);
    backMat.disableLighting = true;
    backMat.diffuseColor = Color3.Black();
    backMat.specularColor = Color3.Black();
    backMat.emissiveColor = new Color3(0.004, 0.004, 0.005);
    back.material = backMat;
    back.isPickable = false;

    this.screen = CreatePlane('monitor-screen', { width: w, height: h }, scene);
    this.screen.position.set(x, y, z - 0.004);
    this.screen.isPickable = false;
    this.material = new StandardMaterial('monitor-screen', scene);
    this.material.disableLighting = true;
    this.material.diffuseColor = Color3.Black();
    this.material.specularColor = Color3.Black();
    this.screen.material = this.material;

    this.window = new ShaderMaterial('monitor-window', scene, 'cospaceWindow', { attributes: ['position'], uniforms: ['worldViewProjection'] });

    this.idle = new DynamicTexture('monitor-idle', { width: 1600, height: 900 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    this.idle.anisotropicFilteringLevel = 8;
    this.material.emissiveTexture = this.idle;
    this.idle.level = 1.25;

    // 8x8 scratch canvas for reading the average colour of the picture.
    this.probe = document.createElement('canvas');
    this.probe.width = this.probe.height = 8;
    this.probeCtx = this.probe.getContext('2d', { willReadFrequently: true });

    this.#drawIdle();
  }

  /** Show the time from `fn` (see Sky.clock) instead of this machine's. */
  setClock(fn) {
    this.clockFn = fn;
    if (!this.video) this.#drawIdle();
  }

  setInfo(info) {
    Object.assign(this.info, info);
    if (!this.video) this.#drawIdle();
  }

  /** Put a live stream on the monitor, or pass null to go back to the dashboard. */
  setStream(stream, presenterName = '') {
    if (this.videoTexture) {
      this.material.emissiveTexture = this.idle;
      this.videoTexture.dispose();
      this.videoTexture = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video.remove();
      this.video = null;
    }
    this.screen.scaling.set(1, 1, 1);
    this.presenterName = presenterName;
    this.#pickMaterial();

    if (!stream) {
      this.glowTarget = IDLE_GLOW.clone();
      this.intensityTarget = 8;
      this.#drawIdle();
      return;
    }

    const video = document.createElement('video');
    video.muted = true; // audio is routed separately, see rtc.js
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;
    video.style.display = 'none';
    document.body.appendChild(video);
    video.play().catch(() => {});
    this.video = video;

    const attach = () => {
      if (this.video !== video || this.videoTexture) return;
      this.videoTexture = new VideoTexture('monitor-video', video, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE, { autoPlay: true, autoUpdateTexture: true });
      // Just under the bloom threshold: a white document must not glow into mush.
      this.videoTexture.level = 0.78;
      this.material.emissiveTexture = this.videoTexture;
      this.#fit();
    };
    if (video.readyState >= 2 && video.videoWidth) attach();
    else video.addEventListener('loadeddata', attach, { once: true });
    video.addEventListener('resize', () => this.#fit());
    this.intensityTarget = 10;
    this.#pickMaterial();
  }

  /** Turn the screen into the window the TV shows through (or back into a screen). */
  setTv(on, playing = false) {
    this.tvPlaying = on && playing;
    if (this.tv === on) return;
    this.tv = on;
    this.#pickMaterial();
    if (!on && !this.video) {
      this.glowTarget = IDLE_GLOW.clone();
      this.intensityTarget = 8;
      this.#drawIdle();
    }
  }

  /** True while the screen is a window onto the player behind the canvas. */
  get isWindow() {
    return this.tv && !this.video;
  }

  #pickMaterial() {
    this.screen.material = this.isWindow ? this.window : this.material;
  }

  /**
   * The CSS transform that lays a `width` x `height` pixel element exactly over
   * the screen as the camera sees it right now. CSS does the perspective divide
   * itself, so this is simply the scene's own projection with pixels at both ends.
   */
  layerTransform(width, height) {
    const canvas = this.scene.getEngine().getRenderingCanvas();
    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    const { w, h } = MONITOR;
    // Element pixels (origin top left, y down) -> the screen plane's own metres.
    const toPlane = Matrix.FromValues(w / width, 0, 0, 0, 0, -h / height, 0, 0, 0, 0, 1, 0, -w / 2, h / 2, 0, 1);
    // Clip space -> CSS pixels of the canvas.
    const toPage = Matrix.FromValues(vw / 2, 0, 0, 0, 0, -vh / 2, 0, 0, 0, 0, 1, 0, vw / 2, vh / 2, 0, 1);
    const m = toPlane.multiply(this.screen.getWorldMatrix()).multiply(this.scene.getTransformMatrix()).multiply(toPage).m.slice();
    // The element is flat, so depth is of no use to the browser. Dropping it also
    // keeps the matrix well away from anything a compositor might clip.
    m[2] = m[6] = m[14] = 0;
    m[8] = m[9] = m[11] = 0;
    m[10] = 1;
    return `matrix3d(${Array.from(m, (v) => +v.toFixed(7)).join(',')})`;
  }

  /** Letterbox: shrink the picture plane to the video's aspect inside the 16:9 panel. */
  #fit() {
    const v = this.video;
    if (!v || !v.videoWidth) return;
    const panel = MONITOR.w / MONITOR.h;
    const aspect = v.videoWidth / v.videoHeight;
    if (aspect > panel) this.screen.scaling.set(1, panel / aspect, 1);
    else this.screen.scaling.set(aspect / panel, 1, 1);
  }

  update(dt) {
    this.clock += dt;
    if (this.isWindow) {
      // The picture cannot be read back from another site's player, so the glow
      // drifts through cool screen colours on its own, and flickers a little.
      const t = this.clock;
      if (this.tvPlaying) {
        this.glowTarget.set(0.62 + 0.28 * Math.sin(t * 0.31), 0.66 + 0.2 * Math.sin(t * 0.23 + 2), 0.86 + 0.14 * Math.sin(t * 0.17 + 4));
        this.intensityTarget = 15 + 3.5 * Math.sin(t * 1.7) + 2 * Math.sin(t * 4.3 + 1);
      } else {
        this.glowTarget.set(0.7, 0.74, 0.9);
        this.intensityTarget = 9;
      }
    } else if (!this.video) {
      // Tick the clock on the dashboard when the minute (or the host) changes.
      this.clockCheck += dt;
      if (this.clockCheck >= 1) {
        this.clockCheck = 0;
        const c = this.#clockNow();
        if (`${c.time}|${c.place}|${c.next}` !== this.minute) this.#drawIdle();
      }
    } else {
      this.sampleClock += dt;
      if (this.sampleClock > 0.25 && this.video.readyState >= 2) {
        this.sampleClock = 0;
        try {
          this.probeCtx.drawImage(this.video, 0, 0, 8, 8);
          const px = this.probeCtx.getImageData(0, 0, 8, 8).data;
          let r = 0;
          let g = 0;
          let b = 0;
          for (let i = 0; i < px.length; i += 4) {
            r += px[i];
            g += px[i + 1];
            b += px[i + 2];
          }
          const n = px.length / 4;
          const c = new Color3(r / n / 255, g / n / 255, b / n / 255).toLinearSpace();
          const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
          // Keep some colour even for dark frames so the room never goes dead.
          this.glowTarget.set(0.25 + c.r, 0.25 + c.g, 0.25 + c.b);
          this.intensityTarget = 4 + lum * 14;
        } catch {
          /* cross-origin frames cannot be read; keep the last glow */
        }
      }
    }
    const k = 1 - Math.exp(-dt * 4);
    Color3.LerpToRef(this.glow, this.glowTarget, k, this.glow);
    this.intensity += (this.intensityTarget - this.intensity) * k;
    this.light.diffuse.copyFrom(this.glow);
    this.light.specular.copyFrom(this.glow);
    this.light.intensity = this.intensity;
  }

  #clockNow() {
    if (this.clockFn) return this.clockFn();
    const now = new Date();
    return {
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
      date: now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }),
      place: '',
      next: '',
    };
  }

  #drawIdle() {
    const ctx = this.idle.getContext();
    const w = 1600;
    const h = 900;
    const clock = this.#clockNow();
    this.minute = `${clock.time}|${clock.place}|${clock.next}`;

    // Low orbit: black sky, a few stars, and the lit edge of the Earth below.
    ctx.fillStyle = '#04060c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const k = Math.sin(i * 91.7) * 43758.5453;
      const sx = (k - Math.floor(k)) * w;
      const k2 = Math.sin(i * 12.9) * 24634.6345;
      const sy = (k2 - Math.floor(k2)) * h * 0.6;
      ctx.fillStyle = `rgba(230,238,255,${0.2 + (i % 5) * 0.12})`;
      ctx.fillRect(sx, sy, i % 9 ? 1.6 : 2.6, i % 9 ? 1.6 : 2.6);
    }
    const cx = w * 0.56;
    const cy = h * 2.62;
    const r = h * 1.92;
    const air = ctx.createRadialGradient(cx, cy, r - 6, cx, cy, r + 150);
    air.addColorStop(0, 'rgba(120,190,255,0.9)');
    air.addColorStop(0.12, 'rgba(70,140,255,0.4)');
    air.addColorStop(1, 'rgba(40,90,220,0)');
    ctx.fillStyle = air;
    ctx.fillRect(0, 0, w, h);
    const earth = ctx.createRadialGradient(cx + 220, cy - r + 40, 0, cx, cy, r);
    earth.addColorStop(0, '#2f6fb3');
    earth.addColorStop(0.12, '#173e73');
    earth.addColorStop(0.3, '#0a1c38');
    earth.addColorStop(1, '#030812');
    ctx.fillStyle = earth;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 26; i++) {
      const k = Math.sin(i * 37.3) * 9731.13;
      const a = -Math.PI / 2 + ((k - Math.floor(k)) - 0.5) * 0.7;
      const d = r - 20 - (i % 6) * 26;
      ctx.fillStyle = `rgba(235,245,255,${0.05 + (i % 4) * 0.03})`;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 90 + (i % 5) * 40, 10 + (i % 3) * 6, a + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(200,230,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // The sun coming up over the limb.
    const sun = ctx.createRadialGradient(w * 0.86, h * 0.79, 0, w * 0.86, h * 0.79, 300);
    sun.addColorStop(0, 'rgba(255,255,255,0.95)');
    sun.addColorStop(0.08, 'rgba(210,230,255,0.55)');
    sun.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    drawMark(ctx, 92, 70, 96, '#e9f1ff', '#6aa8ff');
    ctx.fillStyle = '#f2f6ff';
    ctx.font = `600 62px ${SANS}`;
    ctx.fillText('Rise of Unicorns', 214, 126);
    const brand = ctx.measureText('Rise of Unicorns').width;
    ctx.fillStyle = 'rgba(210,225,255,0.45)';
    ctx.fillRect(214 + brand + 26, 76, 2, 60);
    ctx.fillStyle = 'rgba(225,235,255,0.92)';
    ctx.font = `300 62px ${SANS}`;
    ctx.fillText('Race to Singularity', 214 + brand + 54, 126, w - 96 - (214 + brand + 54));
    // The studio credit, small, under the title.
    ctx.fillStyle = 'rgba(215,228,255,0.6)';
    ctx.font = `500 26px ${SANS}`;
    ctx.fillText('A Mindify AI game', 216, 166);

    ctx.fillStyle = '#f2f6ff';
    ctx.font = `300 190px ${SANS}`;
    ctx.fillText(clock.time, 86, 400);
    ctx.fillStyle = 'rgba(215,228,255,0.8)';
    ctx.font = `400 40px ${SANS}`;
    ctx.fillText(clock.place ? `${clock.date}  ·  ${clock.place}` : clock.date, 96, 462, 900);
    if (clock.next) {
      ctx.fillStyle = 'rgba(255,214,160,0.85)';
      ctx.font = `400 30px ${SANS}`;
      ctx.fillText(clock.next, 96, 510, 900);
    }

    ctx.fillStyle = '#ffd9a8';
    ctx.font = `italic 500 54px ${SERIF}`;
    ctx.fillText(this.info.roomName, 96, 586, 860);

    // Who is here.
    const people = this.info.people.slice(0, 8);
    let x = 96;
    const y = 622;
    ctx.font = `600 30px ${SANS}`;
    for (const p of people) {
      const tw = Math.min(260, ctx.measureText(p.name).width);
      const pw = tw + 76;
      if (x + pw > w - 580) break;
      ctx.fillStyle = 'rgba(200,220,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(x, y, pw, 58, 29);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x + 30, y + 29, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2f6ff';
      ctx.fillText(p.name, x + 54, y + 40, 260);
      x += pw + 14;
    }

    // Invite card on the right.
    if (this.info.code) {
      const bx = w - 96 - 420;
      ctx.fillStyle = 'rgba(6,10,20,0.62)';
      ctx.beginPath();
      ctx.roundRect(bx, 250, 420, 236, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(170,205,255,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(215,228,255,0.75)';
      ctx.font = `600 25px ${SANS}`;
      ctx.fillText('City code', bx + 210, 306);
      ctx.fillStyle = '#f2f6ff';
      ctx.font = `600 88px "SF Mono", "Cascadia Mono", "JetBrains Mono", Menlo, Consolas, monospace`;
      ctx.fillText(this.info.code, bx + 210, 410, 380);
      ctx.fillStyle = 'rgba(215,228,255,0.65)';
      ctx.font = `400 23px ${SANS}`;
      ctx.fillText('Share it to bring founders in', bx + 210, 456);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = 'rgba(225,235,255,0.8)';
    ctx.font = `400 28px ${SANS}`;
    ctx.fillText('Nothing is on. Press V to pick something to watch together.', 96, 846);

    this.idle.update(true);
  }
}
