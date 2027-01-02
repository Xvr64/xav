import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWhaleGeometry, SPINE_NODES } from './whale3dAnatomy.ts';
import { qAxisAngle } from './whale3dPose.ts';
import { LOFTS, WIRE_FROM, lensComposite, meshLines, spineQuads } from './whaleLensShader.ts';
import { BODY_POINTS, CLOSE, EYE_FACES, EYE_OUT, EYE_WITHIN, FADE, GROW, HOLD_MS, LEAST_ROOM, SPINE, besideWords, clearRun, clearStretch, createTouchGate, createTurn, drift, eyeSeen, gapTo, holdOn, lengthIn, newBody, liftTime, newEye, newLens, openRegion, roomAt, sizeLens, spineAt, stepEye, stepLens, stepLift, swim, wayAt } from './whaleLensGate.ts';

/** The nearer way between two turns, asked afresh each time: what throws a whale over as the two pass opposite. */
const nearer = (a, b, t) => {
  const d = a.reduce((sum, x, i) => sum + x * b[i], 0), angle = Math.acos(Math.min(1, Math.abs(d))), s = Math.sin(angle) || 1;
  const [from, to] = angle < 1e-4 ? [1 - t, t] : [Math.sin((1 - t) * angle) / s, Math.sin(t * angle) / s];
  return a.map((x, i) => x * from + (d < 0 ? -b[i] : b[i]) * to);
};

