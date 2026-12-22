import test from 'node:test';
import assert from 'node:assert/strict';
import { eyePortrait, gazeToward, openWater, pupilFor } from './contactEye.ts';

test('the eye stands in open water, clear of the address and the short lines of Contact', () => {
  for (const [w, h, clearRightOf] of [[1440, 900, 985], [1920, 1080, 1315], [390, 844, 165], [320, 568, 150]]) {
    const p = eyePortrait(w, h);
    const half = p.half * p.length;
    assert.ok(p.x * w - half > clearRightOf, `${w}: ${p.x * w - half}`);
    assert.ok(p.x * w + half < w, `${w}: inside the screen`);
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
test('the visitor\'s light goes out over a line of copy and is whole in open water', () => {
  const line = [{ left: 100, top: 100, width: 200, height: 20 }];
  assert.equal(openWater(line, 150, 110, 200), 0);
  assert.equal(openWater(line, 310, 110, 200), 0);
  assert.equal(openWater(line, 150, 420, 200), 1);
  assert.equal(openWater([], 0, 0, 200), 1);
  assert.ok(openWater(line, 400, 110, 200) < openWater(line, 450, 110, 200));
});
test('the pupil tightens as the light comes near, and never closes', () => {
  assert.ok(pupilFor(0, 100) < pupilFor(200, 100) && pupilFor(200, 100) < pupilFor(900, 100));
  assert.ok(pupilFor(0, 100) > 0.1 && pupilFor(1e6, 100) <= 0.25);
});
