import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACK, blendAt, blurAt, bodyOnScreen, depthAt, durationOf, edgeAt, eyeOnScreen, FILM_GLYPHS, filmTime, FRONT, handOver, HANDOVER, heldAfter,
  IMPACT_AT, JUMP_AT, landsOn, latticeAt, LENGTH, livedAt, MARK, marksAt, MAX_MARKS, newCrossing, newMarks, pageAt, shedFrom, SHEETS, stillnessAt,
  SURFACE_AT, surfaceAt, surfaceLine, throughX, thrown, whaleLook, whalesAt
} from './breachScene.ts';
import { articulate, qAxisAngle, qMul } from './whale3dPose.ts';
import { eyePortrait } from './whaleEye.ts';
import { ambientCamera } from './ambientWhaleScene.ts';

const VIEWS = [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 1920, height: 1080 }, { width: 768, height: 1024 }, { width: 320, height: 740 }];
const walk = (step = 0.01) => Array.from({ length: Math.floor(LENGTH / step) + 1 }, (_, i) => Math.min(LENGTH, i * step));

test('the water only ever gets lighter, from the bottom to the surface', () => {
  assert.equal(depthAt(0), 1);
  let last = 1;
  for (const t of walk()) { const d = depthAt(t); assert.ok(d <= last + 1e-9 && d >= 0, `at ${t}`); last = d; }
  assert.equal(depthAt(3.7), 0);
  assert.ok(depthAt(JUMP_AT) === 0, 'the page moves to the cover in the cover\'s own water');
});

test('the glyphs start where Contact stood and end where the cover stands, without a jump', () => {
  for (const v of VIEWS) {
    const from = 14000;
    assert.equal(Math.round(latticeAt(0, v, from)), from);
    assert.ok(Math.abs(latticeAt(LENGTH, v, from)) < 1e-6);
    let last = from;
    for (const t of walk(0.005)) {
      const y = latticeAt(t, v, from);
      assert.ok(Number.isFinite(y) && Math.abs(y - last) < from * 0.02, `${v.width} at ${t}: ${last} to ${y}`);
      last = y;
      const blur = blurAt(t, v, from);
      assert.ok(blur >= 0 && blur <= 1);
    }
    assert.ok(blurAt(3.9, v, from) < 0.001, 'nothing runs past in the hang');
  }
});

test('the surface is the lattice\'s own: the two never slide against each other', () => {
  const v = VIEWS[0];
  for (let t = 2; t < 5.5; t += 0.1) assert.ok(Math.abs(surfaceLine(t, v) + latticeAt(t, v, 0) - (surfaceLine(3, v) + latticeAt(3, v, 0))) < 1e-9);
  assert.equal(surfaceAt(1, v), null);
  assert.equal(surfaceAt(LENGTH, v), null);
  assert.ok(surfaceLine(3.9, v) > v.height * 0.55 && surfaceLine(3.9, v) < v.height * 0.75);
  assert.ok(surfaceLine(5.6, v) < 0, 'gone over the top before the cover is whole');
});

test('time runs at a quarter in the hang, and never backwards', () => {
  let last = -1;
  for (const t of walk()) { const k = livedAt(t); assert.ok(k > last); last = k; }
  assert.ok(Math.abs((livedAt(4) - livedAt(3.8)) / 0.2 - 0.25) < 1e-6);
  assert.ok(Math.abs((livedAt(2) - livedAt(1)) - 1) < 1e-9);
  assert.equal(stillnessAt(3.9), 1);
  assert.equal(stillnessAt(5), 0);
});

test('both whales hold a sound pose and move without a cut', () => {
  for (const v of VIEWS) {
    const cam = ambientCamera(v.width, v.height);
    let before = null;
    for (const t of walk(0.01)) {
      const { whales, blend } = whalesAt(t, 40 + t, v, null);
      assert.ok(blend >= 0 && blend <= 1);
      for (const w of whales) {
        assert.ok([...w.position, ...w.quaternion, w.scale, w.swim, w.speed, ...w.bend].every(Number.isFinite), `${v.width} at ${t}`);
        assert.ok(Math.abs(Math.hypot(...w.quaternion) - 1) < 1e-6 && Math.abs(Math.hypot(...w.fwd) - 1) < 1e-6);
        assert.ok(w.position[2] < cam.z - 0.4, 'never through the lens');
      }
      if (before) {
        const [a, b] = [before[0], whales[0]];
        const turn = 2 * Math.acos(Math.min(1, Math.abs(a.quaternion.reduce((s, q, i) => s + q * b.quaternion[i], 0))));
        assert.ok(turn < 0.12, `${v.width} at ${t}: turns ${turn}`);
        assert.ok(Math.hypot(...a.position.map((p, i) => p - b.position[i])) < 0.12, `${v.width} at ${t}: jumps`);
      }
      before = whales;
    }
  }
});

