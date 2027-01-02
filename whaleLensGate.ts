/**
 * UNDER THE SKIN, what is decided: whose gesture it is, where the lens sits on the animal, how it
 * opens and closes, and the way it takes along the spine by itself. Pure functions and small state
 * machines, no DOM and no clock of their own; whaleLens.ts gives them the events and the seconds.
 */
import { openWater } from './whaleEye.ts';

interface Box { left: number; top: number; width: number; height: number }
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// ---- The animal, as the lens finds it ------------------------------------------------------------

/**
 * A whale on screen: x, y and half its thickness (CSS px) at points along it. The spine's 48 nodes
 * from snout to notch come first, then each flipper from its root and the flukes from tip to tip.
 */
export const SPINE = 48;
export const CHAINS: readonly (readonly [number, number])[] = [[0, SPINE], [48, 51], [51, 54], [54, 57]];
export const BODY_POINTS = 57;
export type Body = Float32Array;
export const newBody = (): Body => new Float32Array(BODY_POINTS * 3).fill(NaN);

export interface Hold {
  /** Where the lens sits: at the pointer over the animal, else on the nearest edge of its skin. */
  x: number; y: number;
  /** How far outside the animal the pointer is (0 over it), and the spine node it is nearest to. */
  off: number; node: number;
}
export function holdOn(body: Body, x: number, y: number): Hold | null {
  let best: Hold | null = null, least = Infinity;
  for (const [from, to] of CHAINS) {
    for (let n = from; n < to - 1; n++) {
      const ax = body[n * 3], ay = body[n * 3 + 1], bx = body[n * 3 + 3], by = body[n * 3 + 4];
      if (!Number.isFinite(ax + ay + bx + by)) continue;
      const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
      const t = q > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / q, 0, 1) : 0;
      const px = ax + dx * t, py = ay + dy * t, r = body[n * 3 + 2] + (body[n * 3 + 5] - body[n * 3 + 2]) * t;
      const d = Math.hypot(x - px, y - py), off = d - r;
      if (off >= least) continue;
      least = off;
      const k = off > 0 ? r / d : 1;
      const node = from === 0 ? n + t : from === 54 ? SPINE - 3 : 14;
      best = { x: px + (x - px) * k, y: py + (y - py) * k, off: Math.max(0, off), node };
    }
  }
  return best;
}

/** A place on the spine between two nodes. */
export function spineAt(body: Body, node: number): { x: number; y: number } {
  const n = clamp(node, 0, SPINE - 1), i = Math.min(SPINE - 2, Math.floor(n)), t = n - i;
  return { x: body[i * 3] + (body[i * 3 + 3] - body[i * 3]) * t, y: body[i * 3 + 1] + (body[i * 3 + 4] - body[i * 3 + 1]) * t };
}

/**
 * The longest stretch of the spine that can be looked at: on screen by `inside` px, within `water`
 * where the page keeps some for it, and with `clear` above 0 also away from any line of copy (whole
 * at that distance, openWater).
 */
export function clearRun(body: Body, copy: readonly Box[], width: number, height: number, inside: number, clear: number, water: Box | null = null): [number, number] | null {
  let best: [number, number] | null = null, from = -1;
  // Not the very tips, where there is no animal to look into
  for (let n = 3; n <= SPINE - 5; n++) {
    const x = body[n * 3], y = body[n * 3 + 1];
    const on = x >= inside && x <= width - inside && y >= inside && y <= height - inside &&
      (!water || (x >= water.left && x <= water.left + water.width && y >= water.top && y <= water.top + water.height));
    if (on && (!clear || openWater(copy, x, y, clear) > 0.25)) {
      if (from < 0) from = n;
      if (!best || n - from > best[1] - best[0]) best = [from, n];
    } else from = -1;
  }
  return best && best[1] > best[0] ? best : null;
}

// ---- Where the page has no open water: only beside the words --------------------------------------

