// Real time into game weeks. The clock runs while a career is in play, nothing
// is holding it (the road, a venue, a duel, a modal…) and the player has not
// paused. It starts paused: the player presses play (or "End week") when ready.

const SPEEDS = [1, 2, 4];
const LONGEST_FRAME = 1; // seconds; a tab that slept does not fast-forward

/**
 * @param {ReturnType<import('./store.js').createStore>} store
 * @param {ReturnType<import('./bus.js').createBus>} bus
 * @param {number} weekSeconds real seconds per game week at 1×
 */
export function createClock(store, bus, weekSeconds) {
  const holds = new Set();
  /** @type {Map<string, number>} */
  const caps = new Map();
  let speed = 0; // what the player chose: 0 paused, else 1, 2 or 4
  let resumeTo = 1;
  let fraction = 0; // how far through the current week, 0..1
  let last = null; // performance.now() at the previous update

  const changed = () => bus.emit('clock', clock);
  const playing = () => Boolean(store.state) && store.state.mode === 'play';

  const clock = {
    speeds: SPEEDS,
    weekSeconds,
    get speed() {
      return speed;
    },
    /** The speed in force right now, after caps (an alert can cap the clock at 1×). */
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
    get held() {
      return holds.size > 0;
    },
    get running() {
      return playing() && speed > 0 && holds.size === 0;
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
    /** Finish the week now, paused or not. False while something is holding the clock. */
    endWeek() {
      if (!playing() || holds.size) return false;
      fraction = 0;
      store.tick();
      changed();
      return true;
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
    /** Limit the speed for a while (for example to 1× while an alert is on screen). */
    cap(reason, max) {
      if (caps.get(reason) === max) return;
      caps.set(reason, max);
      changed();
    },
    uncap(reason) {
      if (caps.delete(reason)) changed();
    },
    /** A career just began or was loaded: wait for the player. */
    reset() {
      speed = 0;
      resumeTo = 1;
      fraction = 0;
      changed();
    },
    /** Called every frame. Uses the wall clock, so a slow renderer does not slow the weeks. */
    update() {
      const now = performance.now();
      const dt = last == null ? 0 : Math.min(LONGEST_FRAME, Math.max(0, (now - last) / 1000));
      last = now;
      if (!clock.running) return;
      fraction += (dt * clock.effective) / weekSeconds;
      if (fraction < 1) return;
      fraction = 0; // never bank weeks
      store.tick();
    },
  };
  return clock;
}
