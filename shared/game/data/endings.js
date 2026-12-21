// The seven endings (starter text; the story builder owns and deepens this
// file). Ids are final. `{slots}`: {founder}, {company}, {winner}, {netWorth}.

/**
 * @typedef {object} EndingDef
 * @property {import('../types.js').EndingId} id
 * @property {string} title
 * @property {'good'|'bad'|'warn'|'info'} tone
 * @property {boolean} win did the player win the race
 * @property {boolean} failure a failure state: the founder may found again
 * @property {string} text
 */

/** @type {EndingDef[]} */
export const ENDINGS = [
  { id: 'golden', title: 'The Golden Age', tone: 'good', win: true, failure: false,
    text: '{company} crossed the line first, and the thing it built was kind. Disease, energy, poverty: the list of solved problems gets longer every month. {founder}\u2019s name is in the history books. Nova proofread the chapter.' },
  { id: 'gilded', title: 'The Gilded Cage', tone: 'warn', win: true, failure: false,
    text: '{company} won. {founder} is the richest person who has ever lived, and the world runs smoothly, on rails nobody chose and nobody can leave. The AI is very polite about it.' },
  { id: 'open', title: 'The Open Path', tone: 'good', win: false, failure: false,
    text: 'Before the finish line, {founder} gave it away. The model belongs to everyone now. There is no single winner, and the gains are shared. The city renames a bridge. You ask them not to.' },
  { id: 'second', title: 'Second Place', tone: 'bad', win: false, failure: false,
    text: '{winner} reached the Singularity first. The world that follows is shaped by their choices, not yours. {company} is still a very good company. It is just no longer the story.' },
  { id: 'walkaway', title: 'The Walk Away', tone: 'info', win: false, failure: false,
    text: '{founder} sold everything and left the race. Quiet, rich and free. On Sundays Uncle Ray grills, Sam brings a terrible salad, and nobody mentions valuations.' },
  { id: 'bankrupt', title: 'Out of Runway', tone: 'bad', win: false, failure: true,
    text: 'The money ran out before the idea did. {company} is gone; the lessons are not. Ray says the garage is still there, and so is the whiteboard.' },
  { id: 'ousted', title: 'Ousted', tone: 'bad', win: false, failure: true,
    text: 'The board voted. {company} goes on without {founder}. You keep your shares, your stats and a very clear idea of what to put in the next term sheet.' },
];

const BY_ID = Object.fromEntries(ENDINGS.map((e) => [e.id, e]));

/** The definition of an ending (undefined for an unknown id). */
export function endingDef(id) {
  return BY_ID[id];
}
