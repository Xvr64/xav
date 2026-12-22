import test from 'node:test';
import assert from 'node:assert/strict';
import { eyePortrait, gazeToward, openWater, pupilFor, swimmingEye } from './whaleEye.ts';
import { articulate, scull, skinFrames } from './whale3dPose.ts';

test('the eye stands in open water, clear of the copy, on the cover and on Contact', () => {
  for (const [stage, w, h, clearRightOf] of [
    ['contact', 1440, 900, 985], ['contact', 1920, 1080, 1315], ['contact', 390, 844, 165], ['contact', 320, 568, 150],
    ['cover', 1440, 900, 1070], ['cover', 1920, 1080, 1420], ['cover', 390, 844, 0], ['cover', 320, 568, 0]
  ]) {
    const p = eyePortrait(stage, w, h);
    const half = p.half * p.length;
    assert.ok(p.x * w - half > clearRightOf, `${stage} ${w}: ${p.x * w - half}`);
    assert.ok(p.x * w + half < w, `${stage} ${w}: inside the screen`);
  }
});
test('a swimming whale keeps an eye large enough to read and near its own size', () => {
  assert.equal(swimmingEye(1200), 0.042);
  assert.ok(swimmingEye(450) * 450 > 25);
  assert.equal(swimmingEye(100), 0.07);
});
test('the pupil turns toward the cursor in the eye\'s own frame, whichever way the whale faces', () => {
  const left = [[1, 0], [0, -1]], right = [[-1, 0], [0, -1]];
  assert.ok(gazeToward(400, 0, 300, ...left)[0] > 0.7);
  assert.ok(gazeToward(400, 0, 300, ...right)[0] < -0.7);
  assert.ok(gazeToward(0, -400, 300, ...left)[1] > 0.7 && gazeToward(0, -400, 300, ...right)[1] > 0.7);
  assert.ok(Math.hypot(...gazeToward(1e6, 1e6, 300, ...left)) <= 1 + 1e-9);
  assert.deepEqual(gazeToward(0, 0, 300, ...left).map(Math.abs), [0, 0]);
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
  assert.ok(pupilFor(0, 100) > 0.1 && pupilFor(1e6, 100) <= 0.3);
});
test('turning the head moves the snout and leaves everything behind the shoulders in place', () => {
  const a = articulate({ distance: 0.3, effort: 0.5 });
  const rest = skinFrames(a), turned = skinFrames({ ...a, headYaw: 0.15, headPitch: 0.1 });
  assert.ok(turned.p[0] - rest.p[0] > 0.02, 'to its right');
  assert.ok(turned.p[1] - rest.p[1] > 0.01, 'and up');
  for (let n = 19; n < 48; n++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(turned.p[n * 4 + k] - rest.p[n * 4 + k]) < 1e-6);
});
test('the flippers scull each in its own time, slowly, and rest when nothing is asked of them', () => {
  const a = articulate({ distance: 0, effort: 0.3 });
  assert.deepEqual(scull(a, 0, 12, 0).flipperL, a.flipperL);
  let apart = 0, fastest = 0;
  for (let t = 0; t < 40; t += 1 / 30) {
    const now = scull(a, 0, t, 1), next = scull(a, 0, t + 1 / 30, 1);
    apart = Math.max(apart, Math.abs((now.flipperL.dihedral - a.flipperL.dihedral) - (now.flipperR.dihedral - a.flipperR.dihedral)));
    fastest = Math.max(fastest, Math.abs(next.flipperL.dihedral - now.flipperL.dihedral) * 30);
  }
  assert.ok(apart > 0.2 && fastest < 0.25, `${apart} ${fastest}`);
});
