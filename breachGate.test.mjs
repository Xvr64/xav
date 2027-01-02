import test from 'node:test';
import assert from 'node:assert/strict';
import { createFilmGuard, createSurfaceGate, GATE, GUARD } from './breachGate.ts';

/** Wheel events `[time, dy]` into a gate at the end of the page; the times it launched at. */
const wheel = (gate, events, atEnd = true) => events.filter(([t, dy]) => gate.wheel(dy, 0, t, atEnd)).map(([t]) => t);
const every = (from, to, step, dy) => { const out = []; for (let t = from; t <= to; t += step) out.push([t, typeof dy === 'function' ? dy(t - from) : dy]); return out; };

test('notches every 250 ms after landing launch nothing; one after a silence launches once', () => {
  const gate = createSurfaceGate(1000);
  assert.deepEqual(wheel(gate, every(1100, 4100, 250, 100)), []);
  assert.deepEqual(wheel(gate, [[4100 + 800, 100]]), [4900]);
});

test('a stream already under way at the landing never launches, however long it goes on', () => {
  const gate = createSurfaceGate(0);
  // It was turning before the page came to rest, and goes on every 16 ms, fading like a trackpad's
  wheel(gate, every(0, 200, 16, 60));
  gate.rest(210);
  assert.deepEqual(wheel(gate, every(216, 4000, 16, (t) => 60 * Math.exp(-t / 500))), []);
  assert.deepEqual(wheel(gate, every(4700, 5200, 16, 12)).length, 1, 'a fresh stroke does, once it has gone its distance');
});

test('a push is down, at the end, one movement, and begun at rest', () => {
  const fresh = () => createSurfaceGate(0);
  assert.deepEqual(wheel(fresh(), [[300, 100]]), [], 'too soon after landing');
  assert.deepEqual(wheel(fresh(), [[2000, 100]], false), [], 'not at the end');
  assert.deepEqual(wheel(fresh(), [[2000, 60], [2016, -5], [2032, 200]]), [], 'turned back');
  assert.deepEqual(wheel(fresh(), every(2000, 6000, 100, 8)), [], 'drifting');
  const sideways = fresh();
  assert.equal(sideways.wheel(100, 140, 2000, true), false);
  const gate = fresh();
  assert.deepEqual(wheel(gate, every(2000, 2200, 16, 20)), [2112], '160 px of a trackpad');
  gate.rest(3000);
  assert.equal(gate.lean(3000), 0);
});

test('the push is felt before it counts', () => {
  const gate = createSurfaceGate(0);
  gate.wheel(40, 0, 2000, true);
  assert.equal(gate.lean(2010), 40 / GATE.push);
  assert.equal(gate.lean(2010 + GATE.silence), 0, 'and forgotten when it stops');
});

test('a held key and a key pressed on landing are not a push', () => {
  const gate = createSurfaceGate(1000);
  assert.equal(gate.key(false, 1500, true), false);
  for (let t = 1000; t < 4000; t += 33) assert.equal(gate.key(true, t, true), false);
  assert.equal(gate.key(false, 4000, false), false);
  assert.equal(gate.key(false, 4000, true), true);
});

test('a finger still down on landing does not launch; a new vertical stroke does', () => {
  const gate = createSurfaceGate(0);
  gate.touchStart(200, 700, 1, 100, true);
  gate.rest(400);
  assert.equal(gate.touchMove(200, 300, 1), false);
  gate.touchStart(200, 700, 1, 2000, true);
  assert.equal(gate.touchMove(200, 620, 1), false);
  assert.ok(gate.lean(2000) > 0.8);
  assert.equal(gate.touchMove(200, 609, 1), true);
  assert.equal(gate.touchMove(200, 400, 1), false, 'once');
  gate.touchStart(200, 700, 1, 3000, true);
  assert.equal(gate.touchMove(90, 660, 1), false);
  assert.equal(gate.touchMove(90, 500, 1), false, 'sideways first: another gesture');
  gate.touchStart(200, 700, 2, 3000, true);
  assert.equal(gate.touchMove(200, 400, 2), false, 'two fingers zoom');
});

test("the launching gesture's own tail never ends the film, a new gesture does", () => {
  const guard = createFilmGuard(0);
  for (let t = 16; t < 7000; t += 16) assert.equal(guard.wheel(20, t), false);
  assert.equal(guard.quiet(7000), false);
  assert.equal(guard.quiet(7000 + GUARD.quiet), true);
  const other = createFilmGuard(0);
  other.wheel(20, 16);
  assert.equal(other.wheel(100, 600), false, 'a second notch of the same push');
  assert.equal(other.wheel(20, 2000), false, 'a touch of the wheel is not yet meant');
  assert.equal(other.wheel(20, 2016), true);
  const back = createFilmGuard(0);
  assert.equal(back.wheel(-60, 400), true, 'pushing the other way is always meant');
});

test('a page that misses frames does not take its own silence for a new gesture', () => {
  const guard = createFilmGuard(0);
  for (let t = 400; t < 6000; t += 400) assert.equal(guard.wheel(80, t, 380), false);
  assert.equal(guard.wheel(80, 9000, 380), true);
});

test('a push that launched never ends the film, however slowly the wheel is turned; a new one after a pause does', () => {
  for (const step of [150, 300, 400, 590]) {
    const gate = createSurfaceGate(0), notches = every(2000, 2000 + step * 12, step, 100);
    assert.deepEqual(wheel(gate, [notches[0]]), [2000]);
    const guard = createFilmGuard(2000);
    for (const [t, dy] of notches.slice(1)) assert.equal(guard.wheel(dy, t), false, `${step} ms apart, at ${t}`);
    const last = notches.at(-1)[0];
    assert.equal(guard.wheel(100, last + GATE.silence), true, 'what is a new push to one is a new push to the other');
  }
  // One notch, and one more once the film is well under way
  const guard = createFilmGuard(0);
  assert.equal(guard.wheel(100, 1700), true);
});

test('keys and fingers end the film once it is under way, repeats never', () => {
  const guard = createFilmGuard(0);
  assert.equal(guard.key(false, 300), false);
  assert.equal(guard.key(true, 3000), false);
  assert.equal(guard.key(false, 3000), true);
  assert.equal(guard.touchStart(500), false);
  assert.equal(guard.touchStart(3000), true);
});
