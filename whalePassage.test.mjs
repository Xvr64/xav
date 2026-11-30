import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WHALE_PASSAGE_DURATION_MS,
  WHALE_PASSAGE_STATIC_P,
  passageBlendWeight,
  passagePath,
  passageStillness,
  samplePassageReveal,
  samplePassageWhales,
  wordPassageReveal
} from './whalePassageScene.ts';
import { ambientCamera, projectedBounds } from './ambientWhaleScene.ts';
import { qRotate, vLen, vSub } from './whale3dPose.ts';
import { WAKE_BODIES, newWakeTracker, trackWake } from './oceanWake.ts';

const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const heading = (pose) => qRotate(pose.quaternion, [0, 0, -1]);

const projectedLengthPx = (pose, cam, width, height) => {
  const nose = [
    pose.position[0] + heading(pose)[0] * 0.5 * pose.scale,
    pose.position[1] + heading(pose)[1] * 0.5 * pose.scale,
    pose.position[2] + heading(pose)[2] * 0.5 * pose.scale
  ];
  const tail = [
    pose.position[0] - heading(pose)[0] * 0.5 * pose.scale,
    pose.position[1] - heading(pose)[1] * 0.5 * pose.scale,
    pose.position[2] - heading(pose)[2] * 0.5 * pose.scale
  ];
  const proj = (pt) => {
    const d = Math.max(0.2, cam.z - pt[2]);
    return [(pt[0] * cam.z) / (d * cam.halfW) * 0.5 * width, (pt[1] * cam.z) / (d * cam.halfH) * 0.5 * height];
  };
  const a = proj(nose);
  const b = proj(tail);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

test('passage timing and stillness curve hush over 0.00..0.18 and relax cleanly before handoff', () => {
  assert.ok(WHALE_PASSAGE_DURATION_MS >= 4800 && WHALE_PASSAGE_DURATION_MS <= 5400);
  assert.equal(passageStillness(0), 0);
  assert.equal(passageStillness(0.18), 1);
  assert.equal(passageStillness(0.45), 1);
  assert.ok(passageStillness(0.09) > 0.3 && passageStillness(0.09) < 0.7);
  assert.equal(passageStillness(0.92), 0);
  assert.equal(passageStillness(1), 0);

  // Handoff blend eases 1 -> 0 over [0.82, 1.00]
  assert.equal(passageBlendWeight(0.5, 'magnetic'), 1);
  assert.equal(passageBlendWeight(0.82, 'magnetic'), 1);
  assert.ok(passageBlendWeight(0.91, 'magnetic') > 0.4 && passageBlendWeight(0.91, 'magnetic') < 0.6);
  assert.equal(passageBlendWeight(1.0, 'magnetic'), 0);

  // Scroll mode eases in [0, 0.08] and out [0.82, 1.00]
  assert.equal(passageBlendWeight(0, 'scroll'), 0);
  assert.equal(passageBlendWeight(0.5, 'scroll'), 1);
  assert.equal(passageBlendWeight(1, 'scroll'), 0);
});

for (const [width, height] of [[1440, 900], [1280, 800], [390, 844], [320, 740]]) {
  test(`choreography ${width}x${height}: smooth motion, solo emergence, z_0 - z_1 >= 2.2, and scale ratio`, () => {
    const cam = ambientCamera(width, height);
    let prevPoses = null;

    // Solo emergence before Whale 1 enters (0.10..0.24)
    const early = samplePassageWhales(0.12, 0.6, width, height);
    assert.equal(early.whales[0].visible, true);
    assert.equal(early.whales[1].visible, false, 'Whale 0 emerges solo before Whale 1 appears');
    assert.ok(early.whales[0].position[2] < -2.4, `Whale 0 starts deep in -Z (${early.whales[0].position[2]})`);
    assert.ok(early.globalOpacity > 0 && early.globalOpacity < 0.35, 'Whale 0 fades in smoothly out of haze');

    // Step through full passage at 30 Hz equivalent
    const steps = 150;
    for (let k = 0; k <= steps; k++) {
      const p = k / steps;
      const t = p * (WHALE_PASSAGE_DURATION_MS / 1000);
      const s = samplePassageWhales(p, t, width, height);
      for (let i = 0; i < 2; i++) {
        const w = s.whales[i];
        assert.ok([...w.position, ...w.quaternion].every(Number.isFinite));
        assert.ok(Math.abs(Math.hypot(...w.quaternion) - 1) < 1e-6);
        assert.ok(vLen(w.fwd) > 0.999);
        if (prevPoses) {
          const stepDist = vLen(vSub(w.position, prevPoses[i].position));
          const stepAng = angle(w.quaternion, prevPoses[i].quaternion);
          assert.ok(stepDist < 0.14, `whale ${i} smooth step at p=${p.toFixed(2)}: ${stepDist.toFixed(3)}`);
          assert.ok(stepAng < 0.10, `whale ${i} smooth rotation at p=${p.toFixed(2)}: ${stepAng.toFixed(3)}`);
        }
      }
      // Enforce z_0 - z_1 >= 2.2 throughout the crossing window [0.28, 0.86]
      if (p >= 0.28 && p <= 0.86) {
        const dz = s.whales[0].position[2] - s.whales[1].position[2];
        assert.ok(dz >= 2.2, `z_0 - z_1 = ${dz.toFixed(2)} < 2.2 at p=${p.toFixed(2)}`);
      }
      prevPoses = s.whales;
    }

    // Crossing midpoint (p = 0.54): scale-anchor ratio, viewport framing (>= 85%), and open-water vertical separation
    const mid = samplePassageWhales(0.54, 2.7, width, height);
    assert.equal(mid.whales[0].visible, true);
    assert.equal(mid.whales[1].visible, true);
    assert.ok(mid.whales[0].position[2] > (width < 768 ? -0.55 : -0.25), `Whale 0 reaches crisp near plane (${mid.whales[0].position[2].toFixed(2)})`);
    assert.ok(mid.whales[1].position[2] < -2.45, 'Whale 1 stays on distant scale-anchor plane');

    const len0 = projectedLengthPx(mid.whales[0], cam, width, height);
    const len1 = projectedLengthPx(mid.whales[1], cam, width, height);
    const ratio = len1 / Math.max(1e-4, len0);
    assert.ok(ratio >= 0.32 && ratio <= 0.50, `far/near projected length ratio ${ratio.toFixed(3)} (Whale 0 >= 2x Whale 1)`);

    // Whale 1 enters strictly off-screen left at p = 0.25 (zero pop-in)
    const enter1 = samplePassageWhales(0.25, 1.25, width, height);
    const enter1Bounds = projectedBounds(enter1.whales[1], cam);
    assert.ok(enter1Bounds[1] < -1.0, `Whale 1 starts off-screen left at p=0.25 (${enter1Bounds[1].toFixed(2)})`);

    // Mobile & desktop framing (>= 85% unclipped at p = 0.54)
    for (let i = 0; i < 2; i++) {
      const [x0, x1, y0, y1] = projectedBounds(mid.whales[i], cam);
      const fracX = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) / Math.max(1e-4, x1 - x0);
      const fracY = Math.max(0, Math.min(1, y1) - Math.max(-1, y0)) / Math.max(1e-4, y1 - y0);
      assert.ok(fracX >= 0.85 && fracY >= 0.85, `whale ${i} framed (${fracX.toFixed(2)} x ${fracY.toFixed(2)})`);
    }

    // Clear band of open water between Whale 0 (lower-mid) and Whale 1 (upper-opposite) across crossing [0.32, 0.82]
    for (let k = 0; k <= 25; k++) {
      const pc = 0.32 + 0.50 * (k / 25);
      const sc = samplePassageWhales(pc, pc * 5.1, width, height);
      const b0 = projectedBounds(sc.whales[0], cam);
      const b1 = projectedBounds(sc.whales[1], cam);
      const gap = b1[2] - b0[3];
      assert.ok(gap > 0.08, `Whales vertically separated at p=${pc.toFixed(2)}: gap=${gap.toFixed(3)}`);
    }
  });
}

