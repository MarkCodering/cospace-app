// The dialogue battle (step 1: placeholders so the engine loads).

export const playMove = () => ({ ok: false, error: 'There is no conversation to win right now.' });
export const abandon = () => ({ ok: false, error: 'There is no conversation to walk out of.' });
export const resultOf = () => ({ grade: 'fail', conviction: 0, rounds: 0, shady: 0 });
