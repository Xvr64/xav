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

// ---- On a phone: the whale comes up into the open water -------------------------------------------

/** The least water worth coming up into (CSS px). */
const ROOM = { width: 200, height: 130 };
/**
 * The open water beside a short list on a phone: right of its words, from just above it down to the
 * title that follows. Null when the page has none here (a phone on its side, a list as wide as the screen).
 */
export function waterBeside(list: Box, words: readonly Box[], below: number, width: number, height: number): Box | null {
  if (height <= width || !(below > list.top)) return null;
  let left = list.left;
  for (const w of words) if (w.top + w.height > list.top && w.top < list.top + list.height) left = Math.max(left, w.left + w.width);
  const box = { left: left + 14, top: list.top - 20, width: width - left - 14, height: below - list.top + 20 };
  return box.width >= ROOM.width && box.height >= ROOM.height ? box : null;
}
/** Seconds to swim there: longer the further it must turn (radians), never faster than it can. */
export const liftTime = (turn: number): number => 2.8 + 3.2 * clamp(turn / Math.PI, 0, 1);
const LOWER = 1.2;
/** How far it has come (0 … 1), a frame of `dt` seconds on; back down it goes quicker. */
export const stepLift = (at: number, dt: number, want: boolean, turn: number): number => clamp(at + (want ? dt / liftTime(turn) : -dt / LOWER), 0, 1);
/** Off slowly and in slowly, in speed and in acceleration. */
export const swim = (t: number): number => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };

// ---- The lens itself ----------------------------------------------------------------------------

export const GROW = 0.42;
export const CLOSE = 0.6;
/** The wire leaves before the lens does, and comes once there is a body to see it in. */
const WIRE_OUT = 0.2;
const WIRE_IN = 0.34;
const WIRE_AFTER = 0.16;

export interface Lens {
  x: number; y: number;
  /** Radius, CSS px, and how far the wire has opened at its heart (0 … 1). */
  r: number; wire: number;
  from: number; to: number; t: number; over: number;
}
export const newLens = (): Lens => ({ x: 0, y: 0, r: 0, wire: 0, from: 0, to: 0, t: 0, over: GROW });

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
  // The wire has a head start on the way out
  const wait = closing && l.to === 0 ? 0.12 * Math.min(1, l.over / CLOSE) : 0;
  const t = clamp((l.t - wait) / l.over, 0, 1);
  const eased = closing ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 3;
  l.r = l.from + (l.to - l.from) * eased;
  const wants = l.to > 0 && (l.from > 1 || l.t > WIRE_AFTER);
  l.wire = clamp(l.wire + (wants ? dt / WIRE_IN : l.to > 0 ? 0 : -dt / Math.min(WIRE_OUT, l.over)), 0, 1);
  if (l.to === 0 && t >= 1) l.r = l.wire = 0;
  return l;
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
  /** The page's, until the finger leaves. */
  | 'page'
  /** The lens's, until the finger leaves. */
  | 'lens'
  /** It came and went in one place. */
  | 'tap';

/**
 * One finger, from the glass to the air. It answers once and keeps to it: a finger that sets out up
 * or down is the page's whatever it does next, one that sets out sideways over the animal, or has
 * rested on it long enough for the lens to have opened beneath it, is the lens's.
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
      if (verdict !== 'wait') return verdict;
      const dx = Math.abs(px - x), dy = Math.abs(py - y);
      if (Math.hypot(dx, dy) < STILL) return 'wait';
      return (verdict = dx > dy * 1.3 ? 'lens' : 'page');
    },
    /** Has it rested long enough? Asked by a timer; true once. */
    rest(now: number): boolean {
      if (!down || verdict !== 'wait' || now - at < HOLD_MS - 5) return false;
      verdict = 'lens';
      return true;
    },
    up(): Verdict {
      const was = verdict;
      down = false;
      verdict = 'page';
      return was === 'wait' ? 'tap' : was;
    },
    cancel() { down = false; verdict = 'page'; }
  };
}
