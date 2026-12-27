/**
 * THE SCORE of the water at Interests: where a light stands is when it sounds and what it says. A
 * wave leaves the whale's flukes on every downstroke; how far a light is from them is its step in
 * the turn, how high it stands is its voice and its note. Everything here is pure (time is passed
 * in): oceanInstrument.ts plays it, plankton.ts draws it, decodeAudio.ts gives it its voices.
 */

import { CELL_H, CELL_W, cellHash } from './planktonLife.ts';
import type { Quat } from './whale3dPose.ts';

export const BPM = 84;
export const STEPS = 16;
/** One turn is a bar of sixteenths: the whale's one stroke, 2.86 s. */
export const TURN = (60 / BPM) * 4;
export const STEP = TURN / STEPS;
/** Lights in the water at once; the oldest gives way to a new one. */
export const MAX_LIGHTS = 24;

export type Voice = 'drum' | 'click' | 'call';
const VOICES: readonly Voice[] = ['drum', 'click', 'call'];
/** A minor pentatonic: any five of these sound well together, so nothing a visitor places is wrong. */
const NOTES = [0, 3, 5, 7, 10];
/** The lowest note of each voice, Hz (three As). */
const ROOT: Record<Voice, number> = { drum: 55, click: 880, call: 220 };
/** Heights the water is divided into, the deepest first: five notes for each voice. */
export const RUNGS = VOICES.length * NOTES.length;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mod = (n: number, m: number) => ((n % m) + m) % m;

export const voiceOf = (rung: number): Voice => VOICES[clamp(Math.floor(rung / NOTES.length), 0, VOICES.length - 1)];
export const pitchOf = (rung: number): number =>
  ROOT[voiceOf(rung)] * 2 ** (NOTES[mod(clamp(rung, 0, RUNGS - 1), NOTES.length)] / 12);

// --- Time ----------------------------------------------------------------------------------------

/** How far the turn has come (0 … 1) at `now`, for a downstroke at `origin` (seconds, one clock). */
export const turnAt = (now: number, origin: number): number => mod((now - origin) / TURN, 1);
/** Seconds since `step` last sounded, or, a moment before it sounds, the seconds still to go (negative). */
export const LEAD = 0.08;
export function sinceStep(now: number, origin: number, step: number): number {
  return mod(now - origin - step * STEP + LEAD, TURN) - LEAD;
}
/** A light answering the wave: up in 120 ms, brightest just past the beat, out in the 620 ms after it. */
export function flashAt(since: number): number {
  if (since <= -LEAD || since >= 0.66) return 0;
  return smooth(-LEAD, 0.04, since) * (1 - clamp((since - 0.04) / 0.62, 0, 1)) ** 2;
}

/**
 * Which steps to hand to the sound now, each once and a little ahead of its time, so a slow frame
 * never bends the rhythm. What it could not hand over in time (a hidden tab, a stall, the sound
 * having been off) is left out: it never catches up, so there is never a burst.
 */
export function createScheduler(ahead = 0.15) {
  let next: number | null = null, from = 0;
  return {
    due(now: number, origin: number, each: (step: number, at: number) => void, reach = ahead) {
      if (next === null || from !== origin) { next = null; from = origin; }
      const first = Math.ceil((now - origin) / STEP - 1e-6);
      if (next === null || next < first) next = first;
      // A clock set back must not leave it waiting for a beat far ahead
      const last = Math.floor((now + reach - origin) / STEP);
      if (next > last + 1) next = last + 1;
      for (; next <= last; next++) each(mod(next, STEPS), origin + next * STEP);
    },
    reset() { next = null; }
  };
}

/** The stroke's own phase (in beats of the tail) over a turn: the flukes come down faster than they
 * rise, and are at the bottom of the stroke, where the wave leaves them, at the turn's start. */
export function strokeAt(turn: number): number {
  const w = 0.42;
  const lean = (u: number) => (w / (2 * Math.PI)) * Math.sin(2 * Math.PI * (u - 0.81));
  return turn + BOTTOM + lean(turn) - lean(0);
}
/** Where in a beat the flukes are lowest (whale3dPose.ts, articulate; measured in the test). */
export const BOTTOM = 0.042;
/** The turn at which the tail has come this far in its beat: a whale already swimming sets the clock. */
export function turnOfStroke(beat: number): number {
  let best = 0, off = Infinity;
  for (let i = 0; i < 256; i++) {
    const d = Math.abs(mod(strokeAt(i / 256) - beat + 0.5, 1) - 0.5);
    if (d < off) { off = d; best = i / 256; }
  }
  return best;
}

