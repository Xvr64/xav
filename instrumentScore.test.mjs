import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTTOM, LEAD, MAX_LIGHTS, OPENING, OPEN_ENOUGH, RUNGS, STEP, STEPS, TURN, createScheduler, flashAt, pitchOf,
  BEHIND_COPY, BEHIND_LABEL, DRUM, SWIM, TAP_ENOUGH, astray, glowIn, lastsFor, swimOn, plankters, rungAt, rungForStep, settle, sinceStep, spotFor, stepAt, strokeAt, tune, turnAt,
  voiceOf, waterFor, waveAt, waveSpeed
} from './instrumentScore.ts';
import { articulate, qAxisAngle, qMul, skinFrames } from './whale3dPose.ts';
import { openWater } from './whaleEye.ts';
import { holdWay, turnAlong } from './whaleWay.ts';

/** The nearer way between two turns, asked afresh each time: what throws a whale over as the two pass opposite. */
const nearer = (a, b, t) => {
  const d = a.reduce((sum, x, i) => sum + x * b[i], 0), angle = Math.acos(Math.min(1, Math.abs(d))), s = Math.sin(angle) || 1;
  const [from, to] = angle < 1e-4 ? [1 - t, t] : [Math.sin((1 - t) * angle) / s, Math.sin(t * angle) / s];
  return a.map((x, i) => x * from + (d < 0 ? -b[i] : b[i]) * to);
};

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
/** Interests as it stands on the page at each width: its lines of copy, measured in the browser (left, top, width, height). */
const COPY = {
  1440: [[75, 180, 218, 65], [75, 320, 117, 17], [294, 314, 607, 26], [294, 348, 193, 26], [294, 387, 609, 26], [294, 421, 139, 26], [75, 501, 141, 17], [294, 495, 475, 26], [75, 575, 133, 17], [294, 569, 255, 26], [294, 607, 652, 26], [294, 646, 353, 26], [953, 688, 54, 19]],
  768: [[40, 266, 128, 38], [40, 374, 67, 17], [40, 393, 42, 17], [157, 372, 357, 20], [157, 398, 261, 20], [157, 429, 374, 20], [157, 455, 203, 20], [40, 523, 75, 17], [40, 543, 58, 17], [157, 521, 366, 20], [40, 606, 75, 17], [40, 626, 50, 17], [157, 604, 197, 20], [157, 635, 365, 20], [157, 661, 134, 20], [157, 692, 273, 20], [509, 727, 54, 19]],
  390: [[20, 63, 128, 38], [20, 143, 117, 17], [20, 173, 259, 20], [20, 199, 205, 20], [20, 225, 149, 20], [20, 256, 324, 20], [20, 282, 253, 20], [20, 347, 141, 17], [20, 376, 225, 20], [20, 402, 137, 20], [20, 467, 133, 17], [20, 496, 197, 20], [20, 527, 313, 20], [20, 553, 186, 20], [20, 584, 273, 20], [20, 619, 54, 19]],
  320: [[20, 55, 128, 38], [20, 135, 117, 17], [20, 164, 259, 20], [20, 191, 205, 20], [20, 217, 149, 20], [20, 248, 245, 20], [20, 274, 221, 20], [20, 300, 107, 20], [20, 365, 141, 17], [20, 394, 225, 20], [20, 421, 137, 20], [20, 485, 133, 17], [20, 515, 197, 20], [20, 545, 225, 20], [20, 571, 275, 20], [20, 602, 273, 20], [20, 638, 54, 19]]
};
const SCREENS = [[1440, 900], [390, 844], [320, 740], [768, 1024]];
const lines = (w) => COPY[w].map(([left, top, width, height]) => ({ left, top, width, height }));
const page = (w) => (x, y) => openWater(lines(w), x, y, 44);
const away = (w, x, y) => Math.min(...lines(w).map((l) => Math.hypot(Math.max(l.left - x, 0, x - l.left - l.width), Math.max(l.top - y, 0, y - l.top - l.height))));

