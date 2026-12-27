/**
 * THE BREACH, AS A FUNCTION OF TIME — from the last screen of the page back up to its cover through
 * the whole ocean, with the whale. Every value here is a pure function of the film's second (and the
 * size of the screen), so any frame can be asked for on its own: the page plays it (breach.ts), the
 * harness photographs it, the tests walk through it.
 *
 *   0.0  the copy goes, the eye looks up
 *   0.4  one stroke of the flukes; the camera is left rising alone in the dark
 *   1.0  the whale comes past, nose up, taller than the screen
 *   2.0  light: the ink turns, five shafts, the whale ahead now
 *   2.7  the window of the sky, seen from below, and the whale dark against it
 *   3.1  the surface
 *   3.5  THE HANG: two thirds of the animal out of the water, almost still, in empty air
 *   4.3  it tips over; at 4.62 it is back in the water, and the water goes up
 *   4.8  the camera sinks with it, and what comes clear of the splash is the cover
 *
 * One camera, one water: where the surface stands and how far the glyph lattice has moved are the
 * same number (WATERLINE), so nothing in the water ever slides against its own surface.
 */
import { ambientCamera } from './ambientWhaleScene.ts';
import { FLIPPER_PIVOT_R, FLIPPER_ROOT_S, halfWidthAt, monotoneCurve, type V3 } from './whale3dAnatomy.ts';
import { articulate, blendArticulation, orientWhale, qRotate, qSlerp, scull, skinFrames, vNorm, type Articulation, type Quat, type SkinnedFrames } from './whale3dPose.ts';
import { eyePortrait } from './whaleEye.ts';
import type { PassageSample, PassageWhalePose } from './whalePassageScene.ts';
import { WHALE_RIG } from './whaleRig.ts';
import type { SeaSurface } from './seaFilm.ts';

