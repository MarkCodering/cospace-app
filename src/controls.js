// Movement input: keyboard, tap-to-walk on the floor, and a touch joystick.

import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';

const RUN = 'shift';
const KEYS = {
  w: [0, 1],
  arrowup: [0, 1],
  s: [0, -1],
  arrowdown: [0, -1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

export class Controls {
  constructor(scene, joystick) {
    this.enabled = false;
    this.held = new Set();
    this.stick = { x: 0, y: 0 };
    /** Where a floor tap asked us to walk to, or null. */
    this.destination = null;
    /** The floor the player is on: taps land on that one. */
    this.level = 0;

    window.addEventListener('keydown', (event) => {
      if (!this.enabled || event.target instanceof HTMLInputElement) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === RUN) this.held.add(key);
      if (key in KEYS) {
        this.held.add(key);
        event.preventDefault(); // keep the arrow keys from scrolling anything
      }
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.held.clear());
    document.addEventListener('focusin', (event) => {
      if (event.target instanceof HTMLInputElement) this.held.clear();
    });

    scene.onPointerObservable.add((info) => {
      if (!this.enabled || info.type !== PointerEventTypes.POINTERTAP || info.event.button !== 0) return;
      const pick = scene.pick(scene.pointerX, scene.pointerY, (mesh) => mesh.metadata?.floor === true && mesh.metadata.level === this.level);
      if (pick?.hit) this.destination = { x: pick.pickedPoint.x, z: pick.pickedPoint.z };
    });

    this.#joystick(joystick);
  }

  #joystick(base) {
    const knob = base.querySelector('i');
    let pointer = null;
    const set = (event) => {
      const rect = base.getBoundingClientRect();
      const r = rect.width / 2;
      let x = (event.clientX - rect.left - r) / r;
      let y = (event.clientY - rect.top - r) / r;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      this.stick = { x, y: -y };
      knob.style.transform = `translate(${x * r * 0.55}px, ${y * r * 0.55}px)`;
    };
    const release = (event) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = '';
    };
    base.addEventListener('pointerdown', (event) => {
      pointer = event.pointerId;
      base.setPointerCapture(pointer);
      set(event);
      event.preventDefault();
    });
    base.addEventListener('pointermove', (event) => {
      if (event.pointerId === pointer) set(event);
    });
    base.addEventListener('pointerup', release);
    base.addEventListener('pointercancel', release);
  }

  /** Desired movement in the player's frame: x is strafe right, y is forward. Length <= 1. */
  get move() {
    let x = this.stick.x;
    let y = this.stick.y;
    for (const key of this.held) {
      if (!(key in KEYS)) continue;
      x += KEYS[key][0];
      y += KEYS[key][1];
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y, active: len > 0.08, run: this.held.has(RUN) };
  }
}
