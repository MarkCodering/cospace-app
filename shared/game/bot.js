// The scripted player used by balance tests and the dev tools (step 1: placeholder).

export function play(state, { weeks = 0 } = {}) {
  return { weeks: 0, asked: weeks, stage: state?.company?.stage ?? 0, ending: state?.ending?.id ?? null, stopped: 'not implemented yet' };
}
