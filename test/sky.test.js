import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunPosition, moonPosition, sunTimes, placeForZone, validZone, zoneOffset, direction } from '../shared/sky.js';

const DEG = 180 / Math.PI;
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const minutes = (ms, tz) => {
  const [h, m] = new Date(ms).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return h * 60 + m;
};

test('the sun stands where it should', () => {
  // Midwinter noon in London: due south, about 15 degrees up.
  const noon = sunPosition(Date.UTC(2026, 11, 21, 12, 0), 51.5, -0.13);
  assert.ok(near(noon.altitude * DEG, 15.1, 0.5), `altitude ${noon.altitude * DEG}`);
  assert.ok(near(noon.azimuth * DEG, 180, 2), `azimuth ${noon.azimuth * DEG}`);
  // Midsummer noon at the tropic: straight overhead.
  const zenith = sunPosition(Date.UTC(2026, 5, 21, 12, 0) - (121.5 / 15) * 3600_000, 23.44, 121.5);
  assert.ok(zenith.altitude * DEG > 88, `altitude ${zenith.altitude * DEG}`);
  // Midnight in Taipei: well below the horizon.
  assert.ok(sunPosition(Date.UTC(2026, 11, 20, 16, 0), 25.03, 121.57).altitude < 0);
});

test('sunrise and sunset match the almanac to a few minutes', () => {
  const cases = [
    ['Asia/Taipei', Date.UTC(2026, 11, 20, 4), 6 * 60 + 33, 17 * 60 + 8],
    ['Europe/London', Date.UTC(2026, 11, 21, 12), 8 * 60 + 4, 15 * 60 + 53],
    ['America/New_York', Date.UTC(2026, 5, 21, 16), 5 * 60 + 25, 20 * 60 + 31],
  ];
  for (const [tz, ms, rise, set] of cases) {
    const { lat, lon } = placeForZone(tz);
    const t = sunTimes(ms, lat, lon, tz);
    assert.ok(near(minutes(t.rise, tz), rise, 6), `${tz} sunrise ${minutes(t.rise, tz)} vs ${rise}`);
    assert.ok(near(minutes(t.set, tz), set, 6), `${tz} sunset ${minutes(t.set, tz)} vs ${set}`);
  }
  // In the Arctic midwinter the sun never comes up at all.
  const dark = sunTimes(Date.UTC(2026, 11, 21, 12), 78.2, 15.6, 'Arctic/Longyearbyen');
  assert.equal(dark.rise, null);
  assert.equal(dark.set, null);
});

test('the moon goes through its phases', () => {
  // Full moon on 2026-12-24, new moon on 2026-12-09.
  assert.ok(moonPosition(Date.UTC(2026, 11, 24, 1), 0, 0).illumination > 0.97);
  assert.ok(moonPosition(Date.UTC(2026, 11, 9, 0), 0, 0).illumination < 0.03);
});

test('time zones turn into places, without asking where anybody is', () => {
  assert.deepEqual(placeForZone('Asia/Taipei'), { tz: 'Asia/Taipei', lat: 25.03, lon: 121.57, place: 'Taipei' });
  assert.equal(placeForZone('America/New_York').place, 'New York');
  // A zone missing from the table still lands about right, from its offset and region.
  const knox = placeForZone('America/Indiana/Knox', Date.UTC(2026, 11, 20));
  assert.equal(knox.lon, -90);
  assert.ok(knox.lat > 20 && knox.lat < 50);
  assert.equal(placeForZone('not a zone').tz, 'UTC');
  assert.equal(validZone('Europe/Berlin'), 'Europe/Berlin');
  assert.equal(validZone('../../etc'), null);
  assert.equal(validZone({}), null);
  assert.equal(zoneOffset('Asia/Kolkata', Date.UTC(2026, 0, 1)), 330);
  assert.equal(zoneOffset('Europe/London', Date.UTC(2026, 6, 1)), 60);
});

test('directions use the house axes: x east, y up, z north', () => {
  const [x, y, z] = direction({ altitude: 0, azimuth: Math.PI / 2 });
  assert.ok(near(x, 1, 1e-9) && near(y, 0, 1e-9) && near(z, 0, 1e-9));
});
