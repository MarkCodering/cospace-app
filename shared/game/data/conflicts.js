// Conflict kinds a rival can start and the counters open to the player:
// `{ id, name, weeks, telegraphWeeks, minStage, effects, counters: [{ id, label, hint, cost, duel? }] }`.
//
// PLACEHOLDER of the foundation: the table is empty and nothing reads it yet. Owner: sim-rivals-scrutiny,
// who fills it and reads it from their systems. It is already part of the `data` namespace of
// the barrel (`data.conflicts.CONFLICTS`). Data files import only constants.js and other data files.

export const CONFLICTS = [];
