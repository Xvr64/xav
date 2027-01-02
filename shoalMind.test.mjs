import test from 'node:test';
import assert from 'node:assert/strict';
import { createShoal } from './shoalMind.ts';

const HOME = { x: 690, y: 745, rx: 290, ry: 66 };
const run = (shoal, from, seconds, call, bulks = [], copy = [], each) => {
  for (let t = from; t < from + seconds; t += 1 / 60) { shoal.step(t, 1 / 60, HOME, call, bulks, copy, 1150); each?.(t); }
  return from + seconds;
};
const share = (shoal, test) => { let n = 0; for (let i = 0; i < shoal.count; i++) if (test(shoal.x[i], shoal.y[i])) n++; return n / shoal.count; };

test('at home it stays in its own water, moving', () => {
  const s = createShoal(190, HOME), x = s.x.slice();
  run(s, 0, 8, null);
  assert.equal(share(s, (x, y) => Math.abs(x - HOME.x) < HOME.rx * 1.25 && Math.abs(y - HOME.y) < HOME.ry * 1.5), 1);
  assert.ok(share(s, (_, __) => true) === 1 && [...s.x].filter((v, i) => Math.abs(v - x[i]) > 20).length > 120);
});

test('called, the whole school is beside the tool within a second and a half, and stays on its row', () => {
  const s = createShoal(190, HOME), call = { from: 420, to: 560, y: 330, rule: 354, deep: 26 };
  let t = run(s, 0, 2, null);
  t = run(s, t, 1.5, call);
  assert.ok(share(s, (x, y) => x > call.from - 14 && x < call.to + 14 && Math.abs(y - call.y) < 20) > 0.95);
  // Another row, four below: no fish settles on the one under it on the way
  const next = { ...call, y: 480, rule: 504 };
  t = run(s, t, 1.1, next);
  run(s, t, 2, next, [], [], () => assert.ok(share(s, (_, y) => Math.abs(y - next.y) < 20) > 0.95));
});

test('called, it stands by its tool even with a whale right behind that row', () => {
  const s = createShoal(190, HOME), call = { from: 420, to: 560, y: 330, rule: 354, deep: 26 };
  run(s, 0, 3.5, call, [{ x: 480, y: 300, r: 130 }, { x: 540, y: 350, r: 130 }]);
  for (let i = 0; i < 190; i++) assert.ok(Math.abs(s.y[i] - call.y) < 20, `${i} ${s.y[i]}`);
});

test('a whale coming through parts it, and it closes again', () => {
  const s = createShoal(190, HOME), whale = [{ x: 690, y: 745, r: 120 }];
  let t = run(s, 0, 2, null);
  const near = () => share(s, (x, y) => Math.hypot(x - 690, y - 745) < 60);
  const before = near();
  t = run(s, t, 1.5, null, whale);
  assert.ok(before > 0.1 && near() < 0.02, `${before} ${near()}`);
  run(s, t, 3, null);
  assert.ok(near() > before * 0.5);
});

test('however the frames come, nothing is thrown off the screen', () => {
  const s = createShoal(60, HOME);
  for (let i = 0; i < 2000; i++) s.step(i * 0.02, i % 7 ? 1 / 60 : 1 / 30, HOME, i % 90 < 45 ? { from: 100, to: 103, y: 50 + (i % 400), rule: 74 + (i % 400), deep: 26 } : null, i % 50 < 9 ? [{ x: s.x[3], y: s.y[3], r: 90 }] : [], [], 1150);
  assert.equal(share(s, (x, y) => x > -300 && x < 1700 && y > -300 && y < 1200), 1);
});
