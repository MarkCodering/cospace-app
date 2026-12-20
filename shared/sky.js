// Where the sun and the moon are, for a moment in time and a place on Earth.
//
// A room's sky follows the host's clock: whoever opened the room shares their
// time zone, every guest turns it into a place (below) and works out the sun
// and moon for that place themselves. Only the zone name ever leaves the
// browser, never a position.
//
// The formulas are the usual low-precision ones (good to a fraction of a
// degree for the sun and about a degree for the moon), which is far more than
// a sky needs.

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440587.5;
const J2000 = 2451545;
const OBLIQUITY = 23.4397 * RAD;

const toDays = (ms) => ms / DAY_MS + J1970 - J2000;

/** Local sidereal time in radians. */
function sidereal(d, lon) {
  return (280.16 + 360.9856235 * d) * RAD + lon * RAD;
}

function rightAscension(l, b) {
  return Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
}

function declination(l, b) {
  return Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
}

/** Altitude above the horizon and azimuth (clockwise from north), both in radians. */
function horizontal(ra, dec, d, lat, lon) {
  const H = sidereal(d, lon) - ra;
  const phi = lat * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  // atan2 gives the azimuth measured from the south, towards the west.
  const fromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { altitude, azimuth: (fromSouth + Math.PI) % (Math.PI * 2) };
}

/** The sun at `ms` (a UTC timestamp) seen from `lat`, `lon` in degrees. */
export function sunPosition(ms, lat, lon) {
  const d = toDays(ms);
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
  const L = M + C + 102.9372 * RAD + Math.PI;
  return horizontal(rightAscension(L, 0), declination(L, 0), d, lat, lon);
}

/** The moon at `ms` seen from `lat`, `lon`, with how much of it is lit (0 new, 1 full). */
export function moonPosition(ms, lat, lon) {
  const d = toDays(ms);
  const L = (218.316 + 13.176396 * d) * RAD;
  const M = (134.963 + 13.064993 * d) * RAD;
  const F = (93.272 + 13.22935 * d) * RAD;
  const l = L + 6.289 * RAD * Math.sin(M);
  const b = 5.128 * RAD * Math.sin(F);
  const pos = horizontal(rightAscension(l, b), declination(l, b), d, lat, lon);

  // How far the moon stands from the sun along the sky decides its phase.
  const Ms = (357.5291 + 0.98560028 * d) * RAD;
  const Ls = Ms + (1.9148 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms)) * RAD + 102.9372 * RAD + Math.PI;
  const elongation = Math.acos(Math.cos(b) * Math.cos(l - Ls));
  return { ...pos, illumination: (1 - Math.cos(elongation)) / 2 };
}

/**
 * The sky's turning, for drawing stars where they really are: the local
 * sidereal angle and the latitude, both in radians.
 */
export function celestialFrame(ms, lat, lon) {
  return { sidereal: sidereal(toDays(ms), lon), latitude: lat * RAD };
}

/** A direction for an altitude and azimuth: x east, y up, z north (the house's axes). */
export function direction({ altitude, azimuth }) {
  const c = Math.cos(altitude);
  return [Math.sin(azimuth) * c, Math.sin(altitude), Math.cos(azimuth) * c];
}

// ---------------------------------------------------------- time zones ---

/**
 * Where the main time zones are, as [latitude, longitude]: the city each one
 * is named after. Plenty for a sky; a zone missing here falls back on its
 * UTC offset and its region.
 */