/** How fast the tail of a whale swimming at its ease comes round, and the drummer's (radians a second). */
export const SWIM = 2 * Math.PI * 0.18, DRUM = (2 * Math.PI) / TURN;
/** The tail as it is shown, with the two beats it goes between: the drummer's and the free swimmer's (radians). */
export interface Tail { stroke: number; drum: number; free: number }
/**
 * The tail a frame later. It swims on into the beat it is wanted in, faster if it is behind and
 * slower if it is ahead, and is never unwound: it does not beat backwards, nor at more than twice
 * the pace of the swim it is going to, however long the visitor stayed. `elapsed` in seconds.
 */
export function swimOn(last: Tail, drum: number, free: number, drumming: boolean, elapsed: number): Tail {
  const round = 2 * Math.PI, goal = drumming ? drum : free, pace = (drumming ? DRUM : SWIM) * elapsed;
  // What the wanted beat itself moved on by; a clock that was set anew has not moved, it is elsewhere
  const own = clamp(mod(goal - (drumming ? last.drum : last.free) + 0.5, round) - 0.5, 0, 2 * pace);
  // Less than a beat behind, or a little ahead: whichever is sooner made good
  const behind = mod(goal - own - last.stroke + 0.8 * Math.PI, round) - 0.8 * Math.PI;
  const by = clamp(own + behind * (1 - Math.exp(-2.5 * elapsed)), Math.min(0.25 * pace, 0.05), 2 * pace);
  return { stroke: last.stroke + by, drum, free };
}
/** How far the tail still is from the free swimmer's, whole beats aside. */
export const astray = (t: Tail): number => Math.abs(mod(t.stroke - t.free + Math.PI, 2 * Math.PI) - Math.PI);

/** The two poses a whale is turned between. */
export interface Way { from: Quat; to: Quat }
const facing = (q: Quat, as: Quat): Quat => (q[0] * as[0] + q[1] * as[1] + q[2] * as[2] + q[3] * as[3] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q);
/**
 * Which way round it turns: the shorter one as it sets out (`last` null), then the same one until it
 * is there. Asked again every frame, a whale that swims past the opposite pose would change sides at once.
 */
export const holdWay = (last: Way | null, from: Quat, to: Quat): Way =>
  last ? { from: facing(from, last.from), to: facing(to, last.to) } : { from, to: facing(to, from) };
export function turnAlong({ from, to }: Way, k: number): Quat {
  const half = Math.acos(clamp(from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3], -1, 1)), s = Math.sin(half);
  const a = s < 1e-3 ? 1 - k : Math.sin((1 - k) * half) / s, b = s < 1e-3 ? k : Math.sin(k * half) / s;
  const q = from.map((v, i) => v * a + to[i] * b), size = Math.hypot(...q);
  return size < 1e-3 ? to : (q.map((v) => v / size) as Quat);
}

// --- Place ---------------------------------------------------------------------------------------

/** The water as an instrument, CSS px: where the flukes beat, how near them the first step is, and how far the wave goes in one step. */
export interface Water { width: number; height: number; x: number; y: number; near: number; pace: number }

/** Below this the copy takes the whole width and the water is what is left under it (whaleEye.ts). */
const NARROW = 851;
/** `foot` is where the copy ends: on a phone the flukes beat in the water under it, whole, for the
 * length of their stroke (the tail stock and both tips stay on the screen). */
export function waterFor(width: number, height: number, foot = 0.756 * height): Water {
  const narrow = width < NARROW;
  const x = width * (narrow ? 0.63 : 0.8);
  const y = narrow ? clamp(foot + 0.25 * (height - foot), 0.8 * height, 0.875 * height) : 0.62 * height;
  const near = narrow ? 58 : 120;
  const far = Math.max(...[0, width].flatMap((cx) => [0, height].map((cy) => Math.hypot(cx - x, cy - y))));
  // On a phone the last steps would otherwise be spent in one corner, where there is hardly any wave to see
  return { width, height, x, y, near, pace: (far * (narrow ? 0.9 : 1) - near) / STEPS };
}
/** The wave's radius, `turns` after it left the flukes. */
export const waveAt = (water: Water, turns: number): number => water.near + water.pace * STEPS * turns;
/** The nearest of the arcs the wave reaches on a beat. Past the last, it is there as the next turn begins. */
const arcAt = (water: Water, x: number, y: number): number =>
  Math.max(0, Math.round((Math.hypot(x - water.x, y - water.y) - water.near) / water.pace));
export const stepAt = (water: Water, x: number, y: number): number => arcAt(water, x, y) % STEPS;