test('every line of the wire is an edge of the whale\'s own mesh', () => {
  const g = buildWhaleGeometry();
  const key = (a, b) => (a < b ? a * g.vertexCount + b : b * g.vertexCount + a);
  const edges = new Set();
  for (let i = 0; i < g.index.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) edges.add(key(g.index[i + a], g.index[i + b]));
  const { index: lines, upto } = meshLines();
  assert.equal(upto.length, WIRE_FROM.length);
  assert.equal(upto.at(-1), lines.length);
  assert.ok(upto.every((n, k) => n % 2 === 0 && (k ? n > upto[k - 1] && WIRE_FROM[k] > WIRE_FROM[k - 1] : n > 2000)), upto.join());
  assert.ok(lines.length / 2 < edges.size * 0.7, 'its rings and meridians, not the triangles\' diagonals');
  const seen = new Set();
  for (let i = 0; i < lines.length; i += 2) {
    assert.ok(edges.has(key(lines[i], lines[i + 1])), `line ${i / 2} (${lines[i]}, ${lines[i + 1]}) is nobody's edge`);
    seen.add(key(lines[i], lines[i + 1]));
  }
  assert.equal(seen.size, lines.length / 2, 'none is drawn twice');
  // Every part of the animal has its share: body, fin, both flippers, flukes
  const parts = new Set(Array.from(lines, (v) => g.info[v * 4]));
  assert.deepEqual([...parts].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual([...new Set(Array.from(lines.slice(0, upto[0]), (v) => g.info[v * 4]))].sort(), [0, 1, 2, 3, 4]);
  assert.equal(LOFTS.length, g.parts.length);
});

test('on the torso of a large whale the lines are no more than 24 px apart', () => {
  const g = buildWhaleGeometry(), [{ around, steps }] = LOFTS;
  const at = (i, j) => [0, 1, 2].map((k) => g.rest[(i * around + j) * 3 + k]);
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const rings = [], meridians = [];
  for (let i = 30; i < 70; i++) for (let j = 0; j < around; j++) { rings.push(gap(at(i, j), at(i + 1, j))); meridians.push(gap(at(i, j), at(i, (j + 1) % around))); }
  const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
  const [ring, meridian] = [middle(rings), middle(meridians)];
  // The nearer whale is about 1380 px long on a 1440 screen, and more when it swims up
  for (const long of [WIRE_FROM[2], 1380, 1700]) assert.ok(Math.max(ring * steps[2][0], meridian * steps[2][1]) * long <= 24, `${long}: ${(ring * long).toFixed(1)} and ${(meridian * long).toFixed(1)} px`);
  assert.ok(Math.max(ring * steps[1][0], meridian * steps[1][1]) * 880 <= 24, 'and on a tablet');
});

test('the spine is the skin texture\'s nodes, each once, joined in order', () => {
  const { node, corner, index } = spineQuads();
  assert.equal(SPINE, SPINE_NODES);
  assert.equal(node.length, corner.length);
  assert.equal(index.length, (SPINE_NODES - 1 + SPINE_NODES) * 6);
  const points = [], strokes = [];
  for (let v = 0; v < node.length; v += 8) (node[v] === node[v + 1] ? points : strokes).push([node[v], node[v + 1]]);
  assert.deepEqual(points.map(([a]) => a), Array.from({ length: SPINE_NODES }, (_, n) => n));
  assert.ok(strokes.every(([a, b], n) => a === n && b === n + 1));
  assert.ok(index.every((v) => v < node.length / 2));
});

test('the composite without a lens is the shader it was, and the lens only adds to it', () => {
  const source = readFileSync(new URL('./whale3dRenderer.ts', import.meta.url), 'utf8');
  assert.match(source, /fragmentShader: compositeShader\(\),/);
  assert.match(source, /if \(lens\) this\.quad\.material = lens\.composite;/);
  assert.match(source, /const lens = this\.lens\?\.open \? this\.lens : null;/);
  const { head, cell } = lensComposite((ch) => ch.charCodeAt(0));
  assert.ok(head.includes('bool lensPixel(') && cell.includes('lensPixel('));
  assert.ok(!/undefined|NaN/.test(head + cell));
});

/** A whale lying level from x = 200 (snout) to 1000, 60 px thick each side at its middle. */
const level = (x0 = 200, x1 = 1000, y = 400) => {
  const b = newBody();
  assert.equal(b.length, BODY_POINTS * 3);
  for (let n = 0; n < SPINE; n++) b.set([x0 + ((x1 - x0) * n) / (SPINE - 1), y, 60 * Math.sin((Math.PI * n) / (SPINE - 1))], n * 3);
  return b;
};

test('the lens sits at the pointer over the whale and rides its edge beyond it', () => {
  const b = level();
  const on = holdOn(b, 600, 430);
  assert.deepEqual([on.x, on.y, on.off].map(Math.round), [600, 430, 0]);
  assert.ok(Math.abs(on.node - 23.5) < 0.1);
  const off = holdOn(b, 600, 600);
  assert.ok(Math.abs(off.y - 460) < 1 && Math.abs(off.off - 140) < 1);
  // Across the edge it does not jump
  let last = holdOn(b, 600, 400);
  for (let y = 401; y < 700; y++) { const h = holdOn(b, 600, y); assert.ok(Math.hypot(h.x - last.x, h.y - last.y) < 1.6); last = h; }
  assert.equal(holdOn(newBody(), 600, 400), null, 'no animal, no lens');
});

test('the way along the spine keeps to what can be seen, and to open water when asked', () => {
  const b = level(-400, 1000);
  const run = clearRun(b, [], 1440, 900, 80, 0);
  assert.ok(spineAt(b, run[0]).x >= 80 && spineAt(b, run[1]).x <= 1360);
  const copy = [{ left: 500, top: 380, width: 300, height: 40 }];
  const clear = clearRun(b, copy, 1440, 900, 80, 60);
  for (let n = clear[0]; n <= clear[1]; n++) { const { x } = spineAt(b, n); assert.ok(x < 500 || x > 800, `node ${n} at ${x}`); }
  assert.equal(clearRun(level(1600, 2400), [], 1440, 900, 80, 0), null, 'off screen');
  assert.equal(clearRun(newBody(), [], 1440, 900, 80, 0), null);
  assert.ok(drift(0) === 0 && Math.abs(drift(1) - 1) < 1e-9);
  for (let t = 0; t < 1; t += 0.01) assert.ok(drift(t + 0.01) > drift(t), 'never back');
});

/** The lines of the Work chapter at rest, as the page lays them out (left, top, right, bottom). */
const LINES = {
  390: [[326, 35, 370, 55], [20, 63, 235, 102], [20, 199, 54, 218], [20, 235, 300, 264], [20, 272, 302, 297], [20, 297, 312, 322], [20, 322, 110, 347], [20, 363, 293, 383], [20, 465, 54, 484], [20, 500, 284, 529], [20, 546, 137, 566], [20, 574, 365, 600], [20, 600, 245, 625], [20, 641, 310, 660]],
  430: [[364, 38, 408, 58], [22, 70, 238, 109], [22, 206, 56, 225], [22, 241, 302, 270], [22, 278, 388, 304], [22, 304, 302, 329], [22, 345, 295, 364], [22, 446, 56, 465], [22, 482, 286, 511], [22, 527, 139, 547], [22, 555, 367, 581], [22, 581, 247, 606], [22, 622, 312, 641]],
  320: [[256, 31, 300, 51], [20, 55, 235, 94], [20, 191, 54, 210], [20, 226, 300, 256], [20, 264, 264, 339], [20, 355, 292, 375], [20, 457, 54, 476], [20, 492, 284, 522], [20, 538, 137, 558], [20, 566, 245, 642], [20, 658, 219, 678], [20, 678, 94, 697]],
  768: [[684, 41, 728, 61], [157, 252, 372, 291], [40, 419, 74, 438], [157, 412, 437, 441], [157, 449, 440, 525], [509, 419, 592, 509], [40, 614, 74, 633], [157, 607, 421, 636], [157, 652, 274, 672], [157, 680, 468, 731], [509, 614, 601, 680]]
};
const lines = (w) => LINES[w].map(([left, top, right, bottom]) => ({ left, top, width: right - left, height: bottom - top }));

test('the open water is the largest place without words, wherever the page leaves it', () => {
  assert.deepEqual(openRegion(lines(390), 390, 844, 84), { left: 0, top: 660, width: 390, height: 184 });
  assert.deepEqual(openRegion(lines(430), 430, 932, 84), { left: 0, top: 641, width: 430, height: 291 });
  assert.deepEqual(openRegion(lines(768), 768, 1024, 150), { left: 0, top: 731, width: 768, height: 293 });
  // None to come up into: phones that end with the list, and one on its side
  assert.equal(openRegion(lines(320), 320, 740, 84), null);
  assert.equal(openRegion(lines(390), 390, 664, 84), null);
  assert.equal(openRegion(lines(390), 844, 390, 84), null);
  // Beside a short list, when that is where it is
  const list = [[20, 0, 370, 390], [20, 404, 104, 424], [20, 450, 80, 470], [20, 604, 370, 844]].map(([left, top, right, bottom]) => ({ left, top, width: right - left, height: bottom - top }));
  assert.deepEqual(openRegion(list, 390, 844, 84), { left: 118, top: 390, width: 272, height: 214 });
  // It is empty, and the spine is only followed inside it
  for (const [w, h, r] of [[390, 844, 84], [430, 932, 84], [768, 1024, 150]]) {
    const water = openRegion(lines(w), w, h, r), b = level(20, w + 200, water.top + water.height / 2), run = clearRun(b, [], w, h, 16, 0, water);
    for (const l of lines(w)) assert.ok(l.top + l.height <= water.top || l.top >= water.top + water.height);
    assert.ok(spineAt(b, run[1]).x <= w - 16);
    assert.equal(clearRun(level(20, w + 200, water.top - 40), [], w, h, 16, 0, water), null, 'over the words');
  }
});

test('without open water a lens keeps to the stretch clear of the words, and has none when they cover the animal', () => {
  // Safari's bars leave this much of the same page: a whale heading down from the right, its head behind the second entry
  const [w, h] = [390, 664], copy = lines(390).map((l) => ({ ...l, top: l.top - 11 }));
  const down = (x0, y0, x1, y1) => { const b = newBody(); for (let n = 0; n < SPINE; n++) b.set([x0 + ((x1 - x0) * n) / (SPINE - 1), y0 + ((y1 - y0) * n) / (SPINE - 1), 55 * Math.sin((Math.PI * n) / (SPINE - 1))], n * 3); return b; };
  const body = down(60, 630, 420, 380), found = clearStretch(body, copy, w, h, 84);
  assert.ok(found && found.way[0] > 20, `never the head: ${found?.way}`);
  let last = null;
  for (let n = found.way[0]; n <= found.way[1]; n += 0.1) {
    const p = besideWords(body, n, copy), r = roomAt(copy, p.x, p.y);
    assert.ok(r >= LEAST_ROOM - 2, `${r} at node ${n}`);
    for (const l of copy) assert.ok(Math.hypot(Math.max(l.left - p.x, 0, p.x - l.left - l.width), Math.max(l.top - p.y, 0, p.y - l.top - l.height)) >= r + 11.9);
    assert.ok(holdOn(body, p.x, p.y).off === 0, 'on the animal');
    if (last) assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 4, `a jump at ${n}`);
    last = p;
  }
  assert.equal(clearStretch(down(30, 560, 330, 500), copy, w, h, 84), null, 'all of it behind the entry');
  assert.equal(clearStretch(newBody(), copy, w, h, 84), null);
  // Where a finger can open it (22 px from any line) there is always room for a small one, clear of the line
  const line = [{ left: 0, top: 100, width: 300, height: 20 }];
  for (let d = 20; d < 200; d++) { const r = roomAt(line, 150, 120 + d); assert.ok(r >= 16 && r <= d - 4, `${r} at ${d}`); }
  assert.equal(roomAt(line, 150, 110), 0);
});

