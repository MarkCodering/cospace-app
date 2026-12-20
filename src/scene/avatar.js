// A small, friendly bean of a character: capsule body in the player's colour,
// round head, name plate, speech bubble. Used for both the local player and peers.

import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SEATS, LEVEL_H, floorHeight } from './layout.js';
import { blobShadow } from './textures.js';

// Enough for every lamp on one floor of the house, plus the sky and the afterglow.
const LIGHTS = 10;

const UI_FONT = '"Avenir Next", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
const CREAM = Color3.FromHexString('#f3e6d0').toLinearSpace();

function billboard(scene, name, w, h, texW, texH) {
  const tex = new DynamicTexture(`${name}-tex`, { width: texW, height: texH }, scene, true);
  tex.hasAlpha = true;
  const mat = new StandardMaterial(`${name}-mat`, scene);
  mat.disableLighting = true;
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveTexture.level = 0.82;
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  const plane = CreatePlane(name, { width: w, height: h }, scene);
  plane.material = mat;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  plane.renderingGroupId = 1;
  return { plane, tex, mat, ctx: tex.getContext() };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxWidth, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (let word of words) {
    // Break words that are wider than the bubble on their own.
    while (ctx.measureText(word).width > maxWidth) {
      let cut = word.length - 1;
      while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut--;
      if (line) lines.push(line);
      lines.push(word.slice(0, cut));
      line = '';
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.{0,2}$/, '')}…`;
  }
  return lines;
}

export const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

/** One soft contact-shadow material for everybody. */
const blobs = new WeakMap();
function blobMaterial(scene) {
  if (!blobs.has(scene)) {
    const mat = new StandardMaterial('blob', scene);
    mat.disableLighting = true;
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.emissiveColor = Color3.Black();
    mat.opacityTexture = blobShadow(scene);
    mat.disableDepthWrite = true;
    blobs.set(scene, mat);
  }
  return blobs.get(scene);
}

export class Avatar {
  /** @param house  what buildHouse returned: the shadow caster list and the lamps */
  constructor(scene, house, { id, name, color, isLocal = false, x = 0, z = 0, yaw = 0, level = 0 }) {
    this.scene = scene;
    this.house = house;
    this.shadow = house.shadow;
    this.id = id;
    this.name = name;
    this.color = color;
    this.isLocal = isLocal;

    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.level = level; // 0 downstairs, 1 upstairs
    this.lit = -1;
    this.anim = 0; // 0 idle, 1 walking, 2 sitting
    this.seat = -1;
    this.target = { x, z, yaw };
    this.mic = false;
    this.speaking = false;

    this.phase = Math.random() * 6;
    this.walkBlend = 0;
    this.sitBlend = 0;
    this.blinkAt = 2 + Math.random() * 4;
    this.bubbleLife = 0;
    this.emotes = [];
    this.clock = 0;

    this.#build();
    this.#drawLabel();
    this.root.position.set(x, floorHeight(x, z, level), z);
    this.root.rotation.y = yaw;
  }

  #build() {
    const scene = this.scene;
    const base = Color3.FromHexString(this.color).toLinearSpace();

    this.root = new TransformNode(`avatar-${this.id}`, scene);
    this.rig = new TransformNode(`rig-${this.id}`, scene); // bobs and leans; the root only moves
    this.rig.parent = this.root;

    const bodyMat = new PBRMaterial(`body-${this.id}`, scene);
    bodyMat.albedoColor = base;
    bodyMat.roughness = 0.55;
    bodyMat.metallic = 0;
    bodyMat.environmentIntensity = 0.6;
    bodyMat.maxSimultaneousLights = LIGHTS;
    const headMat = bodyMat.clone(`head-${this.id}`);
    headMat.albedoColor = Color3.Lerp(base, CREAM, 0.78);
    headMat.roughness = 0.7;
    const darkMat = bodyMat.clone(`dark-${this.id}`);
    darkMat.albedoColor = new Color3(0.012, 0.01, 0.01);
    darkMat.roughness = 0.2;
    const shoeMat = bodyMat.clone(`shoe-${this.id}`);
    shoeMat.albedoColor = Color3.Lerp(base, Color3.Black(), 0.6);
    this.materials = [bodyMat, headMat, darkMat, shoeMat];

    const part = (mesh, mat, x, y, z, parent = this.rig) => {
      mesh.material = mat;
      mesh.position.set(x, y, z);
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      return mesh;
    };

    this.body = part(CreateCapsule('body', { radius: 0.25, height: 0.8, tessellation: 20, subdivisions: 1 }, scene), bodyMat, 0, 0.57, 0);
    this.head = part(CreateSphere('head', { diameter: 0.47, segments: 20 }, scene), headMat, 0, 1.13, 0);
    this.eyes = [-1, 1].map((s) => part(CreateSphere('eye', { diameter: 0.062, segments: 8 }, scene), darkMat, s * 0.088, 0.03, 0.208, this.head));
    this.hands = [-1, 1].map((s) => part(CreateSphere('hand', { diameter: 0.135, segments: 10 }, scene), headMat, s * 0.315, 0.52, 0.02));
    this.feet = [-1, 1].map((s) => {
      const foot = part(CreateSphere('foot', { diameter: 0.2, segments: 10 }, scene), shoeMat, s * 0.115, 0.06, 0.02, this.root);
      foot.scaling.set(0.8, 0.6, 1.2);
      return foot;
    });
    this.parts = [this.body, this.head, ...this.eyes, ...this.hands, ...this.feet];
    for (const mesh of [this.body, this.head, ...this.hands, ...this.feet]) this.shadow.addShadowCaster(mesh);

    // Indoors nothing casts a real shadow, so everyone carries a soft one.
    this.blob = CreatePlane(`blob-${this.id}`, { size: 0.95 }, scene);
    this.blob.rotation.x = Math.PI / 2;
    this.blob.position.y = 0.022;
    this.blob.parent = this.root;
    this.blob.material = blobMaterial(scene);
    this.blob.isPickable = false;

    this.label = billboard(scene, `label-${this.id}`, 1.4, 0.35, 512, 128);
    this.label.plane.parent = this.root;
    this.label.plane.position.y = 1.68;
    // Your own name plate would sit right between you and the monitor.
    if (this.isLocal) this.label.plane.setEnabled(false);

    this.bubble = billboard(scene, `bubble-${this.id}`, 2.0, 1.0, 512, 256);
    this.bubble.plane.parent = this.root;
    this.bubble.plane.setEnabled(false);
  }

  #drawLabel() {
    const { ctx, tex } = this.label;
    const w = 512;
    const h = 128;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `600 46px ${UI_FONT}`;
    const text = this.name;
    const tw = Math.min(380, ctx.measureText(text).width);
    const icon = this.mic ? 46 : 0;
    const pw = tw + 64 + icon;
    const px = (w - pw) / 2;
    roundRect(ctx, px, 24, pw, 80, 40);
    ctx.fillStyle = 'rgba(24,15,10,0.78)';
    ctx.fill();
    ctx.lineWidth = this.speaking ? 7 : 3;
    ctx.strokeStyle = this.speaking ? '#ffd27d' : 'rgba(255,220,180,0.28)';
    ctx.stroke();
    if (this.mic) {
      ctx.fillStyle = this.speaking ? '#ffd27d' : this.color;
      ctx.beginPath();
      ctx.arc(px + 44, 64, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff4e2';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, px + 32 + icon, 67, 380);
    tex.update(true);
  }

  setMic(on) {
    if (this.mic === on) return;
    this.mic = on;
    if (!on) this.speaking = false;
    this.#drawLabel();
  }

  setSpeaking(on) {
    if (this.speaking === on) return;
    this.speaking = on;
    this.#drawLabel();
  }

  /** Show a speech bubble above the avatar for a few seconds. */
  say(text) {
    const { ctx, tex, plane } = this.bubble;
    const w = 512;
    ctx.clearRect(0, 0, w, 256);
    ctx.font = `500 34px ${UI_FONT}`;
    const lines = wrap(ctx, text, w - 80, 4);
    const lh = 44;
    const bw = Math.min(w - 8, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 64);
    const bh = lines.length * lh + 36;
    const bx = (w - bw) / 2;
    const by = 256 - bh - 26;
    roundRect(ctx, bx, by, bw, bh, 30);
    ctx.fillStyle = 'rgba(255,246,232,0.96)';
    ctx.fill();
    ctx.beginPath(); // tail
    ctx.moveTo(w / 2 - 18, by + bh - 1);
    ctx.lineTo(w / 2, by + bh + 22);
    ctx.lineTo(w / 2 + 18, by + bh - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a1a10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, w / 2, by + 18 + lh * (i + 0.5) + 2));
    tex.update(true);
    this.#scaleBillboards();
    plane.setEnabled(true);
    this.bubble.mat.alpha = 1;
    this.bubbleLife = Math.min(9, 3.5 + text.length * 0.06);
  }

  /** Grow name plates and bubbles with distance so they stay readable across the room. */
  #scaleBillboards() {
    const camera = this.scene.activeCamera;
    const d = camera ? Vector3.Distance(camera.position, this.root.position) : 5;
    const k = Math.min(2.2, Math.max(1, d / 6));
    this.label.plane.scaling.setAll(k);
    this.label.plane.position.y = 1.5 + 0.18 * k;
    this.bubble.plane.scaling.setAll(k);
    // The bubble plane is 1 m tall with the tail at its bottom edge.
    this.bubble.plane.position.y = 1.5 + 0.38 * k + 0.5 * k;
  }

  /** Float an emoji up from the avatar's head. */
  emote(emoji) {
    const e = billboard(this.scene, `emote-${this.id}-${this.clock}`, 0.55, 0.55, 128, 128);
    e.ctx.clearRect(0, 0, 128, 128);
    e.ctx.font = '96px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    e.ctx.textAlign = 'center';
    e.ctx.textBaseline = 'middle';
    e.ctx.fillText(emoji, 64, 72);
    e.tex.update(true);
    e.mat.emissiveTexture.level = 1;
    e.plane.parent = this.root;
    e.plane.position.set((Math.random() - 0.5) * 0.3, 1.9, 0);
    this.emotes.push({ ...e, life: 0, drift: (Math.random() - 0.5) * 0.4 });
  }

  /** Where a remote avatar should be heading. */
  setTarget(x, z, yaw, anim, seat, level = 0) {
    this.target = { x, z, yaw };
    this.anim = anim;
    this.seat = seat;
    this.level = level;
  }

  /** Jump straight to a pose, no easing (used when first placing someone). */
  snap(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.target = { x, z, yaw };
  }

  update(dt) {
    this.clock += dt;
    if (!this.isLocal) {
      const k = 1 - Math.exp(-dt * 12);
      this.x += (this.target.x - this.x) * k;
      this.z += (this.target.z - this.z) * k;
      this.yaw = lerpAngle(this.yaw, this.target.yaw, 1 - Math.exp(-dt * 10));
    }

    const sitting = this.anim === 2 && SEATS[this.seat];
    const walking = this.anim === 1;
    this.walkBlend += ((walking ? 1 : 0) - this.walkBlend) * (1 - Math.exp(-dt * 10));
    this.sitBlend += ((sitting ? 1 : 0) - this.sitBlend) * (1 - Math.exp(-dt * 8));
    if (walking) this.phase += dt * 11;

    // Stand on whatever is underfoot: a floor, a stair, or the seat of a chair.
    const height = sitting ? SEATS[this.seat].l * LEVEL_H + SEATS[this.seat].y : floorHeight(this.x, this.z, this.level);
    const root = this.root;
    root.position.x = this.x;
    root.position.z = this.z;
    root.position.y += (height - root.position.y) * (1 - Math.exp(-dt * 16));
    root.rotation.y = this.yaw;
    this.blob.visibility = 1 - 0.5 * this.sitBlend;
    if (this.lit !== this.level) {
      this.lit = this.level;
      this.house.lightPerson(this.parts, this.level);
    }

    const wb = this.walkBlend;
    const sb = this.sitBlend;
    const step = Math.sin(this.phase);
    const breathe = Math.sin(this.clock * 1.8 + this.phase) * 0.008;
    this.rig.position.y = Math.abs(step) * 0.035 * wb + breathe;
    this.rig.rotation.x = 0.1 * wb - 0.06 * sb;
    this.rig.rotation.z = step * 0.035 * wb;

    this.feet.forEach((foot, i) => {
      const s = i ? 1 : -1;
      foot.position.z = 0.02 + s * step * 0.13 * wb + 0.26 * sb;
      foot.position.y = 0.06 + Math.max(0, s * Math.cos(this.phase)) * 0.07 * wb + 0.08 * sb;
    });
    this.hands.forEach((hand, i) => {
      const s = i ? 1 : -1;
      hand.position.z = 0.02 - s * step * 0.16 * wb + 0.1 * sb;
      hand.position.y = 0.52 + breathe * 2 - 0.06 * sb;
    });

    this.#scaleBillboards();

    // Blink.
    this.blinkAt -= dt;
    const blink = this.blinkAt < 0.12 ? 0.12 : 1;
    if (this.blinkAt < 0) this.blinkAt = 2.5 + Math.random() * 4;
    for (const eye of this.eyes) eye.scaling.y = blink;

    if (this.bubbleLife > 0) {
      this.bubbleLife -= dt;
      this.bubble.mat.alpha = Math.min(1, this.bubbleLife * 2.5);
      if (this.bubbleLife <= 0) this.bubble.plane.setEnabled(false);
    }

    for (let i = this.emotes.length - 1; i >= 0; i--) {
      const e = this.emotes[i];
      e.life += dt;
      const t = e.life / 2.4;
      e.plane.position.y = 1.9 + t * 1.1;
      e.plane.position.x += e.drift * dt;
      const pop = Math.min(1, e.life * 6);
      e.plane.scaling.setAll(pop * (1 + t * 0.25));
      e.mat.alpha = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
      if (t >= 1) {
        e.plane.dispose();
        e.mat.dispose();
        e.tex.dispose();
        this.emotes.splice(i, 1);
      }
    }
  }

  dispose() {
    this.house.lightPerson(this.parts, null);
    this.blob.dispose();
    for (const mesh of [this.body, this.head, ...this.hands, ...this.feet]) this.shadow.removeShadowCaster(mesh);
    for (const e of this.emotes) {
      e.plane.dispose();
      e.mat.dispose();
      e.tex.dispose();
    }
    for (const b of [this.label, this.bubble]) {
      b.plane.dispose();
      b.mat.dispose();
      b.tex.dispose();
    }
    for (const mesh of this.parts) mesh.dispose();
    for (const mat of this.materials) mat.dispose();
    this.rig.dispose();
    this.root.dispose();
  }
}