test('one turn is a bar of sixteenths at 84 to the minute', () => {
  near(TURN, 2.857, 1e-3);
  near(STEP * STEPS, TURN);
  near(turnAt(10 + TURN * 3.25, 10), 0.25);
  near(turnAt(10 - TURN * 0.25, 10), 0.75);
});

test('height is the voice and its note: deep drums, the page\'s ticks, whale calls above; five notes each', () => {
  assert.equal(RUNGS, 15);
  assert.deepEqual([0, 4, 5, 9, 10, 14].map(voiceOf), ['drum', 'drum', 'click', 'click', 'call', 'call']);
  for (const base of [0, 5, 10]) {
    const notes = [0, 1, 2, 3, 4].map((n) => Math.round(12 * Math.log2(pitchOf(base + n) / pitchOf(base))));
    assert.deepEqual(notes, [0, 3, 5, 7, 10]);
  }
  for (const wild of [-3, 99]) assert.ok(Number.isFinite(pitchOf(wild)) && voiceOf(wild));
});

test('distance from the flukes is the step, and the wave is on a step\'s arc exactly on its beat', () => {
  for (const [w, h] of SCREENS) {
    const water = waterFor(w, h);
    for (let step = 0; step < STEPS; step++) {
      const r = water.near + water.pace * step;
      near(waveAt(water, step / STEPS), r, 1e-9);
      assert.equal(stepAt(water, water.x - r, water.y), step);
    }
    assert.equal(stepAt(water, water.x, water.y), 0);
    // The whole water is crossed in little more than a turn, and past the last step it is the next turn's first
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) assert.ok(Math.hypot(x - water.x, y - water.y) <= waveAt(water, 1.13));
    assert.equal(stepAt(water, water.x - water.near - water.pace * STEPS, water.y), 0);
  }
});

test('every voice can be reached in the open water of every screen, higher always meaning a higher rung', () => {
  for (const [w, h] of SCREENS) {
    const water = waterFor(w, h), open = page(w, h), heights = tune(water, open);
    assert.equal(heights.length, RUNGS - 1);
    for (let i = 1; i < heights.length; i++) assert.ok(heights[i] <= heights[i - 1]);
    const seen = new Set();
    let last = -1;
    for (let y = h; y > 0; y -= 2) {
      const rung = rungAt(heights, y);
      assert.ok(rung >= last && rung < RUNGS);
      last = rung;
      if ([0.2, 0.5, 0.9].some((k) => open(w * k, y) >= OPEN_ENOUGH)) seen.add(voiceOf(rung));
    }
    assert.equal(seen.size, 3, `${w}: ${[...seen]}`);
  }
  // No open water at all: still a scale, never a crash
  assert.equal(tune(waterFor(390, 844), () => 0).length, RUNGS - 1);
});

test('a dropped light rests on the nearest beat, in open water, and never on copy', () => {
  for (const [w, h] of SCREENS) {
    const water = waterFor(w, h), open = page(w, h);
    let rested = 0, all = 0;
    for (let x = 4; x < w; x += 17) for (let y = 4; y < h; y += 13) {
      const at = settle(water, open, x, y);
      if (away(w, x, y) >= 10) assert.ok(at, `${w}: ten pixels from the copy is water (${x}, ${y})`);
      if (open(x, y) < TAP_ENOUGH) { assert.equal(at, null); continue; }
      all++;
      assert.ok(at.step >= 0 && at.step < STEPS && open(at.x, at.y) >= TAP_ENOUGH);
      assert.ok(Math.hypot(at.x - x, at.y - y) <= Math.max(water.near, water.pace * 1.2) + 1, 'it stays by the finger');
      const arcs = (Math.hypot(at.x - water.x, at.y - water.y) - water.near) / water.pace;
      if (Math.abs(arcs - Math.round(arcs)) < 1e-6) { assert.equal(at.step, (Math.round(arcs) + STEPS) % STEPS); rested++; }
    }
    assert.ok(rested / all > 0.75, `${w}: ${rested}/${all}`);
  }
  assert.equal(settle(waterFor(390, 844), () => 1, NaN, 10), null);
});

