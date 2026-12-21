// People: the fixed cast, name pools and the generator for hires and
// candidates. All names are invented. (Starter set; the team builder deepens it
// and keeps the fixed characters.)

import { ROLES } from '../constants.js';
import { pick, int, chance, sample } from '../rng.js';

/** The story's cast. `sam` is also a key person on the team once he joins. */
export const CHARACTERS = {
  sam: { id: 'sam', name: 'Sam Park', role: 'Co-founder & CTO', blurb: 'Your best friend and technical co-founder. Loyal, brilliant, and the first to ask "should we?"', color: '#6fb1fc' },
  victoria: { id: 'victoria', name: 'Victoria Hale', role: 'Founding partner, Hale Capital', blurb: 'A legend of Sand Ridge Road. A mentor first; what comes after depends on the board math.', color: '#c9a36b' },
  ray: { id: 'ray', name: 'Uncle Ray', role: 'Retired engineer, landlord', blurb: 'It is his garage. He fixes radios, grills on Sundays and gives advice you only understand a year later.', color: '#8fbf8f' },
  nova: { id: 'nova', name: 'Nova', role: 'Your assistant', blurb: 'The AI assistant you build in the garage. She grows with the company, and she is paying attention.', color: '#b39dff' },
};

export const FIRST_NAMES = [
  'Amara', 'Bruno', 'Camila', 'Dmitri', 'Esi', 'Farid', 'Greta', 'Hiro', 'Ines', 'Jonah', 'Kalinda', 'Luca', 'Mirae', 'Nikhil', 'Oona', 'Pablo',
  'Quinn', 'Rania', 'Soren', 'Thandi', 'Ulises', 'Vera', 'Wendell', 'Xiomara', 'Yusuf', 'Zadie', 'Anouk', 'Bashir', 'Chidi', 'Delphine', 'Emeka', 'Freya',
  'Goran', 'Hana', 'Idris', 'Juniper', 'Kofi', 'Leilani', 'Mateo', 'Noor', 'Otis', 'Paloma', 'Rafe', 'Saoirse', 'Tariq', 'Uma', 'Viggo', 'Wren',
];

export const LAST_NAMES = [
  'Abara', 'Belmonte', 'Castellan', 'Dragomir', 'Eze', 'Farrow', 'Galvez', 'Hartwell', 'Ibarra', 'Jovanovic', 'Kimura', 'Lindqvist', 'Mbeki', 'Navarro',
  'Okoro', 'Pellegrin', 'Quist', 'Rasmussen', 'Sandoval', 'Takeda', 'Underhill', 'Varga', 'Whitcombe', 'Xu', 'Yilmaz', 'Zielinski', 'Adeyemi', 'Brandt',
  'Calloway', 'Devereux', 'Engel', 'Fontaine', 'Grigoryan', 'Halloran', 'Ishikawa', 'Jaramillo', 'Kowalczyk', 'Lachance', 'Moreau', 'Nwosu',
];

/**
 * Personality traits. `effect` is read by the team system: small multipliers on what the person
 * does (`output`), how they hold up (`loyalty`, per-week drift) and what they cost (`salary`).
 */
export const TRAITS = [
  { id: 'workhorse', name: 'Workhorse', blurb: 'Ships more than anyone; grumbles less than most.', effect: { output: 1.2 } },
  { id: 'loyal', name: 'Loyal', blurb: 'Stays through the bad quarters.', effect: { loyalty: 0.4 } },
  { id: 'mercenary', name: 'Mercenary', blurb: 'Excellent, expensive and always one offer away.', effect: { output: 1.15, loyalty: -0.5, salary: 1.2 } },
  { id: 'mentor', name: 'Mentor', blurb: 'Makes the people around them better.', effect: { morale: 0.3 } },
  { id: 'perfectionist', name: 'Perfectionist', blurb: 'Slower, cleaner, fewer bugs.', effect: { output: 0.9, quality: 1.3 } },
  { id: 'cowboy', name: 'Cowboy', blurb: 'Pushes to production on Fridays.', effect: { output: 1.25, quality: 0.75 } },
  { id: 'charmer', name: 'Charmer', blurb: 'Customers and candidates say yes to them.', effect: { morale: 0.15 } },
  { id: 'idealist', name: 'Idealist', blurb: 'Here for the mission; will leave over it too.', effect: { loyalty: 0.2 } },
];

/** Market salary per year by role for an average (skill 5) person, before district and economy. */
export const BASE_SALARY = { eng: 150_000, design: 125_000, sales: 115_000, marketing: 110_000, ops: 100_000, research: 190_000 };