export interface View { width: number; height: number }
/** A whale as it was when the film began. */
export interface StartPose { position: V3; quaternion: Quat; scale: number; articulation: Articulation }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const clamp01 = (x: number) => clamp(x, 0, 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smooth5 = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** A curve through [second, value] knots that never overshoots them. */
const track = (...knots: [number, number][]) => monotoneCurve(knots);
/** One number in [0, 1) for a pair, the same on every visit. */
export const hash = (i: number, salt: number): number => {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// ---- Time -----------------------------------------------------------------------------------------

/** The film's own seconds; a phone plays the same film a little faster. */
export const LENGTH = 6.1;
export const isNarrow = (v: View) => v.width < 851;
export const durationOf = (v: View) => (isNarrow(v) ? 5.3 : LENGTH);
/** The film's second at `elapsed` seconds of the visitor's. */
export const filmTime = (elapsed: number, v: View) => clamp(elapsed, 0, durationOf(v)) * (LENGTH / durationOf(v));

/** The surface breaks. Before it the way out of the film is back to Contact, after it the cover. */
export const SURFACE_AT = 3.1;
/** The page itself moves to the cover here, unseen: the one heavy frame falls where nothing moves. */
export const JUMP_AT = 3.75;
export const IMPACT_AT = 4.62;
/** The cover's words begin to come in. */
export const TITLE_AT = 5.3;
export const landsOn = (t: number): 'contact' | 'cover' => (t < SURFACE_AT ? 'contact' : 'cover');

/** The hang plays at a quarter of the speed of everything around it. */
const HANG = { from: 3.45, to: 4.3, rate: 0.25, ease: 0.16 };
/** Seconds the water and the whale have lived by film second `t`: they slow down, the film does not. */
export function livedAt(t: number): number {
  // The rate is 1 outside the hang and HANG.rate inside, with linear ramps; this is its integral
  const ramp = (x: number, at: number) => {
    const u = clamp(x - at, -HANG.ease, HANG.ease);
    const over = Math.max(0, x - at - HANG.ease);
    return ((u + HANG.ease) ** 2) / (4 * HANG.ease) + over;
  };
  return t - (1 - HANG.rate) * (ramp(t, HANG.from) - ramp(t, HANG.to));
}
/** 0 in moving water, 1 in the hang. */
export const stillnessAt = (t: number) =>
  smooth(HANG.from - 0.2, HANG.from + 0.1, t) * (1 - smooth(HANG.to - 0.05, HANG.to + 0.25, t));

// ---- The water ------------------------------------------------------------------------------------

/** The water's depth (oceanWorld.ts): 1 the bottom of the page, 0 the surface. */
export const depthAt = track([0, 1], [0.35, 0.995], [1, 0.74], [2, 0.5], [2.7, 0.22], [3.1, 0.06], [3.6, 0]);

/** Where the surface lies above the top of the cover (px): it is just out of sight there. */
const WATERLINE = -90;
/** How far the glyph lattice still is from where it will rest on the cover, in screen heights: first
 *  the surface comes down past the camera (negative: it stands below the top of the screen). */
const APPROACH = track([1.9, 2.6], [2.5, 1.0], [2.85, 0.32], [3.1, 0], [3.3, -0.46], [3.5, -0.68], [3.9, -0.705], [4.3, -0.7], [4.8, -0.68], [5.05, -0.56], [5.3, -0.3], [5.6, 0]);
const settle = (t: number) => smooth5(5.55, LENGTH, t);
const DEPARTURE = track([0, 1], [0.35, 0.997], [0.7, 0.93], [1.15, 0.62], [1.9, 0]);
/** Where the glyph lattice stands (px, as a scroll position), `from` the scroll the film began at. */
export function latticeAt(t: number, v: View, from: number): number {
  const near = APPROACH(Math.max(1.9, t)) * v.height + WATERLINE * (1 - settle(t));
  return near + Math.max(0, from - near) * DEPARTURE(t);
}
/** Where the surface stands on the screen (px from its top; negative above it). */
export const surfaceLine = (t: number, v: View) => (t < 1.9 ? -APPROACH(1.9) * v.height : WATERLINE - latticeAt(t, v, 0));
/** The water runs past too fast for its texture to be seen, 0 … 1. */
export function blurAt(t: number, v: View, from: number): number {
  const h = 0.02;
  const speed = Math.abs(latticeAt(t + h, v, from) - latticeAt(t - h, v, from)) / (2 * h);
  const r = speed / 2600;
  return (r * r) / (1 + r * r);
}

const windowHalf = track([2.5, 0], [2.7, 0.1], [2.9, 0.25], [3.1, 0.6], [3.35, 1.5]);
const shafts = track([1.85, 0], [2.3, 1], [2.95, 1], [3.2, 0]);
const SURFACE: SeaSurface = { line: 0, window: 0, x: 0, y: 0, swell: 0, bulge: 0, shafts: 0 };
/** The surface for the ocean's shader; null while it is far above. One object, refilled. */
export function surfaceAt(t: number, v: View): SeaSurface | null {
  if (t < 1.85 || t > LENGTH - 0.1) return null;
  const s = SURFACE, narrow = isNarrow(v);
  s.line = surfaceLine(t, v);
  s.window = t < 3.45 ? windowHalf(t) * (narrow ? 1.5 : 1) * v.width : 0;
  s.x = (narrow ? 0.55 : 0.635) * v.width;
  s.y = mix(0.24, -0.1, smooth(2.85, 3.3, t)) * v.height;
  s.swell = (narrow ? 9 : 14) * smooth(2.9, 3.3, t);
  // The water heaves up round the body as it comes, sags as it hangs, and is driven down where it falls
  s.bulge = v.height * (0.1 * smooth(2.95, 3.25, t) * (1 - smooth(3.35, 3.75, t)) + 0.022 * smooth(3.5, 3.8, t) * (1 - smooth(4.3, 4.6, t)) - 0.05 * smooth(IMPACT_AT - 0.05, IMPACT_AT + 0.12, t) * (1 - smooth(IMPACT_AT + 0.2, IMPACT_AT + 0.6, t)));
  s.shafts = shafts(t);
  return s;
}

/** How far into the water a point is (px), as the ocean's shader has it (`under`, asciiOcean.ts): keep the two alike. */
function under(x: number, y: number, k: number, s: SeaSurface): number {
  const away = x - s.x;
  const line = s.line + s.swell * (0.62 * Math.sin(x * 0.0102 + k * 1.1) + 0.28 * Math.sin(x * 0.0231 - k * 1.7) + 0.1 * Math.sin(x * 0.061 + k * 2.6))
    - s.bulge * Math.exp((-away * away) / 23000);
  const d = y - line;
  if (!(s.window > 0)) return d;
  const qy = (y - s.y) / 0.34, far = Math.hypot(away, qy), a = Math.atan2(qy, away);
  const rim = s.window * (1 + 0.022 * Math.sin(a * 5 + k * 1.9) + 0.013 * Math.sin(a * 11 - k * 2.7));
  const e = (far - rim) * mix(1, 0.34, Math.abs(qy) / Math.max(far, 1));
  const h = clamp01(0.5 + (0.5 * (e - d)) / 46);
  return mix(e, d, h) - 46 * h * (1 - h);
}
/** Where the water's edge stands at `x` (px). */
export function edgeAt(x: number, t: number, v: View): number {
  const s = surfaceAt(t, v), k = livedAt(t);
  if (!s) return -1e4;
  if (!(s.window > 0)) return -under(x, 0, k, s);
  let air = Math.min(s.line - 60, s.y), water = v.height * 1.6;
  for (let i = 0; i < 12; i++) { const y = (air + water) / 2; if (under(x, y, k, s) < 0) air = y; else water = y; }
  return water;
}

// ---- The whale ------------------------------------------------------------------------------------

/** The whale's middle on screen (fractions), its length (screen heights), how far its nose points above
 *  the horizontal, to the left (degrees), how far away from the camera, and its roll (radians). */
interface Course { x: (t: number) => number; y: (t: number) => number; length: (t: number) => number; nose: (t: number) => number; away: (t: number) => number; roll: (t: number) => number }
const WIDE = (end: End): Course => ({
  x: track([0, 1.05], [0.5, 1], [1, 0.86], [1.5, 0.79], [2, 0.76], [2.4, 0.7], [2.8, 0.65], [3.1, 0.64], [3.5, 0.65], [4.3, 0.642], [4.75, 0.7], [5.25, 0.86], [LENGTH, end.x]),
  y: track([0, 0.66], [0.5, 1.4], [0.95, 2.2], [1.4, 1.2], [1.7, 0.62], [2, 0.24], [2.35, 0.24], [2.8, 0.42], [3.1, 0.47], [3.5, 0.545], [3.9, 0.527], [4.3, 0.55], [4.62, 0.7], [5, 0.86], [5.4, 0.75], [LENGTH, end.y]),
  length: track([0, 2.08], [1, 2.2], [1.6, 2.15], [2, 1.75], [2.4, 1.02], [2.8, 0.74], [3.1, 0.78], [3.5, 0.93], [4.3, 0.95], [4.75, 0.97], [LENGTH, end.length]),
  nose: track([0, 38], [0.4, 46], [1, 74], [1.5, 79], [2.1, 80], [2.8, 82], [3.1, 78], [3.5, 63], [3.9, 57], [4.3, 47], [4.62, 14], [4.95, -14], [5.4, -28], [LENGTH, end.nose]),
  away: track([0, 0], [1, 0.04], [1.6, 0.1], [2.2, 0.5], [2.8, 0.62], [3.15, 0.3], [3.5, 0.02], [4.3, -0.08], [4.8, 0.02], [LENGTH, -0.16]),
  roll: track([0, 0], [1.6, 0.06], [2.2, 0.1], [2.8, 0.1], [3.15, 0.5], [3.5, 0.72], [4.3, 0.92], [4.75, 0.7], [5.3, 0.16], [LENGTH, 0])
});
const NARROW = (end: End): Course => ({
  x: track([0, 1.1], [0.5, 1], [1, 0.84], [1.5, 0.74], [2, 0.68], [2.4, 0.6], [2.8, 0.56], [3.1, 0.55], [3.5, 0.55], [3.9, 0.53], [4.3, 0.55], [4.75, 0.62], [5.25, 0.8], [LENGTH, end.x]),
  y: track([0, 0.82], [0.5, 1.3], [0.95, 1.8], [1.4, 1.05], [1.7, 0.6], [2, 0.26], [2.35, 0.27], [2.8, 0.44], [3.1, 0.49], [3.5, 0.56], [3.9, 0.545], [4.3, 0.565], [4.62, 0.7], [5, 0.87], [5.4, 0.82], [LENGTH, end.y]),
  length: track([0, 1], [1, 1.45], [1.6, 1.45], [2, 1.2], [2.4, 0.8], [2.8, 0.58], [3.1, 0.6], [3.5, 0.68], [4.3, 0.69], [4.75, 0.68], [LENGTH, end.length]),
  nose: track([0, 58], [0.4, 60], [1, 78], [1.5, 82], [2.1, 83], [2.8, 86], [3.1, 86], [3.5, 80], [3.9, 74], [4.3, 62], [4.62, 24], [4.95, -4], [5.4, -12], [LENGTH, end.nose]),
  away: track([0, 0], [1, 0.04], [1.6, 0.1], [2.2, 0.5], [2.8, 0.62], [3.15, 0.3], [3.5, 0.02], [4.3, -0.08], [4.8, 0.02], [LENGTH, -0.16]),
  roll: track([0, 0], [1.6, 0.06], [2.2, 0.1], [2.8, 0.1], [3.15, 0.5], [3.5, 0.8], [4.3, 1.0], [4.75, 0.7], [5.3, 0.16], [LENGTH, 0])
});
/** Where the course ends: the near whale as the cover holds it (whaleEye.ts), its eye in its place. */
interface End { x: number; y: number; length: number; nose: number }
let course: { width: number; height: number; is: Course } | null = null;
function courseFor(v: View): Course {
  if (course?.width === v.width && course.height === v.height) return course.is;
  const held = eyePortrait('cover', v.width, v.height), toMiddle = 0.2 * held.length;
  const end: End = {
    x: held.x + (toMiddle * Math.cos(held.rise)) / v.width,
    y: held.y + (toMiddle * Math.sin(held.rise)) / v.height,
    length: held.length / v.height,
    nose: (held.rise * 180) / Math.PI
  };
  course = { width: v.width, height: v.height, is: (isNarrow(v) ? NARROW : WIDE)(end) };
  return course.is;
}
/** Body lengths swum: one great stroke to leave, four to climb, then the momentum carries it. */
const swum = track([0, 0], [0.3, 0.05], [1, 0.62], [2, 1.75], [3, 3.0], [3.45, 3.32], [4.3, 3.47], [4.8, 3.62], [LENGTH, 3.95]);
const effort = track([0, 0.4], [0.5, 1.35], [2.9, 1.3], [3.4, 0.7], [3.7, 0.2], [4.4, 0.25], [5, 0.5], [LENGTH, 0.5]);
/** The back arched as it leaves the water, and rounded as it falls. */
const arch = track([0, 0], [0.5, 0.25], [1.2, 0.05], [2.9, 0.1], [3.35, 0.42], [3.9, 0.62], [4.3, 0.36], [4.75, -0.3], [5.3, -0.05], [LENGTH, 0]);
/** The flippers thrown open. */
const spread = track([3.05, 0], [3.5, 0.75], [4.0, 1], [4.4, 0.9], [4.8, 0.2], [5.2, 0]);

/** The pose itself, before the live animal is eased into it. */
function choreographed(t: number, v: View): PassageWhalePose {
  const cam = ambientCamera(v.width, v.height), c = courseFor(v);
  const at = (x: number): V3 => {
    const length = c.length(x) * v.height;
    return [(c.x(x) - 0.5) * v.width / length, (0.5 - c.y(x)) * v.height / length, cam.z * (1 - cam.px / length)];
  };
  const position = at(t);
  const nose = (c.nose(t) * Math.PI) / 180, away = c.away(t);
  const cn = Math.cos(nose), sn = Math.sin(nose), ca = Math.cos(away), sa = Math.sin(away);
  const fwd: V3 = [-cn * ca, sn * ca, -sa], up: V3 = [sn, cn, 0];
  const roll = c.roll(t), lived = livedAt(t), swim = swum(t), climb = arch(t), open = spread(t);
  let articulation = articulate({ distance: swim, effort: effort(t), powerStroke: WHALE_RIG.powerStroke, climb, bank: roll * 0.4, phase: WHALE_RIG.phase[0], stride: WHALE_RIG.stride[0] });
  articulation = scull(articulation, 0, lived * 2.2, 0.35 + 0.65 * open);
  if (open > 0) {
    const fin = (f: Articulation['flipperL'], up1: number, back: number) => ({ sweep: f.sweep - back * open, dihedral: f.dihedral + up1 * open, twist: f.twist - 0.25 * open });
    articulation = { ...articulation, flipperL: fin(articulation.flipperL, 0.62, 0.5), flipperR: fin(articulation.flipperR, 0.95, 0.35) };
  }
  const h = 0.02;
  // Its own swimming, as the free swim will carry it on (the camera's part of the motion is not its own)
  const speed = clamp((swum(t + h) - swum(t - h)) / (2 * h), 0.1, 0.34);
  return { visible: true, position, quaternion: orientWhale(fwd, up, roll), scale: WHALE_RIG.scale[0], bank: roll, articulation, fwd, up, speed, swim, bend: [0, climb] };
}

/** The far whale is left behind at the start, and is swimming in from beyond the frame at the end. */
function companion(t: number, seconds: number, v: View): PassageWhalePose {
  const cam = ambientCamera(v.width, v.height), narrow = isNarrow(v);
  const arriving = t > 4;
  const u = clamp01((t - 4.9) / (LENGTH - 4.9));
  const length = (arriving ? (narrow ? 0.4 : 0.52) : 0.62) * v.height;
  const x = arriving ? (narrow ? -0.62 : -0.24) + 0.07 * u : 0.5, y = arriving ? 0.2 + 0.02 * u : 1.7;
  const position: V3 = [((x - 0.5) * v.width) / length, ((0.5 - y) * v.height) / length, cam.z * (1 - cam.px * WHALE_RIG.scale[1] / length)];
  const fwd = vNorm([1, -0.12, 0.1]), up: V3 = [0, 1, 0];
  const swim = seconds * 0.12;
  const articulation = articulate({ distance: swim, effort: 0.5, powerStroke: WHALE_RIG.powerStroke, phase: WHALE_RIG.phase[1], stride: WHALE_RIG.stride[1] });
  // Perspective is already in `length`: a body of scale 0.9 looks that much shorter at the same place
  const k = WHALE_RIG.scale[1];
  return { visible: t < 0.9 || t > 4.9, position: [position[0] * k, position[1] * k, position[2]], quaternion: orientWhale(fwd, up, 0), scale: k, bank: 0, articulation, fwd, up, speed: 0.14, swim, bend: [0, 0] };
}

const FROM_LIVE = (t: number) => smooth5(0.05, 0.95, t);
/** How much of the whales is the film's: their free swim takes them back at the end. */
export const blendAt = (t: number) => 1 - smooth5(LENGTH - 0.55, LENGTH, t);

/** Both whales at film second `t`; `start` is how the live animals were when it began. */
export function whalesAt(t: number, seconds: number, v: View, start: readonly StartPose[] | null): PassageSample {
  const whales = [choreographed(t, v), companion(t, seconds, v)] as [PassageWhalePose, PassageWhalePose];
  const w = FROM_LIVE(t);
  if (start && w < 1) {
    for (let i = 0; i < 2; i++) {
      const a = start[i], b = whales[i];
      if (!a) continue;
      whales[i] = {
        ...b,
        // Interpolated as it is seen: across the screen and in apparent length, not in depth
        ...seenBetween(a, b, w, v),
        quaternion: qSlerp(a.quaternion, b.quaternion, w),
        articulation: blendArticulation(a.articulation, b.articulation, smooth(0, 0.35, t))
      };
    }
  }
  return { p: t / LENGTH, stillness: stillnessAt(t), blend: blendAt(t), globalOpacity: 1, whales };
}
function seenBetween(a: StartPose, b: PassageWhalePose, w: number, v: View): { position: V3; scale: number } {
  const z = ambientCamera(v.width, v.height).z;
  const seen = (p: V3) => 1 / Math.max(0.2, z - p[2]);
  const ka = seen(a.position), kb = seen(b.position);
  const scale = mix(a.scale, b.scale, w);
  const size = Math.exp(mix(Math.log(a.scale * ka), Math.log(b.scale * kb), w)), k = size / scale;
  return { scale, position: [mix(a.position[0] * ka, b.position[0] * kb, w) / k, mix(a.position[1] * ka, b.position[1] * kb, w) / k, z - 1 / k] };
}

/** A point of the whale's body on the screen (px): node 0 the snout … 47 the notch of the flukes. */
export function bodyOnScreen(pose: PassageWhalePose, v: View, out: Float32Array): Float32Array {
  const cam = ambientCamera(v.width, v.height), f = skinFrames(pose.articulation);
  for (let n = 0; n < 48; n++) {
    const p = qRotate(pose.quaternion, [f.p[n * 4] * pose.scale, f.p[n * 4 + 1] * pose.scale, f.p[n * 4 + 2] * pose.scale]);
    const k = (cam.z * cam.px) / Math.max(0.2, cam.z - p[2] - pose.position[2]) / 1;
    out[n * 3] = v.width / 2 + (p[0] + pose.position[0]) * k;
    out[n * 3 + 1] = v.height / 2 - (p[1] + pose.position[1]) * k;
    out[n * 3 + 2] = k;
  }
  return out;
}

// ---- How the whale is drawn -----------------------------------------------------------------------

/** Half the eye's width in the hang: a little larger than life, to be found at a glance. */
export const HANG_EYE = 0.07;
/** The open-water bed of characters the climb is made through (asciiOcean.ts); the cover has none. */
export const bedAt = (t: number) => 0.8 * smooth(0.2, 0.9, t) * (1 - smooth(5.1, 5.9, t));
/** Where the page's ink turns over, in depth (abyssPalette.ts flips at abyss 0.54). */
const FLIP_DEPTH = 0.455;
export const whaleLook = {
  /** It is all but lost in the water where the ink turns over: light on dark above, dark on light below. */
  opacity: (t: number) => 1 - 0.88 * Math.exp(-(((depthAt(t) - FLIP_DEPTH) / 0.026) ** 2)),
  /** Against the light it loses its modelling and is a shape. */
  farFade: (t: number) => mix(0.5, 0.12, smooth(2.6, 3.2, t)),
  iris: (t: number) => 0.5 + 1.5 * smooth(3.2, 3.5, t) * (1 - smooth(4.4, 4.8, t)),
  eye: (t: number) => mix(0, 1, smooth(3.1, 3.4, t) * (1 - smooth(4.5, 4.9, t))),
  /** The gaze lifts before anything else moves. */
  up: (t: number) => smooth(0.02, 0.24, t) * (1 - smooth(2.9, 3.4, t))
};

// ---- The page around it ---------------------------------------------------------------------------

export const pageAt = {
  /** Contact's copy: how far it has decoded back into the water, and its opacity. */
  scramble: (t: number) => clamp01(t / 0.34),
  copy: (t: number) => 1 - smooth(0.1, 0.42, t),
  /** The menu and the depth gauge. */
  chrome: (t: number) => 1 - smooth(0.15, 0.4, t) * (1 - smooth(5.4, 5.9, t)),
  /** The cover's one line of type, letter `i` of `n`. */
  letter: (t: number, i: number, n: number) => smooth(0, 0.34, t - TITLE_AT - 0.42 * (i / Math.max(1, n - 1))),
  cue: (t: number) => smooth(5.7, LENGTH, t)
};

// ---- What the water throws up ---------------------------------------------------------------------

/** One mark: x, y (px), its character's size (px), opacity, the character, and its tone (0 the water's
 *  ink, 1 the pale of broken water). */
export const MARK = 6;
export const MAX_MARKS = 1500;
/** The characters of the film, in the renderer's own set (whale3dRenderer.ts, ATLAS_CHARS). */
export const FILM_GLYPHS = "|:.'^*o~-_,`";
const G = Object.fromEntries([...FILM_GLYPHS].map((c, i) => [c, i])) as Record<string, number>;
const RUN = [G['|'], G['|'], G[':'], G[':'], G['.']];

export interface Marks { data: Float32Array; count: number }
/** Every mark is one cell of the whales' own engraving, so it is as sharp as they are (px). */
export const CELL = 10;
export const newMarks = (): Marks => ({ data: new Float32Array(MAX_MARKS * MARK), count: 0 });
const put = (m: Marks, x: number, y: number, size: number, alpha: number, glyph: number, tone: number) => {
  if (alpha < 0.02 || m.count >= MAX_MARKS || !Number.isFinite(x + y)) return;
  const k = m.count++ * MARK, d = m.data;
  d[k] = x; d[k + 1] = y; d[k + 2] = size; d[k + 3] = Math.min(1, alpha); d[k + 4] = glyph; d[k + 5] = tone;
};

/** Water leaving the body: where each drop let go, worked out once for a screen size. */
export interface Shed { x: Float32Array; y: Float32Array; at: Float32Array; count: number }
export function shedFrom(v: View): Shed {
  const count = isNarrow(v) ? 60 : 110;
  const shed: Shed = { x: new Float32Array(count), y: new Float32Array(count), at: new Float32Array(count), count };
  const steps = 16, body = new Float32Array(48 * 3), first = 3.2, last = 4.05, cam = ambientCamera(v.width, v.height);
  for (let s = 0; s < steps; s++) {
    const t = first + ((last - first) * s) / (steps - 1), pose = choreographed(t, v), frames = skinFrames(pose.articulation);
    bodyOnScreen(pose, v, body);
    const nx = body[45 * 3] - body[0], ny = body[45 * 3 + 1] - body[1], along = Math.hypot(nx, ny) || 1;
    for (let i = s; i < count; i += steps) {
      shed.at[i] = t + hash(i, 1) * 0.07;
      if (hash(i, 4) < 0.4) {
        // Off the trailing edge of an open flipper
        const p = onFlipper(frames, pose, hash(i, 5) < 0.62, 0.25 + 0.75 * hash(i, 6)), k = (cam.z * cam.px) / Math.max(0.2, cam.z - p[2]);
        shed.x[i] = v.width / 2 + p[0] * k;
        shed.y[i] = v.height / 2 - p[1] * k + 6;
      } else {
        // Off the lower edge of the body: across it from the spine, on the side the water runs to
        const n = Math.floor(2 + hash(i, 2) * 26), girth = halfWidthAt(n / 47) * body[n * 3 + 2] * 1.02;
        shed.x[i] = body[n * 3] - (ny / along) * girth;
        shed.y[i] = body[n * 3 + 1] + (nx / along) * girth;
      }
    }
  }
  return shed;
}
/** A point along a flipper, 0 its root … 1 its tip, in the world. */
function onFlipper(f: SkinnedFrames, pose: PassageWhalePose, left: boolean, u: number): V3 {
  const n = Math.round(FLIPPER_ROOT_S * 47), side = left ? -1 : 1;
  const reach = qRotate(left ? f.flipL : f.flipR, [side * 0.31 * u, 0, 0]);
  const local = qRotate([f.q[n * 4], f.q[n * 4 + 1], f.q[n * 4 + 2], f.q[n * 4 + 3]], [side * FLIPPER_PIVOT_R[0] + reach[0], FLIPPER_PIVOT_R[1] + reach[1], reach[2]]);
  const p = qRotate(pose.quaternion, [(f.p[n * 4] + local[0]) * pose.scale, (f.p[n * 4 + 1] + local[1]) * pose.scale, (f.p[n * 4 + 2] + local[2]) * pose.scale]);
  return [p[0] + pose.position[0], p[1] + pose.position[1], p[2] + pose.position[2]];
}

/** Everything the film draws in characters of its own at second `t`, into `m`. */
export function marksAt(t: number, v: View, shed: Shed, m: Marks): Marks {
  m.count = 0;
  const narrow = isNarrow(v), lived = livedAt(t), line = surfaceLine(t, v);
  if (t > 0.3 && t < 3.2) streaks(t, v, narrow, m);
  if (t > 3.02 && t < 5.3) {
    skirt(t, v, narrow, lived, m);
    drops(t, v, lived, shed, m);
  }
  if (t > IMPACT_AT - 0.1) crown(t, v, narrow, line, m);
  if (t > IMPACT_AT + 0.1) bubbles(t, v, narrow, m);
  return m;
}

/** The small lives of the water, drawn out into lines by the speed of the climb. */
const climbed = track([0.3, 0], [0.7, 0.35], [1.2, 1.5], [2, 3.7], [2.7, 5.2], [3.2, 5.9]);
function streaks(t: number, v: View, narrow: boolean, m: Marks) {
  const count = narrow ? 40 : 120, size = CELL, h = 0.03;
  const speed = (climbed(t + h) - climbed(t - h)) / (2 * h);
  const shown = smooth(0.35, 0.8, t) * (1 - smooth(2.75, 3.1, t));
  for (let i = 0; i < count; i++) {
    const near = 0.45 + 1.1 * hash(i, 11) ** 2, span = v.height * 1.5;
    const x = (hash(i, 12) * 1.04 - 0.02) * v.width;
    const y = ((((hash(i, 13) + climbed(t) * near * 0.62) % 1) + 1) % 1) * span - v.height * 0.25;
    const cells = Math.round(clamp(1 + speed * near * 2.1 * (0.6 + 0.8 * hash(i, 14)), 1, 9));
    const light = shown * (0.16 + 0.5 * hash(i, 15) ** 1.6) * (0.6 + 0.4 * near);
    for (let c = 0; c < cells; c++) {
      // The head of the line is brightest and its tail thins out upward, the way it came
      const u = cells > 1 ? c / (cells - 1) : 0;
      put(m, x, y - c * size, size, light * (1 - 0.8 * u), RUN[Math.min(4, Math.floor(u * 4.99))], 1);
    }
  }
}

/** Where the body goes through the surface (px), kept a little behind it as water is. */
const THROUGH = [
  track([3, 0.635], [3.5, 0.69], [4.3, 0.71], [4.62, 0.68], [5, 0.7]),
  track([3, 0.55], [3.5, 0.6], [4.3, 0.62], [4.62, 0.6], [5, 0.62])
];
export const throughX = (t: number, v: View) => THROUGH[isNarrow(v) ? 1 : 0](t) * v.width;

/** The broken water round the body where it stands in the surface. */
function skirt(t: number, v: View, narrow: boolean, lived: number, m: Marks) {
  const shown = smooth(3.05, 3.25, t) * (1 - smooth(4.6, 4.95, t));
  if (!shown) return;
  const count = narrow ? 90 : 190, reach = (narrow ? 0.3 : 0.17) * v.width, cx = throughX(t, v);
  const heave = smooth(3.05, 3.3, t) * (1 - smooth(3.3, 3.75, t));
  for (let i = 0; i < count; i++) {
    const side = hash(i, 21) * 2 - 1, out = Math.sign(side) * Math.abs(side) ** 1.5;
    const churn = Math.sin(lived * (3 + 3 * hash(i, 22)) + i * 2.4);
    const up = (0.15 + 0.85 * hash(i, 23) ** 2) * (1 - out * out) * (16 + 92 * heave) * (narrow ? 0.8 : 1);
    const x = cx + out * reach * (0.75 + 0.35 * smooth(3.1, 4.2, t));
    put(m, x, edgeAt(x, t, v) - up + 7 * churn + 4, CELL,
      shown * (0.9 - 0.55 * Math.abs(out)) * (0.6 + 0.4 * hash(i, 24)), [G['~'], G['*'], G['o'], G['.'], G["'"], G['~']][i % 6], hash(i, 25) < 0.35 ? 0.75 : 0);
  }
}

/** Water running off it, straight down: the only thing in the hang that shows which way is up. */
function drops(t: number, v: View, lived: number, shed: Shed, m: Marks) {
  const size = CELL, g = v.height * 1.15;
  const shown = 0.95 * (1 - smooth(4.18, 4.42, t));
  if (!shown) return;
  for (let i = 0; i < shed.count; i++) {
    const age = lived - livedAt(shed.at[i]);
    if (age <= 0) continue;
    const fell = 0.06 * v.height * age + 0.5 * g * age * age * 4, y = shed.y[i] + fell;
    if (y > edgeAt(shed.x[i], t, v)) continue;
    const cells = Math.min(6, 1 + Math.floor(fell / (size * 2.2)) + (i % 2));
    for (let c = 0; c < cells; c++) {
      const u = c / Math.max(1, cells - 1), yc = y - c * size;
      if (yc < shed.y[i] - size) break;
      put(m, shed.x[i], yc, size, (1 - 0.72 * u) * smooth(0, 0.05, age) * shown, c === 0 ? G["'"] : RUN[Math.min(4, Math.floor(u * 4.99))], 0);
    }
  }
}

export const CROWN = { spikes: 16, wide: [540, 270] as [number, number], narrow: [300, 190] as [number, number], marks: [620, 260] as [number, number] };
/** How high a drop stands at `age` seconds, thrown to reach `reach`: up fast, down slowly. */
export function thrown(age: number, reach: number): number {
  const rise = 0.27 * Math.sqrt(Math.max(1e-3, reach)), g = (2 * reach) / (rise * rise);
  return age <= rise ? (g * rise * age) - 0.5 * g * age * age : reach - 0.5 * (0.3 * g) * (age - rise) ** 2;
}
/** The crown: a ring of water driven up in sixteen points where the whale fell. */
function crown(t: number, v: View, narrow: boolean, line: number, m: Marks) {
  const [w, h] = narrow ? CROWN.narrow : CROWN.wide, count = CROWN.marks[narrow ? 1 : 0];
  const cx = throughX(IMPACT_AT, v), since = t - IMPACT_AT, stood = surfaceLine(IMPACT_AT, v);
  if (since > 1) return;
  // The splash is near the camera: it is left behind by less than the surface is
  const base = stood + (line - stood) * 0.5;
  for (let i = 0; i < count; i++) {
    const spike = i % CROWN.spikes, sheet = i % 5 === 0;
    const a = (2 * Math.PI * (spike + 0.5 * hash(spike, 30) + (sheet ? hash(i, 31) : 0))) / CROWN.spikes, far = Math.sin(a) < 0;
    // Each point is a jet: a broad foot, a thin neck, a tip that breaks into drops
    const u = sheet ? 0.32 * hash(i, 32) : hash(i, 32), age = since - 0.03 * hash(spike, 33) - 0.02 * hash(i, 33);
    if (age <= 0) continue;
    const tall = (0.62 + 0.38 * hash(spike, 34)) * (far ? 0.86 : 1), up = thrown(age, Math.max(0.02, u * tall)) * h;
    const lean = 0.62 + 0.2 * (1 - Math.exp(-age * 6)) + 0.3 * u * Math.min(1, age * 2.2);
    const loose = (sheet ? 10 : 4 + 15 * (1 - u) ** 2) + 40 * Math.max(0, age - 0.3) * (0.3 + u);
    const x = cx + Math.cos(a) * (w / 2) * lean + (hash(i, 35) - 0.5) * loose, y = base + Math.sin(a) * (w / 2) * lean * 0.24 - up;
    const gone = up < 0 ? clamp01(-up / (h * 0.5)) : 0;
    const glyph = age > 0.42 ? [G["'"], G['.'], G['o'], G[':']][i % 4] : u > 0.85 ? [G["'"], G['^'], G["'"]][i % 3] : u > 0.4 ? [G['|'], G['*'], G[':'], G['|']][i % 4] : [G['*'], G['o'], G['*'], G['~']][i % 4];
    put(m, x, y, CELL, smooth(0, 0.04, age) * (1 - gone) * (1 - smooth(0.62, 0.98, since)) * (far ? 0.6 : 1), glyph, i % 7 === 0 ? 0.8 : 0);
  }
}

/** The air it took down with it, going back up. */
function bubbles(t: number, v: View, narrow: boolean, m: Marks) {
  const count = narrow ? 12 : 26, cx = throughX(IMPACT_AT, v);
  for (let i = 0; i < count; i++) {
    const age = t - IMPACT_AT - 0.1 - 0.5 * hash(i, 41);
    if (age <= 0) continue;
    const x = cx + (hash(i, 42) - 0.5) * (narrow ? 0.5 : 0.3) * v.width + 7 * Math.sin(age * 7 + i);
    const y = v.height * (0.98 - 0.12 * hash(i, 43)) - age * v.height * (0.28 + 0.3 * hash(i, 44));
    put(m, x, y, CELL, 0.6 * smooth(0, 0.12, age) * (1 - smooth(0.5, 0.95, age)) * (1 - smooth(LENGTH - 0.3, LENGTH, t)), i % 3 ? G['.'] : G['o'], i % 2 ? 0.8 : 0);
  }
}