test('the opening pattern is the storyboard\'s, and finds its places on every screen', () => {
  const said = OPENING.map(([step, rung]) => `${step + 1} ${voiceOf(rung)}`).sort();
  assert.deepEqual(said, ['1 drum', '10 call', '11 drum', '13 click', '3 call', '5 click', '7 drum'].sort());
  assert.ok(OPENING.find(([s]) => s === 2)[1] > OPENING.find(([s]) => s === 9)[1], 'the first call is the high one');
  for (const [w, h] of SCREENS) {
    const water = waterFor(w, h), open = page(w, h), heights = tune(water, open), taken = [];
    for (const [step, rung] of OPENING) {
      const at = spotFor(water, heights, open, step, rung, taken);
      if (!at) continue;
      assert.equal(stepAt(water, at.x, at.y), step);
      assert.ok(open(at.x, at.y) >= OPEN_ENOUGH);
      for (const t of taken) assert.ok(Math.hypot(t.x - at.x, t.y - at.y) > 20, 'two lights on one spot');
      taken.push(at);
    }
    assert.ok(taken.length === OPENING.length, `${w}: ${taken.length}`);
  }
  for (let s = -1; s < STEPS + 1; s++) assert.ok(rungForStep(s) >= 0 && rungForStep(s) < RUNGS);
  assert.ok(OPENING.length < MAX_LIGHTS);
});

test('the wave is as strong on the last step as on the first, and stays faint behind the copy', () => {
  for (const [w, h] of SCREENS) {
    const water = waterFor(w, h, Math.max(...COPY[w].map((r) => r[1] + r[3]))), all = plankters(water, 12345, lines(w)), speed = waveSpeed(water);
    let most = 0;
    // Up to the last step, and on a phone gone before the next stroke
    for (let u = 0.03; u <= (w < 851 ? 0.955 : 1); u += 1 / 64) {
      let bright = 0, lit = 0;
      for (const n of [u, u + 1]) for (const p of all) {
        const light = p.light * lastsFor(water, n) * glowIn((waveAt(water, n) - p.d) / speed, p.fade);
        if (light > 0.03) lit++;
        if (light >= 0.55) bright++;
      }
      // (320 px leaves a margin of forty beside the copy: fourteen are all there is room for)
      assert.ok(bright >= (w === 320 ? 14 : 24), `${w}: ${bright} at ${(u * STEPS).toFixed(1)}`);
      most = Math.max(most, lit);
    }
    // Room for every light flaring besides (GUEST_LIGHTS, plankton.ts)
    assert.ok(most < 700, `${w}: ${most}`);
    if (w < 851) assert.equal(lastsFor(water, 1), 0);
    const labels = lines(w).filter((l) => l.height < 19.5), from = (ls, p) => Math.min(...ls.map((l) => Math.hypot(Math.max(l.left - p.x, 0, p.x - l.left - l.width), Math.max(l.top - p.y, 0, p.y - l.top - l.height))));
    for (const p of all) {
      if (away(w, p.x, p.y) < 4) assert.ok(p.light <= BEHIND_COPY);
      if (from(labels, p) < 8) assert.ok(p.light <= BEHIND_LABEL);
      if (away(w, p.x, p.y) > 10 && from(labels, p) > 14) assert.ok(p.light >= 0.6);
    }
  }
});