test('the film picks the whales up exactly where they were', () => {
  const v = VIEWS[0], start = [0, 1].map((i) => ({ position: [0.3 - i, 0.1, 0.1 - i], quaternion: [0, 0.6, 0, 0.8], scale: 1 - 0.1 * i, articulation: articulate({ distance: 3.2 + i }) }));
  const { whales } = whalesAt(0, 40, v, start);
  whales.forEach((w, i) => {
    w.position.forEach((p, k) => assert.ok(Math.abs(p - start[i].position[k]) < 1e-9));
    assert.ok(Math.abs(w.scale - start[i].scale) < 1e-9);
    assert.deepEqual(w.articulation.flipperL, start[i].articulation.flipperL);
  });
  assert.equal(blendAt(0), 1, 'and has them whole from the first frame');
});

test('the hang: two thirds of the whale stand in the air, above the middle of an empty frame', () => {
  for (const v of VIEWS.slice(0, 2)) {
    const body = bodyOnScreen(whalesAt(3.9, 40, v, null).whales[0], v, new Float32Array(48 * 3));
    let out = 0, top = Infinity;
    for (let n = 0; n < 48; n++) { if (body[n * 3 + 1] < edgeAt(body[n * 3], 3.9, v)) out++; top = Math.min(top, body[n * 3 + 1]); }
    assert.ok(out / 48 > 0.6 && out / 48 < 0.92, `${v.width}: ${out / 48}`);
    assert.ok(top > 40, 'its head is in the frame');
    assert.ok(whaleLook.opacity(3.9) > 0.99);
  }
});

test('it ends where the cover holds its whale', () => {
  for (const v of VIEWS) {
    const held = eyePortrait('cover', v.width, v.height), body = bodyOnScreen(whalesAt(LENGTH, 40, v, null).whales[0], v, new Float32Array(48 * 3));
    const n = Math.round(0.292 * 47);
    assert.ok(Math.hypot(body[n * 3] - held.x * v.width, body[n * 3 + 1] - held.y * v.height) < held.length * 0.08, `${v.width}`);
    assert.equal(blendAt(LENGTH), 0);
  }
});

test('the fall throws up torn sheets, to the left with the head, and never over the eye', () => {
  for (const v of VIEWS.slice(0, 2)) {
    const shed = shedFrom(v), marks = newMarks(), wide = v.width > 800, sheets = wide ? SHEETS.wide : SHEETS.narrow, middle = throughX(IMPACT_AT, v);
    assert.equal(new Set(sheets.map((s) => s.peak)).size, sheets.length, 'each on its own arc');
    for (const s of sheets) assert.ok(s.peak >= 4.72 && s.peak <= 4.95 && s.fingers.length >= 2 && s.fingers.length <= 4);
    for (const t of [4.66, 4.72, 4.8, 4.9, 5.02]) {
      marksAt(t, v, shed, marks);
      const eye = eyeOnScreen(whalesAt(t, 40, v, null).whales[0], v, { x: 0, y: 0 });
      let left = 0, above = 0, top = Infinity;
      for (let i = 0; i < marks.count; i++) {
        const [x, y, , , , tone] = marks.data.subarray(i * MARK, i * MARK + MARK);
        if (tone > FRONT + 1 && tone < BACK) continue;
        assert.equal(tone < 0, i >= marks.behind, 'the dark water before the whale, the pale behind it');
        assert.ok(Math.hypot(x - eye.x, y - eye.y) >= 40, `${v.width} at ${t}: ${x},${y} on the eye`);
        const over = edgeAt(x, t, v) - y;
        // Nothing hangs in the water under it: there is no tray
        assert.ok(over > -45, `${v.width} at ${t}: ${-over} px under the edge`);
        if (over > 0) { above++; top = Math.min(top, y); if (x < middle) left++; }
      }
      assert.ok(above > (wide ? 250 : 110), `${v.width} at ${t}: ${above}`);
      assert.ok(left / above > 0.55, `${v.width} at ${t}: ${left / above} to the left`);
      if (t === 4.8) assert.ok(edgeAt(middle, t, v) - top > (wide ? 250 : 170), `${v.width}: ${top}`);
    }
    // The last of the first sheet is still in the air when the others are down
    marksAt(5.3, v, shed, marks);
    let late = 0;
    for (let i = 0; i < marks.count; i++) if (edgeAt(marks.data[i * MARK], 5.3, v) - marks.data[i * MARK + 1] > 20) late++;
    assert.ok(late > 5 && late < 120, `${v.width}: ${late} at 5.3`);
  }
});