test('the whale comes nearer as the water allows, and never shrinks', () => {
  const length = (w, h, own) => lengthIn({ left: 0, top: 0, width: w, height: h }, own, 0.243);
  assert.ok(length(390, 184, 509) > 509 && length(390, 184, 509) * 0.243 <= 184 * 0.81);
  assert.ok(length(430, 291, 561) > length(390, 184, 509));
  assert.ok(length(430, 900, 561) <= 561 * 1.4 + 1e-9);
  assert.equal(length(390, 100, 509), 509);
});

test('the whale swims up and back without a jump, slower the further it turns', () => {
  assert.ok(liftTime(Math.PI) > liftTime(1) && liftTime(1) > liftTime(0));
  let at = 0, last = 0, most = 0;
  const go = (seconds, want) => { for (let t = 0; t < seconds; t += 1 / 30) { at = stepLift(at, 1 / 30, want, 0.5); most = Math.max(most, Math.abs(swim(at) - last)); last = swim(at); } };
  go(1.4, true); go(0.3, false); go(6, true);
  assert.equal(last, 1);
  go(3, false);
  assert.equal(last, 0);
  assert.ok(most < 0.06, `${most} of the way in one frame`);
  assert.equal(stepLift(1, 30, false, 0), 0, 'long unseen, it is back');
});