test('a light flares as the wave reaches it, once a turn, without a jump, and is dark in between', () => {
  assert.ok(flashAt(0.04) > 0.99);
  assert.equal(flashAt(-LEAD), 0);
  assert.equal(flashAt(0.7), 0);
  let peak = 0, at = 0, before = flashAt(sinceStep(5, 5, 3));
  for (let t = 0; t < TURN; t += 1 / 120) {
    const v = flashAt(sinceStep(5 + t, 5, 3));
    assert.ok(Math.abs(v - before) < 0.14);
    if (v > peak) { peak = v; at = t; }
    before = v;
  }
  near(at, 3 * STEP, 0.06);
});

/** Frames every `frame` seconds from `from` to `to`; returns [at, step] of all that was handed over. */
const run = (s, origin, from, to, frame = 1 / 60) => {
  const out = [];
  for (let t = from; t < to; t += frame) s.due(t, origin, (step, at) => { assert.ok(at >= t - 1e-6 && at <= t + 0.151, 'never late, never far ahead'); out.push([at, step]); });
  return out;
};
test('each step is handed over once, in order, ahead of its time', () => {
  const notes = run(createScheduler(), 1, 1, 1 + TURN * 3);
  assert.ok(notes.length >= STEPS * 3 && notes.length <= STEPS * 3 + 1);
  notes.forEach(([at, step], i) => { near(at, 1 + i * STEP, 1e-9); assert.equal(step, i % STEPS); });
});
test('after a hidden tab, a stall or silence the missed notes are gone: no burst', () => {
  const s = createScheduler();
  run(s, 1, 1, 3);
  // Three quarters of a minute away; the first frame back hands over at most what one frame may
  const back = run(s, 1, 47.3, 47.3 + 1 / 60);
  assert.ok(back.length <= 1, `${back.length} at once`);
  assert.ok(run(s, 1, 47.4, 48.4).length <= 7);
  // A main thread that only draws four frames a second leaves notes out; it never plays two at once
  const slow = createScheduler();
  for (let t = 1; t < 12; t += 0.25) { let n = 0; slow.due(t, 1, () => n++); assert.ok(n <= 1); }
});
test('the turn does not know whether the sound is on: silence and sound again keep the rhythm', () => {
  const s = createScheduler(), origin = 1;
  const first = run(s, origin, 1, 4);
  s.reset();
  const again = run(s, origin, 6.13, 9);
  for (const [at, step] of [...first, ...again]) {
    near(((at - origin) / STEP) % 1 > 0.5 ? 1 - (((at - origin) / STEP) % 1) : ((at - origin) / STEP) % 1, 0, 1e-6);
    assert.equal(step, Math.round((at - origin) / STEP) % STEPS);
  }
  assert.ok(again[0][0] >= 6.13);
});
test('a clock that is set back does not leave the sound waiting', () => {
  const s = createScheduler();
  run(s, 1, 60, 61);
  assert.ok(run(s, 1, 5, 6).length >= 5);
  assert.ok(run(s, 5.5, 6, 7).length >= 5, 'a new downstroke');
});

