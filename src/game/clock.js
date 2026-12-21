// Real time into game weeks. The clock runs while a career is in play, nothing
// is holding it (a duel, a modal, a venue…) and the player has not paused.

const SPEEDS = [1, 2, 4];

/**
 * @param {ReturnType<import('./store.js').createStore>} store
 * @param {ReturnType<import('./bus.js').createBus>} bus
 * @param {number} weekSeconds real seconds per game week at 1×
 */
export function createClock(store, bus, weekSeconds) {
  const holds = new Set();
  /** @type {Map<string, number>} */
  const caps = new Map();
  let speed = 1; // what the player chose: 0 paused, else 1, 2 or 4
  let resumeTo = 1;
  let fraction = 0; // how far through the current week, 0..1

  const changed = () => bus.emit('clock', clock);

  const clock = {
    speeds: SPEEDS,
    get speed() {
      return speed;
    },
    /** The speed in force right now, after caps (driving caps the clock at 1×). */
    get effective() {
      let s = speed;
      for (const max of caps.values()) s = Math.min(s, max);
      return s;
    },
    get paused() {
      return speed === 0;
    },
    /** Reasons the clock is being held, if any. */
    get holds() {
      return [...holds];
    },
    get running() {
      return Boolean(store.state) && store.state.mode === 'play' && speed > 0 && holds.size === 0;
    },
    /** 0..1 through the current week, for progress rings. */
    get progress() {
      return fraction;
    },
    set(next) {
      next = next === 0 ? 0 : SPEEDS.includes(next) ? next : 1;
      if (next === speed) return;
      if (next) resumeTo = next;
      speed = next;
      changed();
    },
    /** Pause, or resume at the speed in use before the pause. */
    toggle() {
      clock.set(speed ? 0 : resumeTo);
    },
    /** 1× → 2× → 4× → 1×; from pause it resumes. */
    cycle() {
      if (!speed) return clock.set(resumeTo);
      clock.set(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]);
    },
    /** Stop the weeks while something needs the player's full attention. */
    hold(reason) {
      if (holds.has(reason)) return;
      holds.add(reason);
      changed();
    },
    release(reason) {
      if (holds.delete(reason)) changed();
    },
    /** Limit the speed for a while (for example to 1× on the road). */
    cap(reason, max) {
      if (caps.get(reason) === max) return;
      caps.set(reason, max);
      changed();
    },
    uncap(reason) {
      if (caps.delete(reason)) changed();
    },
    /** Called every frame with the real seconds since the last one. */
    update(dt) {
      if (!clock.running) return;
      fraction += (dt * clock.effective) / weekSeconds;
      if (fraction < 1) return;
      fraction -= 1;
      // Never bank weeks: a stalled tab resumes where it stopped instead of fast-forwarding.
      if (fraction > 0.25) fraction = 0;
      store.tick();
    },
  };
  return clock;
}
