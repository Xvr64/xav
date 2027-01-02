import test from 'node:test';
import assert from 'node:assert/strict';
import { PASSAGE, courseFor, halfBeam, within } from './shipCourse.ts';

const SCREENS = [[1440, 900], [1280, 720], [1920, 1080], [2560, 1300], [1024, 768], [768, 1024], [390, 844], [390, 664], [320, 740]];
/** Whether any of the hull is on the screen `t` seconds in. */
const seen = (c, w, h, t) => {
  const x = c.x + c.cos * c.speed * t, y = c.y + c.sin * c.speed * t;
  for (let u = -1; u <= 1; u += 0.02) for (const side of [-1, 0, 1]) {
    const a = u * c.long, b = side * halfBeam(c.beam, u), px = x + a * c.cos - b * c.sin, py = y + a * c.sin + b * c.cos;
    if (px > 0 && px < w && py > 0 && py < h) return true;
  }
  return false;
};

test('on every screen it comes from out of sight, crosses it and is gone before the end', () => {
  for (const [w, h] of SCREENS) {
    const c = courseFor(w, h);
    assert.equal(seen(c, w, h, 0), false, `${w}x${h} at the start`);
    assert.equal(seen(c, w, h, PASSAGE * 0.41), true, `${w}x${h} half way`);
    assert.equal(seen(c, w, h, PASSAGE - 0.6), false, `${w}x${h} at the end`);
  }
});

test('the hull is closed at both ends and widest amidships', () => {
  assert.equal(halfBeam(50, 1), 0);
  assert.ok(halfBeam(50, -1) < 1e-3);
  assert.equal(halfBeam(50, 0), 50);
  const c = courseFor(1440, 900);
  // Past the bow and the stern the water is clear right across, not only beyond the beam
  for (const u of [1.01, -1.01]) assert.ok(within(c, u, c.beam * 0.8) < -c.beam * 0.7);
  assert.ok(within(c, 0, 0) > 0 && within(c, 1.1, 0) < 0 && within(c, 0, c.beam + 5) < 0);
});