test('the flukes are at the bottom of their stroke as the turn begins, and come down faster than they rise', () => {
  const tail = (beat) => skinFrames(articulate({ distance: beat, stride: 1, effort: 0.9, powerStroke: 0.18 })).p[47 * 4 + 1];
  let low = Infinity, at = 0;
  for (let u = 0; u < 1; u += 0.002) { const y = tail(strokeAt(u)); if (y < low) { low = y; at = u; } }
  assert.ok(Math.min(at, 1 - at) < 0.02, `lowest at ${at}`);
  near(strokeAt(0), BOTTOM);
  near(strokeAt(1), strokeAt(0) + 1);
  let high = -Infinity, top = 0;
  for (let u = 0, b = strokeAt(0); u < 1; u += 0.002) {
    assert.ok(strokeAt(u + 0.002) > strokeAt(u), 'a tail never beats backwards');
    const y = tail(strokeAt(u));
    if (y > high) { high = y; top = u; }
    b = strokeAt(u);
  }
  assert.ok(top > 0.52, `down in ${1 - top} of a turn`);
});
/** The free swimmer: a slow beat of its own, faster on the way down like any whale's. */
const freeAt = (t) => { const p = SWIM * t + 1; return p + 0.18 * Math.sin(p); };
const drumAt = (t) => { const p = 2 * Math.PI * strokeAt(t / TURN); return p + 0.18 * Math.sin(p); };
const lap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** Frames of a visit: here until `leave`, gone after. Asserts every frame; returns how long the tail took to fall in again. */
const visit = (leave, { frame = 1 / 30, late = 0 } = {}) => {
  let tail = { stroke: freeAt(0) + late, drum: drumAt(0), free: freeAt(0) };
  for (let t = frame; t < leave + 12; t += frame) {
    const here = t < leave, next = swimOn(tail, drumAt(t), freeAt(t), here, frame), by = next.stroke - tail.stroke;
    assert.ok(by > 0, `stay ${leave}, ${t.toFixed(2)} s: backwards by ${by}`);
    assert.ok(by <= 2 * (here ? DRUM : SWIM) * frame + 1e-9, `stay ${leave}, ${t.toFixed(2)} s: ${(by / frame).toFixed(1)} a second`);
    tail = next;
    // From the first wave on, it is the tail that sends it
    if (here && t > 5) assert.ok(Math.abs(lap(tail.stroke - drumAt(t))) < 0.05, `${t}: ${lap(tail.stroke - drumAt(t))}`);
    if (!here && astray(tail) < 0.02) return t - leave;
  }
  return Infinity;
};
test('however long the visitor stayed, the tail swims on into its own beat: never backwards, never in a flurry', () => {
  for (const stay of [2, 10, 25, 120]) for (let late = 0; late < 6.3; late += 0.7) for (let more = 0; more < TURN; more += 0.4) for (const frame of [1 / 30, 1 / 15]) {
    const took = visit(stay + more, { late, frame });
    assert.ok(took < 7, `${stay + more}: ${took}`);
  }
  // Leaving before it is even there
  for (let stay = 0.1; stay < 3; stay += 0.1) assert.ok(visit(stay) < 7);
});
test('a clock set anew or a tab long hidden does not throw the tail', () => {
  const a = { stroke: 3, drum: 100, free: 3 };
  const b = swimOn(a, 7.5, 3.03, true, 1 / 30);
  assert.ok(b.stroke > 3 && b.stroke - 3 <= (2 * DRUM) / 30);
  const c = swimOn(a, drumAt(600), 3.1, true, 600);
  assert.ok(Math.abs(lap(c.stroke - drumAt(600))) < 1e-6);
});
test('a whale turning past the opposite pose keeps to the way round it set out on', () => {
  const turned = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))) * (180 / Math.PI);
  const to = [0, 0, 0, 1], frame = 3;
  const free = (i) => { const q = qMul(qAxisAngle([0, 1, 0], ((150 + frame * i) * Math.PI) / 180), qAxisAngle([1, 0, 0], 0.15)); return i % 7 < 3 ? q : q.map((v) => -v); };
  let way = null, last = null, most = 0, jump = 0, lastOld = null, opposite = false;
  for (let i = 0; i <= 30; i++) {
    const k = (i + 1) / 32, from = free(i);
    way = holdWay(way, from, to);
    const now = turnAlong(way, k), old = nearer(from, to, k);
    if (last) { most = Math.max(most, turned(last, now)); jump = Math.max(jump, turned(lastOld, old)); }
    opposite ||= way.from[3] * way.to[3] < 0;
    last = now; lastOld = old;
  }
  assert.ok(opposite, 'the poses crossed');
  assert.ok(jump > 60, `asked every frame it would flip by ${jump}`);
  // Its own turn, and one frame's share of the way
  assert.ok(most < frame + 270 / 32, `${most}`);
  assert.ok(turned(turnAlong(way, 1), to) < 1e-3 && turned(turnAlong(way, 0), free(30)) < 1e-3);
});
