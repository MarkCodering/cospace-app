// Flavour activities that need no system code, as data (venues.js turns each into an activity):
// `{ id, group, venueType | venue, label, hint, cost: { energy, cash }, weeksBetween, if?, effects }`.
//
// PLACEHOLDER of the foundation: the table is empty and nothing reads it yet. Owner: sim-duel-venues,
// who fills it and reads it from their systems. It is already part of the `data` namespace of
// the barrel (`data.venueActivities.VENUE_ACTIVITIES`). Data files import only constants.js and other data files.

export const VENUE_ACTIVITIES = [];