/** What its ragged edge reaches past the lens, and the smallest one that is still a lens (CSS px). */
const EDGE = 12, SMALLEST = 16;
/** The widest lens at (x, y) that leaves every line of copy clear (CSS px; 0 on one). */
export function roomAt(copy: readonly Box[], x: number, y: number): number {
  let d = Infinity;
  for (const r of copy) d = Math.min(d, Math.hypot(Math.max(r.left - x, 0, x - r.left - r.width), Math.max(r.top - y, 0, y - r.top - r.height)));
  return Math.max(0, d - EDGE, Math.min(SMALLEST, d - 4));
}
/** Across the animal at a node, the place with the most room: it leans off the spine, away from the words, without a jump. */
export function besideWords(body: Body, node: number, copy: readonly Box[]): { x: number; y: number } {
  const p = spineAt(body, node), n = Math.round(clamp(node, 1, SPINE - 2)), dx = body[n * 3 + 3] - body[n * 3 - 3], dy = body[n * 3 + 4] - body[n * 3 - 2];
  const i = Math.min(SPINE - 2, Math.floor(clamp(node, 0, SPINE - 1))), thick = body[i * 3 + 2] + (body[i * 3 + 5] - body[i * 3 + 2]) * (node - i), long = Math.hypot(dx, dy) || 1;
  const rooms = ACROSS.map((k) => roomAt(copy, p.x - (dy / long) * thick * k, p.y + (dx / long) * thick * k)), most = Math.max(...rooms);
  let sum = 0, off = 0;
  ACROSS.forEach((k, j) => { const w = Math.exp((rooms[j] - most) / 5); sum += w; off += w * k; });
  return { x: p.x - (dy / long) * thick * (off / sum), y: p.y + (dx / long) * thick * (off / sum) };
}
const ACROSS = [-0.7, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.7];
/** Room enough to be worth opening for, and on screen by this much (CSS px). */
export const LEAST_ROOM = 34;
const ON_SCREEN = 28;
/**
 * The stretch of the animal clear of the copy, and how much of it a lens of radius `r` shows there:
 * the one that shows most, or with `near` the one nearest that node, which a lens is already on.
 */
export function clearStretch(body: Body, copy: readonly Box[], width: number, height: number, r: number, near?: number): { way: [number, number]; open: number } | null {
  let best: { way: [number, number]; open: number } | null = null, score = -Infinity, from = -1, open = 0, last = { x: 0, y: 0 };
  for (let n = 3; n <= SPINE - 4; n++) {
    const p = n <= SPINE - 5 ? besideWords(body, n, copy) : null, room = p ? roomAt(copy, p.x, p.y) : 0;
    if (p && room >= LEAST_ROOM && p.x >= ON_SCREEN && p.x <= width - ON_SCREEN && p.y >= ON_SCREEN && p.y <= height - ON_SCREEN) {
      if (from < 0) { from = n; open = 0; } else open += Math.min(room, r, body[n * 3 + 2]) * Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
    } else if (from >= 0) {
      const way: [number, number] = [from, n - 1], s = near === undefined ? open : -Math.max(0, way[0] - near, near - way[1]);
      if (way[1] > way[0] && s > score) { best = { way, open }; score = s; }
      from = -1;
    }
  }
  return best;
}

// ---- On a phone: the whale comes up into the open water -------------------------------------------

/**
 * The largest stretch of the screen with no words in it, wide and tall enough for a lens of radius
 * `r`: beside a short list, or under the last line, wherever this page leaves it on this screen.
 * Null when there is none, and on a phone on its side.
 */
export function openRegion(words: readonly Box[], width: number, height: number, r: number): Box | null {
  if (height <= width) return null;
  const least = { width: r * 2.4, height: r * 1.8 };
  const tops = [0, ...words.map((w) => w.top + w.height)], ends = [height, ...words.map((w) => w.top)];
  let best: Box | null = null;
  for (const top of tops) for (const end of ends) {
    if (top < 0 || end > height || end - top < least.height) continue;
    // What lies between the two leaves gaps: before, between and after its words
    let from = 0;
    const gap = (to: number) => {
      const left = from + (from > 0 ? ASIDE : 0), wide = to - (to < width ? ASIDE : 0) - left;
      if (wide >= least.width && (!best || wide * (end - top) > best.width * best.height)) best = { left, top, width: wide, height: end - top };
    };
    for (const w of words.filter((w) => w.top < end && w.top + w.height > top).sort((a, b) => a.left - b.left)) {
      if (w.left > from) gap(w.left);
      from = Math.max(from, w.left + w.width);
    }
    if (from < width) gap(width);
  }
  return best;
}
/** Between the end of a line and the water beside it (CSS px). */
const ASIDE = 14;
/** How much of a band's height the animal fills, how much nearer than its own way it comes for that, and how much of the width it may run past. */
const FILLS = 0.8, NEARER = 1.4, LONGEST = 2.2;
/** Its length on screen in that water (CSS px): never less than `own`, the length it has on its way. `thick` is its height for a length of one. */
export const lengthIn = (water: Box, own: number, thick: number): number =>
  Math.max(own, Math.min((water.height * FILLS) / thick, water.width * LONGEST, own * NEARER));
