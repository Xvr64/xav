import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWhaleGeometry, SPINE_NODES } from './whale3dAnatomy.ts';
import { LOFTS, lensComposite, meshLines, spineQuads } from './whaleLensShader.ts';
import { BODY_POINTS, CLOSE, GROW, HOLD_MS, SPINE, clearRun, createTouchGate, drift, holdOn, newBody, newLens, sizeLens, spineAt, stepLens } from './whaleLensGate.ts';

test('every line of the wire is an edge of the whale\'s own mesh', () => {
  const g = buildWhaleGeometry();
  const key = (a, b) => (a < b ? a * g.vertexCount + b : b * g.vertexCount + a);
  const edges = new Set();
  for (let i = 0; i < g.index.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) edges.add(key(g.index[i + a], g.index[i + b]));
  const { index: lines, far } = meshLines();
  assert.ok(lines.length % 2 === 0 && far % 2 === 0 && far > 2000 && far < lines.length * 0.6, `${far} of ${lines.length}`);
  assert.ok(lines.length < g.index.length / 2, 'a selection, not the whole mesh');
  const seen = new Set();
  for (let i = 0; i < lines.length; i += 2) {
    assert.ok(edges.has(key(lines[i], lines[i + 1])), `line ${i / 2} (${lines[i]}, ${lines[i + 1]}) is nobody's edge`);
    seen.add(key(lines[i], lines[i + 1]));
  }
  assert.equal(seen.size, lines.length / 2, 'none is drawn twice');
  // Every part of the animal has its share: body, fin, both flippers, flukes
  const parts = new Set(Array.from(lines, (v) => g.info[v * 4]));
  assert.deepEqual([...parts].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual([...new Set(Array.from(lines.slice(0, far), (v) => g.info[v * 4]))].sort(), [0, 1, 2, 3, 4]);
  assert.equal(LOFTS.length, g.parts.length);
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