test('it never flips when its own heading passes opposite the one it is held in', () => {
  const degrees = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0)))) * 180) / Math.PI;
  const there = qAxisAngle([0, 1, 0], 0);
  // Its free swim turns from 150 to 210 degrees away during the blend; the quaternion's own sign also changes at whim
  const run = (up, blend) => {
    let at = up ? 0 : 1, last = null, most = 0;
    for (let i = 0; i < 240; i++) {
      const free = qAxisAngle([0.1, 0.99, 0.05], ((150 + Math.min(60, i * (up ? 0.5 : 1))) * Math.PI) / 180);
      const q = blend(i % 7 === 3 ? free.map((v) => -v) : free, at, (turn) => { at = stepLift(at, 1 / 30, up, turn); return swim(at); });
      if (last) most = Math.max(most, degrees(q, last));
      last = q;
    }
    assert.equal(at, up ? 1 : 0, 'it arrives');
    assert.ok(degrees(last, up ? there : qAxisAngle([0.1, 0.99, 0.05], (210 * Math.PI) / 180)) < 0.5, 'where it should');
    return most;
  };
  for (const up of [true, false]) {
    const turning = createTurn();
    const held = run(up, (free, at, step) => { const turn = turning.set(free, there, at); return turning.at(step(turn)); });
    const chosen = run(up, (free, at, step) => nearer(free, there, step(Math.PI)));
    assert.ok(held < 8, `${held.toFixed(1)} degrees in one frame`);
    assert.ok(chosen > 30, `the case is a real one: choosing every frame throws it ${chosen.toFixed(1)} degrees`);
  }
});

test('the lens opens and closes within its bounds, and the body never outlasts the wire', () => {
  const run = (l, seconds, dt = 1 / 60) => { const out = []; for (let t = 0; t < seconds; t += dt) { stepLens(l, dt, 10, 20, 0.06); out.push([l.r, l.wire]); } return out; };
  const l = newLens();
  sizeLens(l, 150);
  let last = 0;
  for (const [r, w] of run(l, GROW + 0.05)) { assert.ok(r >= last && r <= 150 && w >= 0 && w <= 1); last = r; }
  assert.equal(l.r, 150);
  run(l, 0.6);
  assert.equal(l.wire, 1);
  sizeLens(l, 0);
  const out = [];
  for (let t = 0; t < CLOSE + 0.2; t += 1 / 60) { stepLens(l, 1 / 60, 10, 20, 0.06); out.push([l.r, l.wire, l.there]); }
  for (let i = 1; i < out.length; i++) assert.ok(out[i][0] <= out[i - 1][0] && out[i][1] <= out[i - 1][1] && out[i][0] >= 0 && out[i][1] >= 0);
  for (const [r, wire, there] of out) assert.ok(r === 0 || wire === 1, `the wire is whole at ${r} px`);
  out.forEach(([r, , there], i) => { if ((i + 1) / 60 < CLOSE - FADE - 1e-6) assert.equal(there, 1); else if (r) assert.ok(there < 1 + 1e-9); });
  assert.ok(out.some(([r, , there]) => r > 0 && there > 0 && there < 1), 'it goes over a few frames');
  assert.deepEqual([l.r, l.wire], [0, 0]);
  // Interrupted half way, a long frame, the same goal twice: never out of bounds, never a jump
  sizeLens(l, 150); run(l, 0.2); const mid = l.r;
  sizeLens(l, 0); stepLens(l, 1e-4, 0, 0, 0.06); assert.ok(Math.abs(l.r - mid) < 1);
  sizeLens(l, 84); sizeLens(l, 84); stepLens(l, 9, 0, 0, 0.06); assert.equal(l.r, 84);
});