export const ROLE_NAMES = { eng: 'Engineering', design: 'Design', sales: 'Sales', marketing: 'Marketing', ops: 'Operations', research: 'Research' };
export const ROLE_TITLES = { eng: 'Engineer', design: 'Designer', sales: 'Account executive', marketing: 'Marketer', ops: 'Operations lead', research: 'Research scientist' };
export const EXEC_TITLES = { eng: 'VP Engineering', design: 'Head of Design', sales: 'Chief Revenue Officer', marketing: 'Chief Marketing Officer', ops: 'Chief Operating Officer', research: 'Chief Scientist' };

/** A full name from the pools. */
export function makeName(src) {
  return `${pick(src, FIRST_NAMES)} ${pick(src, LAST_NAMES)}`;
}

/**
 * A named person (a candidate, until hired). Deterministic from the rng of `src`.
 *
 * @param {object} src the state (or a bare rng cursor)
 * @param {{ id: string, role?: string, skill?: number, exec?: boolean, name?: string, from?: string, week?: number }} spec
 *   `skill` 1..10 is the level of the main role (default: 3..7); `exec` makes an executive (stage 4+)
 * @returns {import('../types.js').Person}
 */
export function makePerson(src, spec) {
  const role = ROLES.includes(spec.role) ? spec.role : pick(src, ROLES);
  const main = Math.max(1, Math.min(10, Math.round(spec.skill ?? int(src, 3, 7))));
  const skills = {};
  for (const r of ROLES) skills[r] = r === role ? main : Math.max(1, Math.min(main, int(src, 1, 4)));
  const traits = sample(src, TRAITS, chance(src, 0.35) ? 2 : 1).map((t) => t.id);
  const salaryTrait = traits.includes('mercenary') ? 1.2 : 1;
  const salary = Math.round((BASE_SALARY[role] * (0.55 + main * 0.09) * (spec.exec ? 1.8 : 1) * salaryTrait) / 1000) * 1000;
  return {
    id: spec.id,
    name: spec.name ?? makeName(src),
    role,
    title: spec.exec ? EXEC_TITLES[role] : ROLE_TITLES[role],
    exec: Boolean(spec.exec),
    skills,
    salary,
    equity: Math.round((spec.exec ? 0.01 : 0.002) * (0.5 + main / 10) * 10000) / 10000,
    traits,
    loyalty: int(src, 40, 85) + (traits.includes('loyal') ? 10 : 0),
    morale: 70,
    portrait: int(src, 1, 1_000_000),
    from: spec.from ?? 'market',
    week: spec.week ?? 0,
  };
}

/** Sam Park as a key person (he joins in Act 1). */
export function makeSam(week = 0) {
  return {
    id: 'sam',
    name: CHARACTERS.sam.name,
    role: 'eng',
    title: 'Co-founder & CTO',
    exec: false,
    fixed: true,
    skills: { eng: 8, design: 4, sales: 2, marketing: 2, ops: 4, research: 6 },
    salary: 0,
    equity: 0,
    traits: ['loyal', 'idealist'],
    loyalty: 95,
    morale: 85,
    portrait: 7,
    from: 'story',
    week,
  };
}

/**
 * The city's rich who are not rivals: they fill the Rich List around the player.
 * `netWorth` is in dollars at week 0 and drifts with the economy.
 */
export const RICH_NPCS = [
  { id: 'npc-aurelia', name: 'Aurelia Vance', company: 'Vance Shipping', netWorth: 61_000_000_000 },
  { id: 'npc-teodor', name: 'Teodor Blix', company: 'Blix Semiconductors', netWorth: 38_000_000_000 },
  { id: 'npc-mirabel', name: 'Mirabel Achterberg', company: 'Achterberg Family Office', netWorth: 17_500_000_000 },
  { id: 'npc-cassius', name: 'Cassius Oyelaran', company: 'Lagoon Media', netWorth: 6_200_000_000 },
  { id: 'npc-ingrid', name: 'Ingrid Solberg', company: 'Fjordline Batteries', netWorth: 2_300_000_000 },
  { id: 'npc-bao', name: 'Bao Nguyen-Hart', company: 'Lantern Games', netWorth: 840_000_000 },
  { id: 'npc-odalys', name: 'Odalys Prieto', company: 'Prieto Vineyards', netWorth: 260_000_000 },
  { id: 'npc-fitz', name: 'Fitz Abernathy', company: 'Abernathy Car Washes', netWorth: 74_000_000 },
  { id: 'npc-lucinda', name: 'Lucinda Marsh', company: 'Marsh & Daughters Hardware', netWorth: 19_000_000 },
  { id: 'npc-dot', name: 'Dot Karras', company: "Dot's All-Day Diner", netWorth: 2_100_000 },
  { id: 'npc-gil', name: 'Gil Tran', company: 'Second Gear Motors', netWorth: 480_000 },
  { id: 'npc-ray', name: 'Uncle Ray', company: 'Retired', netWorth: 310_000 },
];