test('the live whale is taken up where the film leaves its own', () => {
  const v = VIEWS[0], film = whalesAt(LENGTH, 40, v, null).whales[0];
  const live = () => ({ position: [0.5, 0.2, -0.3], quaternion: [0, 0.6, 0, 0.8], scale: 1, articulation: articulate({ distance: 1 }) });
  const a = live(); handOver(a, film, 0, v, newCrossing(0));
  a.position.forEach((p, i) => assert.ok(Math.abs(p - film.position[i]) < 1e-9));
  const b = live(); handOver(b, film, HANDOVER, v, newCrossing(0));
  b.position.forEach((p, i) => assert.ok(Math.abs(p - live().position[i]) < 1e-9));
  assert.ok(Math.abs(Math.sin((b.articulation.stroke - live().articulation.stroke) / 2)) < 1e-9, 'its tail is in its own beat');
  assert.equal(heldAfter(0), 1); assert.equal(heldAfter(HANDOVER), 0);
  // The film's own whale has come to rest before the landing
  const eye = (t) => bodyOnScreen(whalesAt(t, 40, v, null).whales[0], v, new Float32Array(48 * 3)).slice(39, 41);
  const [p, q] = [eye(LENGTH - 0.1), eye(LENGTH + 1.5)];
  assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 60);
});

/** The angle between two attitudes (degrees), and how far a tail has beaten on between two frames. */
const between = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, i) => s + x * b[i], 0)))) * 180) / Math.PI;
const beaten = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

test('a whale that passes opposite the pose it is leaving is not thrown over, and its tail never beats back', () => {
  for (const v of VIEWS.slice(0, 2)) for (const i of [0, 1]) for (const turn of [-1.9, -1.2, 1.2, 1.9]) for (const beat of [0.55, 1.2, 3]) for (let phase = 0; phase < 6.3; phase += 0.7) {
    const way = newCrossing(i);
    let was = null;
    for (let after = 0; after <= HANDOVER + 0.05; after += 1 / 60) {
      const film = whalesAt(LENGTH + after, 40 + after, v, null).whales[i];
      // It turns through the opposite of the film's pose half way across, and swims in a beat of its own
      const live = {
        position: [0.2, 0.1, -0.3], scale: 1, articulation: { ...articulate({ distance: 1 }), stroke: phase + beat * after },
        quaternion: qMul(qAxisAngle([0, 1, 0], Math.PI + turn * 0.5 * (after - 1.75)), film.quaternion)
      };
      const own = live.articulation.stroke, self = live.quaternion;
      handOver(live, film, after, v, way);
      const now = { q: live.quaternion, stroke: live.articulation.stroke };
      if (was) {
        assert.ok(between(was.q, now.q) < 6, `${v.width}, ${i}, ${turn} at ${after}: ${between(was.q, now.q)} degrees in a frame`);
        const on = beaten(was.stroke, now.stroke);
        assert.ok(on >= -1e-9 && on < 0.2, `${v.width}, ${i}, ${beat}, ${phase} at ${after}: ${on} rad in a frame`);
      }
      was = now;
      if (after >= HANDOVER) assert.ok(between(self, now.q) < 0.01 && Math.abs(beaten(own, now.stroke)) < 0.02, `${v.width}, ${i}, ${turn}, ${beat}, ${phase} at ${after}: ${between(self, now.q)}, ${beaten(own, now.stroke)}`);
    }
  }
});