test('the eye is drawn whole or not at all, and never pops', () => {
  const l = { ...newLens(), x: 200, y: 300, r: 84 };
  const eye = (away) => Float32Array.of(200 + away - 14, 300, 200 + away + 14, 300, 200 + away, 294, 200 + away, 305);
  const inside = 84 * EYE_WITHIN - 14;
  for (let i = 0; i < 30; i++) stepEye(l, 1 / 60, 0, eye(inside + 1));
  assert.equal(l.eyes[0].there, 0, 'part of it is outside');
  let last = 0, frames = 0;
  for (let i = 0; i < 30; i++) { const e = stepEye(l, 1 / 30, 0, eye(inside - 1)); assert.ok(e >= last && e - last < 0.25); if (e > last) frames++; last = e; }
  assert.ok(last === 1 && frames >= 4, `${frames} frames`);
  // The other whale's eye at the rim, or none on this side, is its own affair
  assert.equal(stepEye(l, 1 / 30, 1, eye(80)), 0);
  assert.equal(stepEye(l, 1 / 30, 1, newEye()), 0);
  assert.equal(stepEye(l, 1 / 30, 0, eye(inside - 1)), 1);
  assert.ok(stepEye(l, 1 / 60, 0, eye(inside + 2)) < 1);
  // A head turning away takes its eye with it, over a few frames, before its own curve covers it; at the edge it does not flicker
  const turned = { ...newLens(), x: 200, y: 300, r: 84 }, seenThen = [];
  for (let i = 0; i < 20; i++) stepEye(turned, 1 / 30, 0, eye(0), 0.9);
  for (let i = 0; i < 12; i++) seenThen.push(stepEye(turned, 1 / 30, 0, eye(0), EYE_FACES + (i % 2 ? 0.02 : -0.01)));
  assert.ok(seenThen[0] > 0 && seenThen[0] < 1 && seenThen.slice(3).every((e) => e === 0), seenThen.join());
  for (let i = 0; i < 20; i++) stepEye(turned, 1 / 30, 0, eye(0), 0.9);
  assert.equal(turned.eyes[0].there, 1, 'and it is back when the head is');
  // Going by at the lens's own speeds and twice them, it has faded before the rim is there, over several frames
  for (const speed of [100, 250, 400, 800]) for (const fps of [30, 60]) {
    const by = { ...newLens(), x: 200, y: 300, r: 150 }, seen = [];
    for (let away = -10; away < 200; away += speed / fps) { const e = stepEye(by, 1 / fps, 0, Float32Array.of(150 + away, 340, 250 + away, 340, 200 + away, 320, 200 + away, 358)); seen.push([e, by.eyes[0].slack]); }
    const top = seen.findLastIndex(([e]) => e > 0.99), gone = seen.findIndex(([e], i) => i > top && e === 0);
    if (speed <= 400) assert.ok(top > 0, `it comes in at ${speed} px/s`);
    if (top < 0) continue;
    assert.ok(seen[gone][1] > -speed / fps && gone - top >= Math.floor(EYE_OUT * fps), `${speed} px/s at ${fps}: ${gone - top} frames, ${seen[gone][1].toFixed(0)} px to spare`);
    for (const [e, slack] of seen) assert.ok(e === 0 || slack >= 0, 'never cut');
  }
});

