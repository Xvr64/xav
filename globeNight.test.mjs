import test from 'node:test';
import assert from 'node:assert/strict';
import { nightOf, sunAt } from './globeNight.ts';

const vec = (lon, lat) => { const r = Math.PI / 180; return [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)]; };
const night = (v, t) => { const s = sunAt(t); return nightOf(v[0] * s[0] + v[1] * s[1] + v[2] * s[2]); };
const CITIES = { doha: [51.5, 25.3], paris: [2.35, 48.9], jakarta: [106.8, -6.2], moscow: [37.6, 55.8], singapore: [103.8, 1.35], pau: [-0.37, 43.3], bordeaux: [-0.58, 44.8], shanghai: [121.5, 31.2] };

test('the journey opens in daylight and ends with every city in the dark', () => {
  for (const [name, [lon, lat]] of Object.entries(CITIES)) {
    assert.ok(night(vec(lon, lat), 0) < 0.05, `${name} by day`);
    assert.ok(night(vec(lon, lat), 1) > 0.45, `${name} at night: ${night(vec(lon, lat), 1)}`);
  }
});
test('night reaches the cities from the east, once each', () => {
  const dusk = ([lon, lat]) => { let first = -1, crossings = 0, was = false; for (let t = 0; t <= 1.0001; t += 0.005) { const n = night(vec(lon, lat), t) > 0.45; if (n !== was) { crossings++; if (first < 0) first = t; was = n; } } return [first, crossings]; };
  assert.ok(dusk(CITIES.shanghai)[0] < dusk(CITIES.doha)[0]);
  assert.ok(dusk(CITIES.doha)[0] < dusk(CITIES.paris)[0]);
  for (const c of Object.values(CITIES)) assert.equal(dusk(c)[1], 1);
});
test('dusk is a soft, monotonic edge', () => {
  assert.equal(nightOf(1), 0);
  assert.equal(nightOf(-1), 1);
  for (let h = 0.3; h > -0.4; h -= 0.02) assert.ok(nightOf(h - 0.02) >= nightOf(h));
});
