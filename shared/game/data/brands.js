// The invented brands of San Venturo Bay, in one place so that a name can be
// swapped without touching code or copy. Systems and the interface read names
// from here (`data.brands.BRANDS.press.name`); text templates use the
// placeholders `{press}`, `{social}`, `{robotaxi}`, `{transit}`, `{megacorp}`
// (see fillBrands). This file imports nothing.

/**
 * @typedef {object} Brand
 * @property {string} name what the player sees
 * @property {string} [short] a shorter form for tight spaces
 * @property {string} [blurb] one line about it
 * @property {string} [color] '#rrggbb' accent for the interface
 */

/** @type {Object<string, Brand>} */
export const BRANDS = {
  /** The tech press outlet: news items with `source: 'press'`. */
  press: { name: 'TechCrunchy', short: 'TC', blurb: 'They love a scoop and adore a scandal.', color: '#1f9d55' },
  /** The social app: news items with `source: 'social'`, and the cheapest way to launch. */
  social: { name: 'Chirper', short: 'Chirp', blurb: 'Where launches become screenshots.', color: '#2d7ff9' },
  /** The self-driving cab (an Omnicorp service): `travel/arrive { by: 'cab' }`. */
  robotaxi: { name: 'Omnicab', blurb: 'An Omnicorp service. It knows where you are going. It knows where everyone is going.', color: '#f2c14e' },
  /** The train: `travel/arrive { by: 'rail' }`. */
  transit: { name: 'BayRail', blurb: 'Slow, cheap and on time more often than the jokes suggest.', color: '#d1495b' },
  /** The co-working chain the stage-3 headquarters belongs to. */
  cowork: { name: 'Standup Works', blurb: 'Desks by the month, opinions for free.', color: '#7a5cff' },
  /** The megacorp (also a rival: data/rivals.js `omnicorp`). */
  megacorp: { name: 'Omnicorp', blurb: 'The company that already does everything, slowly.', color: '#444b5a' },
  /** The assistant the founder builds (story). */
  assistant: { name: 'Nova', color: '#5ee0c8' },
  /** The stock exchange where companies ring the bell. */
  exchange: { name: 'The Bell', color: '#c9a227' },
  /** The city. */
  city: { name: 'San Venturo Bay', short: 'the bay' },
};

/** Radio stations for the car (the audio module decides what they play). */
export const RADIO = [
  { id: 'kbay', name: 'KBAY 101', blurb: 'Bayfront indie and traffic you are already in.' },
  { id: 'burn-fm', name: 'Burn Rate FM', blurb: 'Lo-fi beats to raise money to.' },
  { id: 'pivot', name: 'Radio Pivot', blurb: 'Talk radio. Every caller has a startup.' },
  { id: 'fog', name: 'Fog City Classical', blurb: 'Strings, piano and no notifications.' },
];

/** The display name of a news source ('press' | 'social' | 'nova' | 'system'). */
export function sourceName(source) {
  if (source === 'press') return BRANDS.press.name;
  if (source === 'social') return BRANDS.social.name;
  if (source === 'nova') return BRANDS.assistant.name;
  return BRANDS.city.name;
}

/** Fill `{press}`, `{social}`, `{robotaxi}`, `{transit}`, `{cowork}`, `{megacorp}`, `{assistant}`, `{exchange}`, `{city}` in a text. */
export function fillBrands(text) {
  return String(text).replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(BRANDS, key) ? BRANDS[key].name : whole));
}
