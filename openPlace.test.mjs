import test from 'node:test';
import assert from 'node:assert/strict';
import { openPlace } from './openPlace.ts';

const area = (p) => p.width * p.height;
const box = (left, top, width, height) => ({ left, top, width, height });
const apart = (p, b, margin) => p.left + p.width <= b.left - margin || p.left >= b.left + b.width + margin || p.top + p.height <= b.top - margin || p.top >= b.top + b.height + margin;

test('the place found is clear of every line of copy, and is the largest there is', () => {
  const copy = [box(60, 60, 400, 80), box(60, 300, 500, 60), box(60, 420, 700, 60)];
  const place = openPlace(copy, 1440, 900, area);
  for (const b of copy) assert.ok(apart(place, b, 14));
  // Right of the words, the full height; or under them, the full width: whichever is larger
  assert.ok(area(place) >= Math.max((1440 - 760 - 40) * 880, 1430 * (900 - 480 - 40)) * 0.97);
});

test('what it is worth decides which', () => {
  const copy = [box(0, 400, 1440, 100)];
  assert.ok(openPlace(copy, 1440, 900, (p) => area(p) / (1 + p.top)).top < 100);
  assert.ok(openPlace(copy, 1440, 900, (p) => area(p) * p.top).top > 500);
  assert.equal(openPlace([box(0, 0, 1440, 900)], 1440, 900, area), null);
  assert.equal(openPlace(copy, 1440, 900, () => 0), null);
});
