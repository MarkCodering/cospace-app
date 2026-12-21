// Derived values for the interface and the tests (step 1: the few the core needs).

import { STAGES } from './constants.js';

export { calendar } from './format.js';

export const stageInfo = (state) => STAGES[(state.company?.stage ?? 1) - 1];
export const mrr = (state) => state.company?.market?.mrr ?? 0;
export const valuation = (state) => state.company?.fin?.valuation ?? 0;
export const netWorth = (state) => state.founder?.cash ?? 0;
export const computeRichList = () => [];