test('a flipper in front of the eye hides all of it, from just before it touches it', () => {
  const eye = Float32Array.of(180, 300, 220, 300, 200, 290, 200, 308);
  const blade = (x, y = 200) => [[x, y], [x + 30, y], [x + 24, y + 200], [x + 6, y + 200]];
  assert.ok(gapTo(eye, blade(185)) < 0, 'over its middle');
  assert.ok(gapTo(eye, blade(190).map(([x, y]) => [190 + (x - 190) * 0.1, y])) <= 0, 'thin, between a corner and the middle');
  assert.ok(Math.abs(gapTo(eye, [[230, 0], [260, 0], [260, 600], [230, 600]]) - 10) < 1e-9);
  assert.equal(gapTo(eye, []), Infinity, 'none in front');
  assert.equal(eyeSeen(0.9, Infinity), 0.9);
  assert.equal(eyeSeen(0.3, 40), 0.3, 'turned away it is no better for a clear view');
  assert.ok(eyeSeen(0.9, 0) < EYE_FACES && eyeSeen(0.9, -10) < EYE_FACES && eyeSeen(0.9, 20) > 0.7);
});

test('its own way goes nearer the eye and slower past it, and never back', () => {
  const b = level(), eye = Float32Array.of(390, 440, 480, 440, 435, 425, 435, 455), at = 13.7;
  assert.deepEqual(wayAt(b, 30, eye, at), spineAt(b, 30));
  assert.deepEqual(wayAt(b, at, newEye(), at), spineAt(b, at), 'no eye on this side');
  assert.ok(wayAt(b, at, eye, at).y > 415);
  let last = wayAt(b, 0, eye, at), least = Infinity, most = 0;
  for (let n = 0.1; n < 40; n += 0.1) { const p = wayAt(b, n, eye, at), d = p.x - last.x; assert.ok(d > 0, `node ${n}`); least = Math.min(least, d); most = Math.max(most, Math.hypot(d, p.y - last.y)); last = p; }
  assert.ok(least < 0.1 * (800 / 47) * 0.5 && most < 0.1 * (800 / 47) * 1.6, `${least} ${most}`);
});

test('a tap, a rest, a sideways drag and a swipe are told apart, once and for good', () => {
  const g = createTouchGate();
  // Tap
  assert.equal(g.down(200, 400, 0, true), 'wait');
  assert.equal(g.move(203, 404), 'wait');
  assert.equal(g.up(), 'tap');
  // Swipe: the page's, even when it bends sideways afterwards
  g.down(200, 400, 0, true);
  assert.equal(g.move(202, 390), 'page');
  assert.equal(g.move(300, 390), 'page');
  assert.equal(g.rest(HOLD_MS + 1), false);
  assert.equal(g.up(), 'page');
  // A diagonal belongs to the page
  g.down(200, 400, 0, true);
  assert.equal(g.move(210, 410), 'page');
  g.up();
  // Sideways: the lens's, even when it drifts down afterwards
  g.down(200, 400, 0, true);
  assert.equal(g.move(212, 403), 'lens');
  assert.equal(g.move(214, 600), 'lens');
  assert.equal(g.up(), 'lens');
  // A rest opens it; then the first clear move decides. Up or down: the page's, for good
  const rest = () => { g.down(200, 400, 0, true); assert.equal(g.move(202, 403), 'wait'); assert.equal(g.rest(HOLD_MS - 60), false); assert.equal(g.rest(HOLD_MS), true); assert.equal(g.rest(HOLD_MS), false); };
  rest();
  assert.equal(g.move(203, 404), 'rest', 'the tremor of a still finger decides nothing');
  assert.equal(g.move(202, 390), 'page');
  assert.equal(g.move(300, 390), 'page');
  assert.equal(g.up(), 'page');
  // Sideways, or not clearly up or down: the lens's, and then in every direction
  rest();
  assert.equal(g.move(212, 403), 'lens');
  assert.equal(g.move(212, 200), 'lens');
  assert.equal(g.up(), 'lens');
  rest();
  assert.equal(g.move(210, 410), 'lens');
  g.up();
  // Lifted without a move: it was the lens's, not a tap
  rest();
  assert.equal(g.up(), 'lens');
  // Off the animal nothing is asked of it; a second finger ends it
  assert.equal(g.down(200, 400, 0, false), 'page');
  assert.equal(g.move(260, 400), 'page');
  g.up();
  g.down(200, 400, 0, true);
  assert.equal(g.down(250, 400, 10, true), 'page');
  assert.equal(g.rest(HOLD_MS + 20), false);
  g.cancel();
  assert.equal(g.down(200, 400, 0, true), 'wait');
});