test('reduced motion samples a deterministic calm composed tableau at p = 0.54', () => {
  const a = samplePassageWhales(0.1, 0, 1440, 900, { reduced: true });
  const b = samplePassageWhales(0.9, 12.5, 1440, 900, { reduced: true });
  assert.equal(a.p, WHALE_PASSAGE_STATIC_P);
  assert.deepEqual(a, b);
  assert.equal(a.whales[0].visible, true);
  assert.equal(a.whales[1].visible, true);
  assert.equal(a.globalOpacity, 1);
  assert.equal(a.blend, 1);
  assert.ok(a.whales[0].position[2] - a.whales[1].position[2] >= 2.2);
});

test('depth-weighted wake scaling differentiates near vs far whale currents without breaking default trackWake', () => {
  const makeSpine = (x, y, step) => {
    const s = new Float32Array(96);
    for (let n = 0; n < 48; n++) { s[n * 2] = x - n * step; s[n * 2 + 1] = y; }
    return s;
  };
  const tracker = newWakeTracker();
  const out = {
    bodies: Array.from({ length: WAKE_BODIES }, () => ({
      x: 0, y: 0, r: 1, ux: 0, uy: 0, strength: 0, churn: 0, spread: 1, wash: false, bow: 0, flank: 0
    })),
    count: 0
  };
  // Whale 0 near (step=25px -> length~1100px), Whale 1 far (step=10px -> length~440px)
  trackWake(tracker, [makeSpine(900, 500, 25), makeSpine(400, 300, 10)], 1, 0, 1 / 30, 900, out, [1, 0.45]);
  trackWake(tracker, [makeSpine(904, 500, 25), makeSpine(401.6, 300, 10)], 1, 0, 1 / 30, 900, out, [1, 0.45]);
  assert.equal(out.count, 8);
  // Near whale's wake radius and strength exceed distant whale's
  assert.ok(out.bodies[1].r > out.bodies[5].r * 2.0, 'near whale girth wake radius > 2x far whale');
  assert.ok(out.bodies[1].strength > out.bodies[5].strength * 1.5, 'near whale wake strength clearly stronger than far whale');
});