/** Seconds to swim there: longer the further it must turn (radians), never faster than it can. */
export const liftTime = (turn: number): number => 2.8 + 3.2 * clamp(turn / Math.PI, 0, 1);
/** And back to its own way, quicker. */
export const lowerTime = (turn: number): number => 1.2 + 1.8 * clamp(turn / Math.PI, 0, 1);
/** How far it has come (0 … 1), a frame of `dt` seconds on. */
export const stepLift = (at: number, dt: number, want: boolean, turn: number): number => clamp(at + (want ? dt / liftTime(turn) : -dt / lowerTime(turn)), 0, 1);

type Turn = [number, number, number, number];
/**
 * From one heading to another while both go on moving. The way round is chosen once, the shorter one,
 * and kept until the whale is wholly in one or the other: choosing again on every frame
 * would throw it over to the other side when the two pass opposite each other.
 */
export function createTurn() {
  let from: Turn | null = null, to: Turn | null = null;
  const dot = (a: Turn, b: Turn) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  // The same attitude has two quaternions: each is followed through the one it was
  const follow = (q: Turn, last: Turn): Turn => (dot(q, last) < 0 ? [-q[0], -q[1], -q[2], -q[3]] : [...q]);
  return {
    /** The two headings of this frame. Returns the angle between them, the way it goes (radians). */
    set(a: Turn, b: Turn, k: number): number {
      if (k <= 0 || k >= 1) from = to = null;
      from = from ? follow(a, from) : [...a];
      to = follow(b, to ?? from);
      return 2 * Math.acos(clamp(dot(from, to), -1, 1));
    },
    at(k: number): Turn {
      const a = from!, b = to!, angle = Math.acos(clamp(dot(a, b), -1, 1)), s = Math.sin(angle);
      const [p, q] = s < 1e-4 ? [1 - k, k] : [Math.sin((1 - k) * angle) / s, Math.sin(k * angle) / s];
      const out = a.map((v, i) => v * p + b[i] * q) as Turn, long = Math.hypot(...out) || 1;
      return out.map((v) => v / long) as Turn;
    }
  };
}
/** Off slowly and in slowly, in speed and in acceleration. */
export const swim = (t: number): number => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };

// ---- The lens itself ----------------------------------------------------------------------------

export const GROW = 0.42;
export const CLOSE = 0.6;
/** The last moments of a closing lens (seconds): what is left of it goes back to characters, all of it together. */
export const FADE = 0.12;
/** The wire comes once there is a body to see it in, and stays as long as the body does. */
const WIRE_IN = 0.34;
const WIRE_AFTER = 0.16;

/** An eye in the lens: how much of it has come in (0 … 1), how far inside the rim all of it was last (px), and whether the head has turned it out of sight. */
export interface EyeIn { there: number; slack: number; away: boolean }
export interface Lens {
  x: number; y: number;
  /** Radius, CSS px; how far the wire has opened at its heart; how much of the whole is there (0 … 1). */
  r: number; wire: number; there: number;
  /** Each whale's eye in it (stepEye). */
  eyes: [EyeIn, EyeIn];
  from: number; to: number; t: number; over: number;
}
export const newLens = (): Lens => ({ x: 0, y: 0, r: 0, wire: 0, there: 1, eyes: [{ there: 0, slack: NaN, away: false }, { there: 0, slack: NaN, away: false }], from: 0, to: 0, t: 0, over: GROW });