/** How clear of copy a place is, 0 (on a line) … 1. */
export type Open = (x: number, y: number) => number;
/** Clear enough for a light to stand in. */
export const OPEN_ENOUGH = 0.2;
/** And for one the visitor drops: ten pixels from a line of copy is already water. */
export const TAP_ENOUGH = 0.04;
const EDGE = 18;
const inside = (w: Water, x: number, y: number) => x > EDGE && y > EDGE && x < w.width - EDGE && y < w.height - EDGE;

/**
 * The heights that part one note from the next, lowest first. The rungs share the *open* water
 * equally, not the screen: on a phone nearly all of it lies under the copy, and there too a visitor
 * must find all three voices.
 */
export function tune(water: Water, open: Open): number[] {
  const ROW = 6;
  const rows: number[] = [];
  let total = 0;
  for (let y = water.height - ROW / 2; y > 0; y -= ROW) {
    let clear = 0;
    for (let x = 12; x < water.width; x += 24) if (inside(water, x, y) && open(x, y) >= OPEN_ENOUGH) clear++;
    rows.push(clear);
    total += clear;
  }
  const heights: number[] = [];
  let sum = 0;
  rows.forEach((clear, i) => {
    sum += clear;
    while (heights.length < RUNGS - 1 && total > 0 && sum >= (total * (heights.length + 1)) / RUNGS) heights.push(water.height - (i + 1) * ROW);
  });
  while (heights.length < RUNGS - 1) heights.push(0);
  return heights;
}
export function rungAt(heights: readonly number[], y: number): number {
  let rung = 0;
  while (rung < heights.length && y < heights[rung]) rung++;
  return rung;
}

export interface Spot { x: number; y: number }
/**
 * A place for a light on `step` at about the height of `rung`: open water on that step's arc, not
 * on top of another light. Null when the arc has none.
 */
export function spotFor(water: Water, heights: readonly number[], open: Open, step: number, rung: number, taken: readonly Spot[]): Spot | null {
  const r = water.near + water.pace * step;
  let best: Spot | null = null, score = Infinity;
  const turns = Math.max(16, Math.ceil((2 * Math.PI * r) / 9));
  for (let i = 0; i < turns; i++) {
    const a = (i / turns) * 2 * Math.PI;
    const x = water.x + Math.cos(a) * r, y = water.y + Math.sin(a) * r;
    if (!inside(water, x, y)) continue;
    const clear = open(x, y);
    if (clear < OPEN_ENOUGH) continue;
    let crowd = 0;
    for (const t of taken) crowd = Math.max(crowd, 1 - Math.hypot(t.x - x, t.y - y) / 90);
    const s = Math.abs(rungAt(heights, y) - rung) + (1 - clear) * 6 + crowd * 6;
    if (s < score) { score = s; best = { x, y }; }
  }
  return best;
}

/**
 * Where a light dropped at (x, y) comes to rest: carried in or out to the nearest arc the wave
 * reaches on a beat, so what is seen and what is heard are one. Null on copy or outside the water.
 */
export function settle(water: Water, open: Open, x: number, y: number): (Spot & { step: number }) | null {
  if (!(x >= 0 && y >= 0 && x <= water.width && y <= water.height) || open(x, y) < TAP_ENOUGH) return null;
  const a = Math.atan2(y - water.y, x - water.x), near = arcAt(water, x, y);
  for (const arc of [near, near + 1, near - 1]) {
    if (arc < 0) continue;
    const r = water.near + water.pace * arc;
    // Straight in or out first, then a little along the arc: between two lines of copy that is the only way
    for (const aside of [0, 8, -8, 16, -16, 24, -24, 32, -32]) {
      const to = { x: water.x + Math.cos(a + aside / r) * r, y: water.y + Math.sin(a + aside / r) * r };
      if (Math.hypot(to.x - x, to.y - y) < water.pace * 1.2 && inside(water, to.x, to.y) && open(to.x, to.y) >= TAP_ENOUGH) return { ...to, step: arc % STEPS };
    }
  }
  return { x, y, step: near % STEPS };
}

// --- The wave ------------------------------------------------------------------------------------

/** One plankter the wave wakes: how far from the flukes, where, how bright, how long, which glyph. */
export interface Plankter { d: number; x: number; y: number; light: number; fade: number; glyph: number }
interface Line { left: number; top: number; width: number; height: number }
/** Behind a line of copy the wave goes on, faint enough to read through. */
export const BEHIND_COPY = 0.25;
/** The small labels (their lines are under 20 px high) are thinner and greyer: fainter still, and from further off. */
export const BEHIND_LABEL = 0.1;
const LABEL = 19.5;
/** The least share of the lattice that answers, and how many are bright at once wherever the wave is. */
const ANSWER = 0.17, FRONT = 40;
/** How long a plankter stays at its brightest, seconds, and how long the last of its light can be seen. */
const HOLD = 0.11;
export const TRAIL = 0.95;
export const glowIn = (since: number, fade: number): number =>
  since <= 0 ? 0 : Math.min(1, since / 0.04) * Math.exp(-Math.max(0, since - HOLD) / fade);