test('solo-whale distance fade baseline, reduced-motion wake sync, and manta suppression are wired cleanly', () => {
  const rendererSrc = readFileSync(new URL('./whale3dRenderer.ts', import.meta.url), 'utf8');
  assert.ok(rendererSrc.includes('setDepthBaseline('), 'solo whale distance fade baseline exposed');
  assert.ok(rendererSrc.includes('this.depthBaseline'), 'render() applies depthBaseline');

  const bgSrc = readFileSync(new URL('./AsciiWhaleBackground.tsx', import.meta.url), 'utf8');
  assert.ok(bgSrc.includes('if (whalePassage.active) return true;'), 'manta ray suppressed during active passage');

  const runtimeSrc = readFileSync(new URL('./ambientWhaleRuntime.ts', import.meta.url), 'utf8');
  assert.ok(runtimeSrc.includes('whaleSpinesStage.refresh?.()'), 'reduced-motion runtime notifies ocean when spines publish');

  const oceanSrc = readFileSync(new URL('./asciiOcean.ts', import.meta.url), 'utf8');
  assert.ok(oceanSrc.includes('whaleSpinesStage.refresh = onSpinesReady'), 'ocean subscribes to reduced-motion spine updates');
});

test('swimming whales reveal upper copy left-to-right and lower copy right-to-left without cipher scramble', () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const early = samplePassageReveal(0.14, width, height);
    assert.equal(wordPassageReveal(width * 0.2, height * 0.2, early), 0, 'upper copy hidden while intro fades');
    assert.equal(wordPassageReveal(width * 0.8, height * 0.7, early), 0, 'lower copy hidden while intro fades');

    const mid = samplePassageReveal(0.50, width, height);
    const upperLeft = wordPassageReveal(width * 0.15, height * 0.18, mid);
    const upperRight = wordPassageReveal(width * 0.85, height * 0.18, mid);
    assert.ok(upperLeft > upperRight, `Whale 1 reveals upper copy left-to-right on ${width}x${height} (${upperLeft.toFixed(2)} > ${upperRight.toFixed(2)})`);

    const lowerRight = wordPassageReveal(width * 0.85, height * 0.68, mid);
    const lowerLeft = wordPassageReveal(width * 0.10, height * 0.68, mid);
    assert.ok(lowerRight > lowerLeft, `Whale 0 reveals lower copy right-to-left on ${width}x${height} (${lowerRight.toFixed(2)} > ${lowerLeft.toFixed(2)})`);

    const late = samplePassageReveal(0.95, width, height);
    for (const fx of [0.05, 0.5, 0.95]) {
      for (const fy of [0.15, 0.5, 0.85]) {
        assert.equal(wordPassageReveal(width * fx, height * fy, late), 1, `all copy settled by p=0.95 at (${fx},${fy})`);
      }
    }
  }

  const magneticSrc = readFileSync(new URL('./magneticCV.ts', import.meta.url), 'utf8');
  assert.match(magneticSrc, /if \(isWhalePassage\) \{\s+lastVeilFragments = 0;/, 'Whale Passage skips cipher.begin');
  assert.ok(magneticSrc.includes('samplePassageReveal(p, width, height)'), 'Whale Passage drives word reveal from swimming whales');
  assert.ok(magneticSrc.includes('wordPassageReveal(w.x, w.blockY, reveal)'), 'Whale Passage applies per-word whale wake reveal');
});
