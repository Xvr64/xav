import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWhaleGeometry, SPINE_NODES } from './whale3dAnatomy.ts';
import { LOFTS, WIRE_FROM, lensComposite, meshLines, spineQuads } from './whaleLensShader.ts';
import { BODY_POINTS, CLOSE, GROW, HOLD_MS, SPINE, clearRun, createTouchGate, drift, holdOn, newBody, liftTime, newLens, sizeLens, spineAt, stepLens, stepLift, swim, waterBeside } from './whaleLensGate.ts';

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

test('on a phone the open water is right of the first tool list, down to the next title', () => {
  const list = { left: 20, top: 400, width: 350, height: 92 };
  const words = [{ left: 20, top: 404, width: 84, height: 14 }, { left: 20, top: 470, width: 40, height: 14 }, { left: 20, top: 600, width: 270, height: 30 }];
  const water = waterBeside(list, words, 604, 390, 844);
  assert.deepEqual(water, { left: 118, top: 380, width: 272, height: 224 });
  // The spine is only followed inside it
  const b = level(60, 560, 500), run = clearRun(b, [], 390, 844, 16, 0, water);
  assert.ok(spineAt(b, run[0]).x >= 118 && spineAt(b, run[1]).x <= 374);
  assert.equal(clearRun(level(60, 560, 700), [], 390, 844, 16, 0, water), null, 'under the title');
  // None to come up into: a phone on its side, a list as wide as the screen, titles too close
  assert.equal(waterBeside(list, words, 604, 844, 390), null);
  assert.equal(waterBeside(list, [{ left: 20, top: 420, width: 300, height: 14 }], 604, 390, 844), null);
  assert.equal(waterBeside(list, words, 500, 390, 844), null);
});

test('the whale swims up and back without a jump, slower the further it turns', () => {
  assert.ok(liftTime(Math.PI) > liftTime(1) && liftTime(1) > liftTime(0));
  let at = 0, last = 0, most = 0;
  const go = (seconds, want) => { for (let t = 0; t < seconds; t += 1 / 30) { at = stepLift(at, 1 / 30, want, 0.5); most = Math.max(most, Math.abs(swim(at) - last)); last = swim(at); } };
  go(1.4, true); go(0.3, false); go(6, true);
  assert.equal(last, 1);
  go(2, false);
  assert.equal(last, 0);
  assert.ok(most < 0.06, `${most} of the way in one frame`);
  assert.equal(stepLift(1, 30, false, 0), 0, 'long unseen, it is back');
});

test('the lens opens and closes within its bounds, the wire first out', () => {
  const run = (l, seconds, dt = 1 / 60) => { const out = []; for (let t = 0; t < seconds; t += dt) { stepLens(l, dt, 10, 20, 0.06); out.push([l.r, l.wire]); } return out; };
  const l = newLens();
  sizeLens(l, 150);
  let last = 0;
  for (const [r, w] of run(l, GROW + 0.05)) { assert.ok(r >= last && r <= 150 && w >= 0 && w <= 1); last = r; }
  assert.equal(l.r, 150);
  run(l, 0.6);
  assert.equal(l.wire, 1);
  sizeLens(l, 0);
  const out = run(l, CLOSE + 0.2);
  for (let i = 1; i < out.length; i++) assert.ok(out[i][0] <= out[i - 1][0] && out[i][1] <= out[i - 1][1] && out[i][0] >= 0 && out[i][1] >= 0);
  assert.ok(out[Math.round(0.21 * 60)][1] === 0 && out[Math.round(0.21 * 60)][0] > 120, 'the wire has gone while the lens is still wide');
  assert.deepEqual([l.r, l.wire], [0, 0]);
  // Interrupted half way, a long frame, the same goal twice: never out of bounds, never a jump
  sizeLens(l, 150); run(l, 0.2); const mid = l.r;
  sizeLens(l, 0); stepLens(l, 1e-4, 0, 0, 0.06); assert.ok(Math.abs(l.r - mid) < 1);
  sizeLens(l, 84); sizeLens(l, 84); stepLens(l, 9, 0, 0, 0.06); assert.equal(l.r, 84);
});

test('a tap, a hold, a sideways drag and a swipe are told apart, once and for good', () => {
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
  // Hold
  g.down(200, 400, 0, true);
  assert.equal(g.rest(HOLD_MS - 60), false);
  assert.equal(g.rest(HOLD_MS), true);
  assert.equal(g.move(200, 460), 'lens');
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