/**
 * The plankters the wave will wake, nearest the flukes first: the same ones the whole visit. It is
 * as strong on the last step as on the first: where little of its arc is open water, more of the
 * lives there answer, and where even all of them are few they keep their light a little longer. `top` is the page's place of the screen's top edge (their cells are the page's).
 */
export function plankters(water: Water, top: number, lines: readonly Line[]): Plankter[] {
  // On a phone, once it is among the copy, it is a thinner and dimmer line, and as closely set
  const narrows = (d: number) => (water.width < NARROW ? smooth(0.4, 0.5, (d - water.near) / (water.pace * STEPS)) : 0);
  const BIN = 8, cells: (Plankter & { lot: number })[] = [], room: number[] = [];
  for (let r = Math.floor(top / CELL_H); r * CELL_H < top + water.height; r++) for (let c = 0; c * CELL_W < water.width; c++) {
    // Off their cells by a few pixels: where many answer they must not show the lattice
    const x = (c + 0.5) * CELL_W + 7 * cellHash(c, r, 10) - 3.5, y = (r + 0.5) * CELL_H + 9 * cellHash(c, r, 11) - 4.5 - top;
    let clear = 1;
    for (const l of lines) {
      const away = Math.hypot(Math.max(l.left - x, 0, x - l.left - l.width), Math.max(l.top - y, 0, y - l.top - l.height));
      clear = Math.min(clear, l.height < LABEL ? BEHIND_LABEL + (1 - BEHIND_LABEL) * smooth(8, 14, away) : BEHIND_COPY + (1 - BEHIND_COPY) * smooth(4, 10, away));
    }
    // Each answers in its own time, a hair late: a wave in water, not a circle drawn on it
    const d = Math.hypot(x - water.x, y - water.y) + 14 * cellHash(c, r, 5), bin = Math.floor(d / BIN), tight = narrows(d);
    if (clear > 0.95) room[bin] = (room[bin] ?? 0) + 1;
    // The brightest of them is still dimmer than a light being struck
    cells.push({ d, x, y, light: clear * (0.6 + 0.24 * cellHash(c, r, 7) + tight * (0.07 - 0.21 * cellHash(c, r, 7))), fade: (0.06 + 0.34 * cellHash(c, r, 6) ** 4) * (1 - 0.7 * tight), glyph: Math.floor(cellHash(c, r, 4) * 6), lot: cellHash(c, r) });
  }
  // Bright at once: those the wave passed within the time one holds its light
  const width = Math.max(1, Math.round((HOLD * waveSpeed(water)) / BIN));
  const share = (bin: number) => {
    let open = 0;
    for (let b = bin - width; b <= bin + width; b++) open += room[b] ?? 0;
    return Math.max(ANSWER, FRONT * (1 + 0.5 * narrows(bin * BIN)) / Math.max(1, (open * width) / (2 * width + 1)));
  };
  const shares: number[] = [];
  return cells
    .filter((p) => { const bin = Math.floor(p.d / BIN); shares[bin] ??= share(bin); return p.lot < (p.light < 0.55 ? ANSWER : shares[bin]); })
    .map(({ lot: _, ...p }) => ({ ...p, fade: p.fade + (p.light < 0.55 ? 0 : 0.3 - 0.05 * narrows(p.d)) * clamp(shares[Math.floor(p.d / BIN)] - 0.8, 0, 1) }))
    .sort((a, b) => a.d - b.d);
}
/**
 * How much of a wave is still to be seen `turns` after it left. On a phone it has gone by the last
 * step and lets go before the next stroke, so there is only ever one; a wide screen's far corners
 * are still being crossed then.
 */
export const lastsFor = (water: Water, turns: number): number => (water.width < NARROW ? 1 - smooth(0.955, 1, turns) : 1);
/** CSS px a second. */
export const waveSpeed = (water: Water): number => water.pace / STEP;

/** What the water plays before anyone has touched it: [step, rung], and the note a step gets from the keyboard. */
export const OPENING: readonly (readonly [number, number])[] = [[0, 0], [2, 13], [4, 7], [6, 2], [9, 10], [10, 0], [12, 8]];
const RUNG_OF_STEP = [0, 11, 13, 6, 7, 12, 2, 10, 3, 10, 0, 14, 8, 5, 12, 9];
export const rungForStep = (step: number): number => RUNG_OF_STEP[mod(step, STEPS)];
