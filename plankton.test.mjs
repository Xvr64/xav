import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL_H, CELL_W, SHARE, cellHash, createPlankton, glowAt, planktonStrength, stirOf } from './planktonLife.ts';

const open = () => 1;
const lit = (life, now, clear = open) => {
  const out = [];
  life.each(now, clear, (x, y, light) => { if (light > 0.02) out.push({ x, y, light }); });
  return out;
};
/** A lot that is the same on every run. */
const lot = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('the plankton answers only in the dark, and not at all in light water', () => {
  for (const a of [0, 0.3, 0.56]) assert.equal(planktonStrength(a), 0);
  assert.equal(planktonStrength(0.9), 1);
  assert.equal(planktonStrength(1), 1);
});
test('the lattice is the same on every visit and holds about its share of cells', () => {
  let held = 0;
  for (let c = 0; c < 200; c++) for (let r = 0; r < 200; r++) {
    assert.equal(cellHash(c, r), cellHash(c, r));
    if (cellHash(c, r) < SHARE) held++;
  }
  assert.ok(Math.abs(held / 40000 - SHARE) < 0.02, `${held / 40000}`);
});
test('a flash rises at once, falls without a jump and goes out', () => {
  assert.equal(glowAt(0, 1), 0);
  assert.ok(glowAt(0.09, 0.5) > 0.95);
  for (let t = 0; t < 6; t += 1 / 60) assert.ok(Math.abs(glowAt(t + 1 / 60, 0.4) - glowAt(t, 0.4)) < 0.32);
  assert.ok(glowAt(8, 1.6) < 0.02);
});
test('still water stays dark; a stroke lights only what it touches', () => {
  assert.equal(stirOf(0), 0);
  assert.equal(stirOf(10), 0);
  assert.equal(stirOf(NaN), 0);
  const life = createPlankton(900, lot());
  life.stir(400, 300, 46, 5, 0, 1, 1 / 60);
  assert.equal(life.count, 0);
  for (let i = 0; i < 16; i++) life.stir(400, 300, 46, 600, 0, 1, 1 / 60);
  const seen = lit(life, 1.1);
  assert.ok(seen.length > 15);
  for (const p of seen) assert.ok(Math.hypot(p.x - 400, p.y - 300) < 46 + 16);
});
test('the middle of a body stays dark: only its outline is lit', () => {
  const life = createPlankton(900, lot());
  for (let i = 0; i < 8; i++) life.stir(400, 300, 100, 600, 0, 1, 1 / 60, 1, 0.62);
  life.each(1.001, open, (x, y) => assert.ok(Math.hypot(x - 400, y - 300) > 62 - 8));
  assert.ok(life.count > 20);
});
test('lights go out by themselves, never outgrow the pool, and none is lost or doubled', () => {
  const life = createPlankton(60, lot());
  for (let i = 0; i < 40; i++) {
    life.stir(100 + i * 30, 200, 46, 900, 0, i / 60, 1 / 60);
    assert.ok(life.count <= 60);
    const places = lit(life, i / 60 + 0.05).map((p) => `${p.x},${p.y}`);
    assert.equal(new Set(places).size, places.length);
  }
  lit(life, 30);
  assert.equal(life.count, 0);
});
test('the whales leave room in the pool for the visitor\'s own trail', () => {
  const life = createPlankton(200, lot());
  for (let i = 0; i < 60; i++) life.stir(500 + i * 3, 400, 160, 2000, 0, 1 + i / 60, 1 / 60, 0.8, 0, 1, 0.72);
  assert.ok(life.count > 90 && life.count < 200, `${life.count}`);
  const before = life.count;
  for (let i = 0; i < 10; i++) life.stir(1400, 400, 46, 900, 0, 2 + i / 60, 1 / 60, 1.9, 0, 1.5);
  assert.ok(life.count > before);
  // And the other way round: a pool full of the visitor's trail still lets the whales light theirs
  const own = createPlankton(200, lot());
  for (let i = 0; i < 80; i++) own.stir(100 + i * 12, 400, 46, 900, 0, 1 + i / 60, 1 / 60, 1.9, 0, 1.5);
  assert.equal(own.count, 200);
  own.stir(5000, 400, 160, 2000, 0, 2.4, 1 / 60, 0.8, 0, 1, 0.72);
  assert.ok(lit(own, 2.5).some((p) => p.x > 4000));
});
test('over a line of copy the light is out', () => {
  const life = createPlankton(900, lot());
  life.stir(400, 300, 46, 600, 0, 1, 1 / 60);
  assert.equal(lit(life, 1.1, () => 0).length, 0);
});
test('a light stays with its water: carried a little by the push, never far', () => {
  const life = createPlankton(900, lot());
  life.stir(4.5 * CELL_W, 4.5 * CELL_H, 30, 5000, 0, 1, 1 / 60);
  life.each(2.5, open, (x, y) => {
    const dx = x - (Math.floor(x / CELL_W) + 0.5) * CELL_W;
    assert.ok(Number.isFinite(dx) && x < 4.5 * CELL_W + 30 + 15.1 && Math.abs(y / CELL_H - 0.5 - Math.round(y / CELL_H - 0.5)) < 1e-4);
  });
});
