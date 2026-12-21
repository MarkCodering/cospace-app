// How numbers are written everywhere in the game. Pure functions, no state.

import { WEEKS_PER_MONTH, WEEKS_PER_QUARTER, WEEKS_PER_YEAR } from './constants.js';

const UNITS = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

function trim(n, digits) {
  const text = n.toFixed(digits);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** 1234567 → "1.2M", 950 → "950", 12400 → "12.4K". Not-a-number → "0". */
export function compact(n, digits = 1) {
  n = Number(n);
  if (!Number.isFinite(n)) return n === Infinity ? '∞' : n === -Infinity ? '-∞' : '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  for (const [size, unit] of UNITS) {
    // 999,950 already reads as "1M", not "1000K".
    if (abs >= size * 0.99995) return `${sign}${trim(abs / size, abs / size >= 100 ? 0 : digits)}${unit}`;
  }
  return `${sign}${trim(abs, abs < 10 && !Number.isInteger(abs) ? 1 : 0)}`;
}

/** Dollars: 1234567 → "$1.2M", -5300 → "-$5.3K", 950 → "$950". */
export function money(n, digits = 1) {
  n = Number(n);
  if (!Number.isFinite(n)) return n === Infinity ? '$∞' : '$0';
  const text = compact(Math.abs(n), digits);
  return `${n < 0 ? '-' : ''}$${text}`;
}

/** Dollars with a sign: "+$1.2K" / "-$300" / "$0". */
export function signedMoney(n, digits = 1) {
  n = Number(n) || 0;
  return `${n > 0 ? '+' : ''}${money(n, digits)}`;
}

/** A whole number with thousands separators: 12345 → "12,345". */
export function int(n) {
  n = Math.round(Number(n) || 0);
  return String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace(/^/, n < 0 ? '-' : '');
}

/** A 0..100 value as a percentage: 12.34 → "12%". */
export function pct(n, digits = 0) {
  n = Number(n);
  return `${trim(Number.isFinite(n) ? n : 0, digits)}%`;
}

/** A fraction as a percentage: 0.1234 → "12.3%". */
export function share(fraction, digits = 1) {
  return pct((Number(fraction) || 0) * 100, digits);
}

/** A change with its sign: 3 → "+3", -2.5 → "-2.5". */
export function signed(n, digits = 0) {
  n = Number(n) || 0;
  return `${n > 0 ? '+' : ''}${trim(n, digits)}`;
}

/**
 * Where a week falls in the calendar. Weeks count from 0; years, quarters, months and the weeks
 * inside them count from 1.
 * @returns {{ week: number, year: number, quarter: number, month: number, weekOfQuarter: number,
 *   weekOfMonth: number, weekOfYear: number, monthEnd: boolean, quarterEnd: boolean, yearEnd: boolean }}
 */
export function calendar(week) {
  week = Math.max(0, Math.floor(Number(week) || 0));
  const weekOfYear = week % WEEKS_PER_YEAR;
  return {
    week,
    year: Math.floor(week / WEEKS_PER_YEAR) + 1,
    quarter: Math.floor(weekOfYear / WEEKS_PER_QUARTER) + 1,
    month: Math.floor(weekOfYear / WEEKS_PER_MONTH) + 1,
    weekOfQuarter: (weekOfYear % WEEKS_PER_QUARTER) + 1,
    weekOfMonth: (weekOfYear % WEEKS_PER_MONTH) + 1,
    weekOfYear: weekOfYear + 1,
    monthEnd: (week + 1) % WEEKS_PER_MONTH === 0,
    quarterEnd: (week + 1) % WEEKS_PER_QUARTER === 0,
    yearEnd: (week + 1) % WEEKS_PER_YEAR === 0,
  };
}

/** "Y2 · Q3 · W7": year, quarter and the week of that quarter. */
export function weekLabel(week) {
  const c = calendar(week);
  return `Y${c.year} · Q${c.quarter} · W${c.weekOfQuarter}`;
}

/** A span of weeks in words: 1 → "1 week", 30 → "7 months", 100 → "2.1 years". */
export function duration(weeks) {
  weeks = Math.max(0, Math.round(Number(weeks) || 0));
  if (weeks < 2 * WEEKS_PER_MONTH * 2) return `${weeks} week${weeks === 1 ? '' : 's'}`;
  if (weeks < WEEKS_PER_YEAR) return `${Math.round(weeks / WEEKS_PER_MONTH)} months`;
  return `${trim(weeks / WEEKS_PER_YEAR, 1)} years`;
}

/** Runway for the HUD: Infinity → "profitable", 0 → "out of cash", otherwise a duration. */
export function runwayLabel(weeks) {
  if (weeks === Infinity || weeks == null) return 'profitable';
  if (!(weeks > 0)) return 'out of cash';
  return duration(weeks);
}

/** "3rd", "21st", "112th". */
export function ordinal(n) {
  n = Math.round(Number(n) || 0);
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Fill `{name}` slots of a template from `vars`; unknown slots stay as they are. */
export function fill(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (slot, key) => (vars[key] == null ? slot : String(vars[key])));
}