const ZONES = {
  'Africa/Abidjan': [5.32, -4.03], 'Africa/Accra': [5.56, -0.2], 'Africa/Addis_Ababa': [9.03, 38.74], 'Africa/Algiers': [36.75, 3.06],
  'Africa/Cairo': [30.04, 31.24], 'Africa/Casablanca': [33.57, -7.59], 'Africa/Dar_es_Salaam': [-6.79, 39.21], 'Africa/Johannesburg': [-26.2, 28.05],
  'Africa/Kampala': [0.35, 32.58], 'Africa/Khartoum': [15.5, 32.56], 'Africa/Kinshasa': [-4.44, 15.27], 'Africa/Lagos': [6.52, 3.38],
  'Africa/Luanda': [-8.84, 13.23], 'Africa/Maputo': [-25.97, 32.57], 'Africa/Nairobi': [-1.29, 36.82], 'Africa/Tunis': [36.81, 10.18],
  'America/Anchorage': [61.22, -149.9], 'America/Argentina/Buenos_Aires': [-34.6, -58.38], 'America/Bogota': [4.71, -74.07],
  'America/Caracas': [10.48, -66.9], 'America/Chicago': [41.88, -87.63], 'America/Denver': [39.74, -104.99], 'America/Edmonton': [53.55, -113.49],
  'America/Guatemala': [14.63, -90.51], 'America/Halifax': [44.65, -63.57], 'America/Havana': [23.11, -82.37], 'America/Lima': [-12.05, -77.04],
  'America/Los_Angeles': [34.05, -118.24], 'America/Mexico_City': [19.43, -99.13], 'America/Montevideo': [-34.9, -56.16], 'America/New_York': [40.71, -74.01],
  'America/Panama': [8.98, -79.52], 'America/Phoenix': [33.45, -112.07], 'America/Puerto_Rico': [18.47, -66.11], 'America/Santiago': [-33.45, -70.67],
  'America/Santo_Domingo': [18.49, -69.93], 'America/Sao_Paulo': [-23.55, -46.63], 'America/St_Johns': [47.56, -52.71], 'America/Toronto': [43.65, -79.38],
  'America/Vancouver': [49.28, -123.12], 'America/Winnipeg': [49.9, -97.14], 'America/La_Paz': [-16.5, -68.15], 'America/Asuncion': [-25.26, -57.58],
  'America/Detroit': [42.33, -83.05], 'America/Regina': [50.45, -104.61], 'America/Boise': [43.62, -116.2], 'America/Indiana/Indianapolis': [39.77, -86.16],
  'America/Costa_Rica': [9.93, -84.08], 'America/El_Salvador': [13.69, -89.19], 'America/Managua': [12.11, -86.24], 'America/Tegucigalpa': [14.07, -87.19],
  'America/Jamaica': [17.97, -76.79], 'America/Guayaquil': [-2.19, -79.89], 'America/Manaus': [-3.12, -60.02], 'America/Fortaleza': [-3.73, -38.52],
  'America/Godthab': [64.18, -51.72], 'America/Nuuk': [64.18, -51.72], 'America/Tijuana': [32.51, -117.04], 'America/Monterrey': [25.69, -100.32],
  'Asia/Almaty': [43.24, 76.95], 'Asia/Amman': [31.95, 35.93], 'Asia/Baghdad': [33.31, 44.36], 'Asia/Baku': [40.41, 49.87], 'Asia/Bangkok': [13.76, 100.5],
  'Asia/Beirut': [33.89, 35.5], 'Asia/Colombo': [6.93, 79.86], 'Asia/Dhaka': [23.81, 90.41], 'Asia/Dubai': [25.2, 55.27], 'Asia/Ho_Chi_Minh': [10.82, 106.63],
  'Asia/Hong_Kong': [22.32, 114.17], 'Asia/Jakarta': [-6.21, 106.85], 'Asia/Jerusalem': [31.77, 35.21], 'Asia/Kabul': [34.56, 69.21], 'Asia/Karachi': [24.86, 67.01],
  'Asia/Kathmandu': [27.72, 85.32], 'Asia/Kolkata': [22.57, 88.36], 'Asia/Calcutta': [22.57, 88.36], 'Asia/Kuala_Lumpur': [3.14, 101.69], 'Asia/Kuwait': [29.38, 47.99],
  'Asia/Macau': [22.2, 113.54], 'Asia/Manila': [14.6, 120.98], 'Asia/Muscat': [23.59, 58.41], 'Asia/Qatar': [25.29, 51.53], 'Asia/Riyadh': [24.71, 46.68],
  'Asia/Seoul': [37.57, 126.98], 'Asia/Shanghai': [31.23, 121.47], 'Asia/Singapore': [1.35, 103.82], 'Asia/Taipei': [25.03, 121.57], 'Asia/Tashkent': [41.3, 69.24],
  'Asia/Tbilisi': [41.72, 44.79], 'Asia/Tehran': [35.69, 51.39], 'Asia/Tokyo': [35.68, 139.69], 'Asia/Ulaanbaatar': [47.89, 106.91], 'Asia/Yangon': [16.87, 96.2],
  'Asia/Yekaterinburg': [56.84, 60.6], 'Asia/Novosibirsk': [55.01, 82.93], 'Asia/Vladivostok': [43.12, 131.89], 'Asia/Yerevan': [40.18, 44.51], 'Asia/Phnom_Penh': [11.56, 104.92],
  'Asia/Saigon': [10.82, 106.63], 'Asia/Chongqing': [29.56, 106.55], 'Asia/Harbin': [45.8, 126.53], 'Asia/Urumqi': [43.83, 87.62], 'Asia/Nicosia': [35.19, 33.38],
  'Atlantic/Azores': [37.74, -25.68], 'Atlantic/Canary': [28.12, -15.43], 'Atlantic/Reykjavik': [64.15, -21.94], 'Atlantic/Bermuda': [32.3, -64.78],
  'Australia/Adelaide': [-34.93, 138.6], 'Australia/Brisbane': [-27.47, 153.03], 'Australia/Darwin': [-12.46, 130.84], 'Australia/Hobart': [-42.88, 147.33],
  'Australia/Melbourne': [-37.81, 144.96], 'Australia/Perth': [-31.95, 115.86], 'Australia/Sydney': [-33.87, 151.21],
  'Europe/Amsterdam': [52.37, 4.9], 'Europe/Athens': [37.98, 23.73], 'Europe/Belgrade': [44.79, 20.45], 'Europe/Berlin': [52.52, 13.4], 'Europe/Brussels': [50.85, 4.35],
  'Europe/Bucharest': [44.43, 26.1], 'Europe/Budapest': [47.5, 19.04], 'Europe/Copenhagen': [55.68, 12.57], 'Europe/Dublin': [53.35, -6.26], 'Europe/Helsinki': [60.17, 24.94],
  'Europe/Istanbul': [41.01, 28.98], 'Europe/Kiev': [50.45, 30.52], 'Europe/Kyiv': [50.45, 30.52], 'Europe/Lisbon': [38.72, -9.14], 'Europe/London': [51.51, -0.13],
  'Europe/Madrid': [40.42, -3.7], 'Europe/Minsk': [53.9, 27.56], 'Europe/Moscow': [55.76, 37.62], 'Europe/Oslo': [59.91, 10.75], 'Europe/Paris': [48.86, 2.35],
  'Europe/Prague': [50.08, 14.44], 'Europe/Riga': [56.95, 24.11], 'Europe/Rome': [41.9, 12.5], 'Europe/Sofia': [42.7, 23.32], 'Europe/Stockholm': [59.33, 18.07],
  'Europe/Tallinn': [59.44, 24.75], 'Europe/Vienna': [48.21, 16.37], 'Europe/Vilnius': [54.69, 25.28], 'Europe/Warsaw': [52.23, 21.01], 'Europe/Zurich': [47.38, 8.54],
  'Europe/Zagreb': [45.81, 15.98], 'Europe/Ljubljana': [46.06, 14.51], 'Europe/Bratislava': [48.15, 17.11], 'Europe/Luxembourg': [49.61, 6.13], 'Europe/Monaco': [43.74, 7.42],
  'Europe/Malta': [35.9, 14.51], 'Europe/Belfast': [54.6, -5.93], 'Europe/Samara': [53.2, 50.15], 'Europe/Chisinau': [47.01, 28.86], 'Europe/Sarajevo': [43.86, 18.41],
  'Indian/Maldives': [4.18, 73.51], 'Indian/Mauritius': [-20.16, 57.5], 'Indian/Reunion': [-20.88, 55.45],
  'Pacific/Auckland': [-36.85, 174.76], 'Pacific/Fiji': [-18.14, 178.44], 'Pacific/Guam': [13.44, 144.79], 'Pacific/Honolulu': [21.31, -157.86],
  'Pacific/Port_Moresby': [-9.44, 147.18], 'Pacific/Tahiti': [-17.53, -149.57], 'Pacific/Tongatapu': [-21.14, -175.2], 'Pacific/Apia': [-13.83, -171.76],
};