test("the film takes a whale up in the beat it was in, and the near one is in the film's own by the time it is back", () => {
  for (const v of VIEWS.slice(0, 2)) for (let phase = 0; phase < 6.3; phase += 0.35) {
    const start = [0, 1].map((i) => ({ position: [0.3 * i, 0.1, -0.4], scale: 1, quaternion: qAxisAngle([0, 1, 0], 1 + 2 * i + phase), articulation: { ...articulate({ distance: 1 }), stroke: phase } }));
    for (const i of [0, 1]) {
      let was = null;
      for (let t = 0; t < 1.6; t += 1 / 60) {
        const w = whalesAt(t, 40 + t, v, start).whales[i], now = { q: w.quaternion, stroke: w.articulation.stroke };
        if (!was) assert.ok(Math.abs(beaten(phase, now.stroke)) < 1e-9 && between(start[i].quaternion, now.q) < 0.01);
        else {
          assert.ok(between(was.q, now.q) < 12, `${i} at ${t}`);
          const on = beaten(was.stroke, now.stroke);
          assert.ok(on >= -1e-9 && on < 0.6, `${v.width}, ${i}, ${phase} at ${t}: ${on}`);
        }
        was = now;
      }
    }
    assert.ok(Math.abs(beaten(whalesAt(1.1, 40, v, start).whales[0].articulation.stroke, whalesAt(1.1, 40, v, null).whales[0].articulation.stroke)) < 1e-9);
  }
});

test('the characters stay finite, within their budget, and end with the film', () => {
  for (const v of VIEWS) {
    const shed = shedFrom(v), marks = newMarks();
    let most = 0;
    for (const t of walk(0.05)) {
      marksAt(t, v, shed, marks);
      most = Math.max(most, marks.count);
      for (let i = 0; i < marks.count * MARK; i++) assert.ok(Number.isFinite(marks.data[i]), `${v.width} at ${t}`);
      for (let i = 0; i < marks.count; i++) assert.ok(marks.data[i * MARK + 4] >= 0 && marks.data[i * MARK + 4] < FILM_GLYPHS.length);
    }
    assert.ok(most > 100 && most < MAX_MARKS, `${v.width}: ${most}`);
    marksAt(0, v, shed, marks); assert.equal(marks.count, 0);
    marksAt(LENGTH, v, shed, marks); assert.equal(marks.count, 0);
  }
});

test('thrown water goes up fast and comes down slowly', () => {
  assert.equal(thrown(0), 0);
  assert.ok(Math.abs(thrown(0.24) - 1) < 1e-9);
  assert.ok(thrown(0.13) > 0.7, 'most of its height an eighth of a second after the body strikes');
  assert.ok(thrown(0.24 + 0.2) > thrown(0.24 - 0.2));
  assert.ok(thrown(1.5) < 0);
});

test("the water's edge is found on the shape the shader draws", () => {
  const v = VIEWS[0];
  for (let t = 3.05; t < 5.4; t += 0.05) {
    const y = edgeAt(throughX(t, v), t, v);
    assert.ok(Number.isFinite(y) && Math.abs(y - surfaceLine(t, v)) < v.height * 0.5, `at ${t}: ${y}`);
  }
});

test('an interruption lands on Contact below the surface and on the cover above it', () => {
  assert.equal(landsOn(0), 'contact');
  assert.equal(landsOn(SURFACE_AT - 0.01), 'contact');
  assert.equal(landsOn(SURFACE_AT), 'cover');
  assert.equal(landsOn(LENGTH), 'cover');
  assert.ok(JUMP_AT > SURFACE_AT && JUMP_AT < IMPACT_AT);
});

test('the page gives way and comes back whole; a phone sees the whole film too', () => {
  assert.equal(pageAt.copy(0), 1); assert.equal(pageAt.copy(0.5), 0);
  assert.equal(pageAt.chrome(0), 1); assert.equal(pageAt.chrome(2), 0); assert.equal(pageAt.chrome(LENGTH), 1);
  for (let i = 0; i < 24; i++) { assert.equal(pageAt.letter(JUMP_AT, i, 24), 0); assert.equal(pageAt.letter(LENGTH, i, 24), 1); }
  for (const v of VIEWS) { assert.equal(filmTime(durationOf(v), v), LENGTH); assert.equal(filmTime(99, v), LENGTH); assert.equal(filmTime(0, v), 0); }
});