/** Set out for another radius from wherever it is now. */
export function sizeLens(l: Lens, to: number, over = to > 0 ? GROW : CLOSE): void {
  if (l.to === to) return;
  l.from = l.r; l.to = to; l.t = 0; l.over = Math.max(1e-3, over);
}
/** `x`, `y`: where it should be; `lag` seconds behind (0 = there at once, as when it opens). */
export function stepLens(l: Lens, dt: number, x: number, y: number, lag: number): Lens {
  const k = lag <= 0 || l.r < 0.5 ? 1 : 1 - Math.exp(-dt / lag);
  l.x += (x - l.x) * k;
  l.y += (y - l.y) * k;
  l.t += dt;
  const closing = l.to < l.from;
  const t = clamp(l.t / l.over, 0, 1);
  const eased = closing ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 3;
  l.r = l.from + (l.to - l.from) * eased;
  if (l.to > 0 ? l.from > 1 || l.t > WIRE_AFTER : l.wire > 0) l.wire = Math.min(1, l.wire + dt / WIRE_IN);
  l.there = l.to > 0 ? 1 : clamp((l.over - l.t) / Math.min(FADE, l.over), 0, 1);
  if (l.to === 0 && t >= 1) l.r = l.wire = 0;
  return l;
}

/** An eye on screen (CSS px): x, y of its two corners and of the top and the bottom of its opening. */
export type Eye = Float32Array;
export const newEye = (): Eye => new Float32Array(8).fill(NaN);
/** The share of the lens an eye must lie in, whole, to be drawn there. */
export const EYE_WITHIN = 0.9;
const EYE_IN = 0.16;
export const EYE_OUT = 0.07;
/** How squarely its flank must face the visitor (a cosine): under this the head's own curve covers part of the eye. It comes back a little later than it goes. */
export const EYE_FACES = 0.56;
const EYE_BACK = 0.62;
/** A flipper this near the eye, in front of it, is taken for already there (CSS px). */
const EYE_CLEAR = 2;
/**
 * How well an eye can be seen, on the scale of EYE_FACES: how squarely its flank faces the visitor
 * (`square`), or less when a flipper in front of it is `gap` px from its edge (below 0: over it).
 */
export const eyeSeen = (square: number, gap: number): number => Math.min(square, EYE_FACES + (gap - EYE_CLEAR) * 0.02);
/** From an eye to a shape on screen, given as its outline (CSS px); below 0 the shape is over part of it. */
export function gapTo(eye: Eye, outline: readonly (readonly [number, number])[]): number {
  let gap = Infinity;
  // Its two corners, its two lids and its middle
  for (let k = 0; k < 10; k += 2) {
    const x = k < 8 ? eye[k] : (eye[0] + eye[2]) / 2, y = k < 8 ? eye[k + 1] : (eye[1] + eye[3]) / 2;
    let least = Infinity, within = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j], [bx, by] = outline[i], dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
      const t = q > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / q, 0, 1) : 0;
      least = Math.min(least, Math.hypot(x - ax - dx * t, y - ay - dy * t));
      if ((ay > y) !== (by > y) && x < ax + (dx * (y - ay)) / dy) within = !within;
    }
    gap = Math.min(gap, within ? -least : least);
  }
  // A thin one, edge on, lies between them: it crosses the eye from corner to corner or from lid to lid
  const turn = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) for (const k of [0, 4]) {
    const [ax, ay] = outline[j], [bx, by] = outline[i], [px, py, qx, qy] = eye.subarray(k, k + 4);
    if (turn(ax, ay, bx, by, px, py) !== turn(ax, ay, bx, by, qx, qy) && turn(px, py, qx, qy, ax, ay) !== turn(px, py, qx, qy, bx, by)) gap = Math.min(gap, 0);
  }
  return gap;
}
/**
 * The eye is the lens's only while all of it is inside; until then it stays characters. It comes in
 * over a few frames, and sets out again as soon as the rim, at the speed it is coming, would reach
 * it before it had faded. An eye the head is turning out of sight, or a
 * flipper is coming over, goes the same way (`facing`, eyeSeen).
 */