/** Rough latitude for a region, when its zone is not in the table above. */
const REGION_LAT = { Africa: 5, America: 35, Antarctica: -75, Arctic: 78, Asia: 30, Atlantic: 35, Australia: -30, Europe: 50, Indian: -10, Pacific: -15 };

/** A time zone name this machine knows, or null. */
export function validZone(tz) {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+){0,2}$/.test(tz)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Minutes the zone's clocks run ahead of UTC at `ms`. */
export function zoneOffset(tz, ms) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms)) parts[p.type] = Number(p.value);
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((wall - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** The town a zone is named after: "America/New_York" is "New York". */
export function placeName(tz) {
  if (!tz || /^(Etc\/)?(UTC|GMT|UCT|Universal|Zulu)/.test(tz)) return 'UTC';
  return tz.split('/').pop().replace(/_/g, ' ');
}

/** Turn a zone into a place: { tz, lat, lon, place }. */
export function placeForZone(tz, ms = Date.now()) {
  tz = validZone(tz) ?? 'UTC';
  const known = ZONES[tz];
  if (known) return { tz, lat: known[0], lon: known[1], place: placeName(tz) };
  // Clocks are set to the sun, more or less: 15 degrees of longitude to the hour.
  const lon = Math.max(-180, Math.min(180, zoneOffset(tz, ms) / 4));
  const lat = REGION_LAT[tz.split('/')[0]] ?? 30;
  return { tz, lat, lon, place: placeName(tz) };
}

/**
 * Sunrise and sunset for the day around `ms` at a place, as timestamps (null
 * when the sun does not rise or set that day). Found by stepping through the
 * day and narrowing down each crossing.
 */
export function sunTimes(ms, lat, lon, tz) {
  // Start from local midnight, so "today" means the host's today.
  const offset = tz ? zoneOffset(tz, ms) * 60_000 : 0;
  const start = Math.floor((ms + offset) / DAY_MS) * DAY_MS - offset;
  const h0 = -0.833 * RAD; // the sun's upper edge on the horizon, refraction included
  const f = (t) => sunPosition(t, lat, lon).altitude - h0;
  const step = 10 * 60_000;
  let rise = null;
  let set = null;
  let prev = f(start);
  for (let t = start + step; t <= start + DAY_MS; t += step) {
    const cur = f(t);
    if ((prev < 0) !== (cur < 0)) {
      let lo = t - step;
      let hi = t;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if ((f(mid) < 0) === (prev < 0)) lo = mid;
        else hi = mid;
      }
      if (prev < 0) rise ??= hi;
      else set ??= hi;
    }
    prev = cur;
  }
  return { rise, set };
}
