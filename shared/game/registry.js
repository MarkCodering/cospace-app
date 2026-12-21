// The ordered list of systems. engine.js ticks them in this order; state.js
// initialises them in this order; venues.js collects their venue activities.
// Kept apart from engine.js so that a system which needs the list (venues)
// never has to import the engine.

/**
 * Tick order (B.10): economy → founder → product → market → team → finance → funding → rivals →
 * scrutiny → lab → events → story → news. `venues` has no weekly work and comes last.
 * @type {import('./types.js').SystemModule[]}
 */
export const SYSTEMS = [];

/** The system with this id, or undefined. */
export function system(id) {
  return SYSTEMS.find((sys) => sys.id === id);
}
