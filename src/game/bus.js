// A tiny event bus. Listeners are isolated from each other: one that throws
// is logged and the rest still run.

export function createBus() {
  /** @type {Map<string, Set<Function>>} */
  const lists = new Map();
  return {
    /** Listen for `type`. Returns a function that stops listening. */
    on(type, fn) {
      if (!lists.has(type)) lists.set(type, new Set());
      lists.get(type).add(fn);
      return () => lists.get(type)?.delete(fn);
    },
    emit(type, data) {
      const list = lists.get(type);
      if (!list) return;
      for (const fn of [...list]) {
        try {
          fn(data);
        } catch (err) {
          console.error(`[game] A listener for "${type}" failed`, err);
        }
      }
    },
  };
}