export function stepEye(l: Lens, dt: number, whale: 0 | 1, eye: Eye, facing = 1): number {
  const e = l.eyes[whale];
  let far = 0;
  for (let k = 0; k < 8; k += 2) far = Math.max(far, Math.hypot(eye[k] - l.x, eye[k + 1] - l.y));
  const slack = l.r - far, closing = dt > 0 && e.slack > slack ? (e.slack - slack) / dt : 0;
  e.away = facing < (e.away ? EYE_BACK : EYE_FACES);
  const whole = !e.away && slack >= l.r * (1 - EYE_WITHIN) && slack > closing * EYE_OUT * 1.2;
  e.slack = slack;
  return (e.there = slack >= 0 ? clamp(e.there + (whole ? dt / EYE_IN : -dt / EYE_OUT), 0, 1) : 0);
}

/** How strongly the way along the spine leans to the eye as it goes by, and from how many nodes off. */
const LEAN = 0.55, LEAN_FROM = 7;
/**
 * The way the lens takes by itself, at a node of the spine: along it, and past the eye drawn a little
 * to it, so that it goes by nearer and more slowly. `eyeNode` is where on the spine the eye stands.
 */
export function wayAt(body: Body, node: number, eye: Eye, eyeNode: number): { x: number; y: number } {
  const p = spineAt(body, node), x = (eye[0] + eye[2]) / 2, y = (eye[1] + eye[3]) / 2;
  const off = (node - eyeNode) / LEAN_FROM;
  if (Math.abs(off) >= 1 || !Number.isFinite(x + y)) return p;
  const k = LEAN * (1 - off * off) ** 2;
  return { x: p.x + (x - p.x) * k, y: p.y + (y - p.y) * k };
}

/** Along the way it takes by itself: 0 … 1, off slowly and in slowly, never stopping between. */
export const drift = (t: number): number => { const k = clamp(t, 0, 1); return k + (Math.sin(2 * Math.PI * k) * -0.11); };

// ---- A finger: the lens's or the page's -----------------------------------------------------------

/** A movement under this is a finger being still (px); a tap may roll a little more. */
export const STILL = 8;
export const HOLD_MS = 400;

export type Verdict =
  /** Not known yet: the page has the event. */
  | 'wait'
  /** It has rested on the animal: the lens is open, and still nobody's until it moves. */
  | 'rest'
  /** The page's, until the finger leaves. */
  | 'page'
  /** The lens's, until the finger leaves. */
  | 'lens'
  /** It came and went in one place. */
  | 'tap';

/**
 * One finger, from the glass to the air. Its first clear move decides, once: over the animal a
 * sideways one is the lens's, wherever it goes next. Up or down is the page's, and after a rest too,
 * though the lens has opened under it by then: the page has been given every event until that move,
 * so it has the whole stroke. A diagonal is the page's too, unless it has rested.
 */
export function createTouchGate() {
  let x = 0, y = 0, at = 0, verdict: Verdict = 'page', down = false;
  return {
    get verdict() { return verdict; },
    /** `over`: it landed on the animal in open water (or the lens is open). */
    down(px: number, py: number, now: number, over: boolean): Verdict {
      // A second finger is a pinch: nobody's lens
      verdict = down || !over ? 'page' : 'wait';
      down = true; x = px; y = py; at = now;
      return verdict;
    },
    move(px: number, py: number): Verdict {
      if (verdict !== 'wait' && verdict !== 'rest') return verdict;
      const dx = Math.abs(px - x), dy = Math.abs(py - y);
      if (Math.hypot(dx, dy) < STILL) return verdict;
      return (verdict = (verdict === 'rest' ? dy <= dx * 1.3 : dx > dy * 1.3) ? 'lens' : 'page');
    },
    /** Has it rested long enough? Asked by a timer; true once. */
    rest(now: number): boolean {
      if (!down || verdict !== 'wait' || now - at < HOLD_MS - 5) return false;
      verdict = 'rest';
      return true;
    },
    up(): Verdict {
      const was = verdict;
      down = false;
      verdict = 'page';
      return was === 'wait' ? 'tap' : was === 'rest' ? 'lens' : was;
    },
    cancel() { down = false; verdict = 'page'; }
  };
}
