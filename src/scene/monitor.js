// The huge wall monitor. Idle, it is a room dashboard (clock, invite code, who is in).
// When someone shares their screen it shows that stream, and the light it throws
// into the room follows the picture, ambilight style.

import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { VideoTexture } from '@babylonjs/core/Materials/Textures/videoTexture';
import '@babylonjs/core/Engines/Extensions/engine.videoTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';

import { MONITOR } from './layout.js';

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = '"Avenir Next", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
const IDLE_GLOW = new Color3(1, 0.72, 0.5);

export class Monitor {
  constructor(scene, office) {
    this.scene = scene;
    this.light = office.screenGlow;
    this.info = { roomName: 'CoSpace', code: '', people: [] };
    this.video = null;
    this.videoTexture = null;
    this.presenterName = '';
    this.minute = -1;
    this.sampleClock = 0;
    this.glow = IDLE_GLOW.clone();
    this.glowTarget = IDLE_GLOW.clone();
    this.intensity = 7;
    this.intensityTarget = 7;

    const { w, h, y, z } = MONITOR;
    const bezel = CreateBox('monitor-bezel', { width: w + 0.16, height: h + 0.16, depth: 0.09 }, scene);
    bezel.position.set(0, y, z + 0.05);
    bezel.material = office.materials.charcoal;
    bezel.receiveShadows = true;
    bezel.isPickable = false;
    office.shadow.addShadowCaster(bezel);

    // Black backing so letterboxed video sits on a dark panel.
    const back = CreatePlane('monitor-back', { width: w, height: h }, scene);
    back.position.set(0, y, z);
    const backMat = new StandardMaterial('monitor-back', scene);
    backMat.disableLighting = true;
    backMat.diffuseColor = Color3.Black();
    backMat.specularColor = Color3.Black();
    backMat.emissiveColor = new Color3(0.004, 0.004, 0.005);
    back.material = backMat;
    back.isPickable = false;

    this.screen = CreatePlane('monitor-screen', { width: w, height: h }, scene);
    this.screen.position.set(0, y, z - 0.004);
    this.screen.isPickable = false;
    this.material = new StandardMaterial('monitor-screen', scene);
    this.material.disableLighting = true;
    this.material.diffuseColor = Color3.Black();
    this.material.specularColor = Color3.Black();
    this.screen.material = this.material;

    this.idle = new DynamicTexture('monitor-idle', { width: 1600, height: 900 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    this.idle.anisotropicFilteringLevel = 8;
    this.material.emissiveTexture = this.idle;
    this.idle.level = 1.5;

    // 8x8 scratch canvas for reading the average colour of the picture.
    this.probe = document.createElement('canvas');
    this.probe.width = this.probe.height = 8;
    this.probeCtx = this.probe.getContext('2d', { willReadFrequently: true });

    this.#drawIdle();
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

    if (!stream) {
      this.glowTarget = IDLE_GLOW.clone();
      this.intensityTarget = 7;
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
    // Tick the clock on the dashboard once a minute.
    if (!this.video) {
      const minute = new Date().getMinutes();
      if (minute !== this.minute) this.#drawIdle();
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

  #drawIdle() {
    const ctx = this.idle.getContext();
    const w = 1600;
    const h = 900;
    const now = new Date();
    this.minute = now.getMinutes();

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#3a2016');
    bg.addColorStop(0.5, '#6a3118');
    bg.addColorStop(1, '#2b2a3c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.82, h * 0.2, 0, w * 0.82, h * 0.2, h * 0.9);
    sun.addColorStop(0, 'rgba(255,190,110,0.85)');
    sun.addColorStop(0.5, 'rgba(240,120,60,0.28)');
    sun.addColorStop(1, 'rgba(230,110,60,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,225,190,0.7)';
    ctx.font = `600 30px ${SANS}`;
    ctx.fillText('C O S P A C E', 96, 130);

    ctx.fillStyle = '#fff1dc';
    ctx.font = `500 230px ${SERIF}`;
    const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    ctx.fillText(time, 84, 420);

    ctx.fillStyle = 'rgba(255,225,190,0.82)';
    ctx.font = `400 46px ${SERIF}`;
    ctx.fillText(now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), 96, 500);

    ctx.fillStyle = '#ffc98a';
    ctx.font = `italic 500 64px ${SERIF}`;
    ctx.fillText(this.info.roomName, 96, 640, 880);

    // Who is here.
    const people = this.info.people.slice(0, 8);
    let x = 96;
    const y = 724;
    ctx.font = `600 32px ${SANS}`;
    for (const p of people) {
      const tw = Math.min(260, ctx.measureText(p.name).width);
      const pw = tw + 78;
      if (x + pw > w - 96) break;
      ctx.fillStyle = 'rgba(255,240,220,0.12)';
      ctx.beginPath();
      ctx.roundRect(x, y, pw, 62, 31);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x + 32, y + 31, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff1dc';
      ctx.fillText(p.name, x + 58, y + 42, 260);
      x += pw + 16;
    }

    // Invite card on the right.
    if (this.info.code) {
      ctx.fillStyle = 'rgba(20,12,8,0.5)';
      ctx.beginPath();
      ctx.roundRect(w - 96 - 440, 470, 440, 250, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,210,160,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,225,190,0.7)';
      ctx.font = `600 26px ${SANS}`;
      ctx.fillText('INVITATION CODE', w - 96 - 220, 530);
      ctx.fillStyle = '#fff1dc';
      ctx.font = `600 92px "SF Mono", "Cascadia Mono", "JetBrains Mono", Menlo, Consolas, monospace`;
      ctx.fillText(this.info.code, w - 96 - 220, 640, 400);
      ctx.fillStyle = 'rgba(255,225,190,0.6)';
      ctx.font = `400 24px ${SANS}`;
      ctx.fillText('Share it with friends to bring them in', w - 96 - 220, 690);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = 'rgba(255,225,190,0.5)';
    ctx.font = `400 28px ${SANS}`;
    ctx.fillText('Nobody is presenting. Use “Share screen” to put something up here.', 96, 836);

    this.idle.update(true);
  }
}
