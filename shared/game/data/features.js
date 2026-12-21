// The feature tree (starter set: one shared tree for every industry; the
// product builder replaces it with 8–10 features per industry). A feature has
// levels 1..3; `requires` lists features that must be at level 1 first.

/**
 * @typedef {object} Feature
 * @property {string} id
 * @property {string} name
 * @property {string} blurb
 * @property {number} points build points for level 1 (level n costs `points × n`)
 * @property {string[]} requires feature ids needed first
 * @property {number} quality product quality gained per level
 */

/** @type {Feature[]} */
const SHARED_TREE = [
  { id: 'onboarding', name: 'Onboarding', blurb: 'The first five minutes, minus the confusion.', points: 30, requires: [], quality: 3 },
  { id: 'payments', name: 'Payments', blurb: 'A checkout that takes money without taking hostages.', points: 40, requires: ['onboarding'], quality: 2 },
  { id: 'sharing', name: 'Sharing & invites', blurb: 'One tap to drag a friend into it.', points: 35, requires: ['onboarding'], quality: 2 },
  { id: 'mobile', name: 'Mobile app', blurb: 'It works on the bus now.', points: 50, requires: ['onboarding'], quality: 3 },
  { id: 'analytics', name: 'Analytics', blurb: 'Charts that go up and to the right, ideally.', points: 45, requires: ['onboarding'], quality: 2 },
  { id: 'integrations', name: 'Integrations', blurb: 'Plays nicely with the forty other tools they already pay for.', points: 55, requires: ['analytics'], quality: 2 },
  { id: 'security', name: 'Enterprise security', blurb: 'Single sign-on, audit logs and a PDF for the compliance team.', points: 70, requires: ['payments'], quality: 3 },
  { id: 'assistant', name: 'AI assistant', blurb: 'A helpful little model in the corner. Mostly helpful.', points: 80, requires: ['analytics'], quality: 4 },
  { id: 'automation', name: 'Automation', blurb: 'The product does the boring part by itself.', points: 75, requires: ['assistant'], quality: 3 },
];

export const MAX_FEATURE_LEVEL = 3;

/** The feature tree of an industry. */
export function featuresFor(industryId) {
  void industryId; // one shared tree for now
  return SHARED_TREE;
}

/** One feature of an industry's tree (undefined when unknown). */
export function feature(industryId, featureId) {
  return featuresFor(industryId).find((f) => f.id === featureId);
}
