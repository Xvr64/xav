/**
 * THE SCORE of the water at Interests: where a light stands is when it sounds and what it says. A
 * wave leaves the whale's flukes on every downstroke; how far a light is from them is its step in
 * the turn, how high it stands is its voice and its note. Everything here is pure (time is passed
 * in): oceanInstrument.ts plays it, plankton.ts draws it, decodeAudio.ts gives it its voices.
 */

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

// --- Place ---------------------------------------------------------------------------------------

/** The water as an instrument, CSS px: where the flukes beat, how near them the first step is, and how far the wave goes in one step. */
export interface Water { width: number; height: number; x: number; y: number; near: number; pace: number }

/** Below this the copy takes the whole width and the water is what is left under it (whaleEye.ts). */
const NARROW = 851;
export function waterFor(width: number, height: number): Water {
  const narrow = width < NARROW;
  const x = width * (narrow ? 0.74 : 0.8), y = height * (narrow ? 0.875 : 0.62);
  const near = narrow ? 58 : 120;
  const far = Math.max(...[0, width].flatMap((cx) => [0, height].map((cy) => Math.hypot(cx - x, cy - y))));
  return { width, height, x, y, near, pace: (far - near) / STEPS };
}
/** The wave's radius, `turns` after it left the flukes. */
export const waveAt = (water: Water, turns: number): number => water.near + water.pace * STEPS * turns;
export const stepAt = (water: Water, x: number, y: number): number =>
  clamp(Math.round((Math.hypot(x - water.x, y - water.y) - water.near) / water.pace), 0, STEPS - 1);

/** How clear of copy a place is, 0 (on a line) … 1. */
export type Open = (x: number, y: number) => number;
/** Clear enough for a light to stand in. */
export const OPEN_ENOUGH = 0.2;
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
  if (!(x >= 0 && y >= 0 && x <= water.width && y <= water.height) || open(x, y) < OPEN_ENOUGH) return null;
  const d = Math.hypot(x - water.x, y - water.y) || 1, near = stepAt(water, x, y);
  const by = [near, near + 1, near - 1].filter((s) => s >= 0 && s < STEPS);
  for (const step of by) {
    const r = water.near + water.pace * step;
    const to = { x: water.x + ((x - water.x) / d) * r, y: water.y + ((y - water.y) / d) * r };
    if (Math.hypot(to.x - x, to.y - y) < water.pace * 1.2 && inside(water, to.x, to.y) && open(to.x, to.y) >= OPEN_ENOUGH) return { ...to, step };
  }
  return { x, y, step: near };
}

/** What the water plays before anyone has touched it: [step, rung], and the note a step gets from the keyboard. */
export const OPENING: readonly (readonly [number, number])[] = [[0, 0], [2, 13], [4, 7], [6, 2], [9, 10], [10, 0], [12, 8]];
const RUNG_OF_STEP = [0, 11, 13, 6, 7, 12, 2, 10, 3, 10, 0, 14, 8, 5, 12, 9];
export const rungForStep = (step: number): number => RUNG_OF_STEP[mod(step, STEPS)];
