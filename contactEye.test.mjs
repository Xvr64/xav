import test from 'node:test';
import assert from 'node:assert/strict';
import { eyeAt, eyePortrait, gazeToward } from './contactEye.ts';

test('the eye stands in open water, clear of the address and the short lines of Contact', () => {
  for (const [w, h, clearRightOf] of [[1440, 900, 985], [1920, 1080, 1315], [390, 844, 165], [320, 568, 150]]) {
    const p = eyePortrait(w, h);
    assert.ok(p.x * w - p.half > clearRightOf, `${w}: ${p.x * w - p.half}`);
    assert.ok(p.x * w + p.half < w, `${w}: inside the screen`);
  }
});
test('the pupil turns toward the cursor, in the eye\'s own frame, and never leaves it', () => {
  const [x, y] = gazeToward(400, 0, 300, 0);
  assert.ok(x > 0.7 && x < 1 && Math.abs(y) < 1e-9);
  assert.ok(gazeToward(-400, 0, 300, 0)[0] < -0.7);
  const turned = gazeToward(0, 400, 300, Math.PI / 2);
  assert.ok(turned[0] > 0.7 && Math.abs(turned[1]) < 1e-9);
  assert.ok(Math.hypot(...gazeToward(1e6, 1e6, 300, 0.5)) <= 1);
  assert.deepEqual(gazeToward(0, 0, 300, 0.5), [0, 0]);
});
test('closed, it is only a lid; open, it has an iris around a dark pupil that follows the gaze', () => {
  const kinds = (open, gx) => {
    const seen = new Set();
    for (let x = -1.5; x <= 1.5; x += 0.05) for (let y = -0.8; y <= 0.9; y += 0.05) { const c = eyeAt(x, y, open, gx, 0, 0); if (c) seen.add(c.ink); }
    return seen;
  };
  assert.deepEqual([...kinds(0, 0)], ['lid']);
  for (const ink of ['lid', 'white', 'iris', 'glint']) assert.ok(kinds(1, 0).has(ink), ink);
  assert.equal(eyeAt(0.05, 0, 1, 0, 0, 0), null);
  assert.equal(eyeAt(0.47, 0, 1, 1, 0, 0), null);
  assert.notEqual(eyeAt(0.05, 0, 1, 1, 0, 0), null);
});
