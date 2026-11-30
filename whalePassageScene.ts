/**
 * THE WHALE PASSAGE — pure, deterministic underwater encounter choreography over p ∈ [0, 1].
 *
 * Stages a deep-water emergence and two-whale depth-separated crossing in the open water
 * between Profile (#introduction) and Experience (#experience):
 *   0.00..0.18  The Hush        — ocean stillness ramps 0 → 1 as ambient drift settles
 *   0.12..0.52  Near Emergence  — Whale 0 (scale 1.0) emerges from deep -Z into foreground
 *   0.28..0.86  Scale Crossing  — Whale 1 (scale 0.9) crosses on a deep far plane (z_0 - z_1 >= 2.2)
 *   0.82..1.00  Handoff         — passageBlend eases 1 → 0 into live TravelState
 */
import { ambientCamera, type AmbientCamera } from './ambientWhaleScene.ts';
import { type V3 } from './whale3dAnatomy.ts';
import {
  articulate,
  orientWhale,
  qRotate,
  vDot,
  vLen,
  vNorm,
  vScale,
  vSub,
  X_AXIS,
  Y_AXIS,
  type Articulation,
  type Quat
} from './whale3dPose.ts';
import { WHALE_RIG, beatBody } from './whaleRig.ts';

/** Total playhead duration in magneticCV=1 (4.8–5.4s target). */
export const WHALE_PASSAGE_DURATION_MS = 5100;
/** Smooth reversal duration if the visitor scrolls up mid-passage. */
export const WHALE_PASSAGE_RETURN_MS = 2800;
/** Calm composed frame sampled under prefers-reduced-motion: reduce. */
export const WHALE_PASSAGE_STATIC_P = 0.54;

export interface PassageWhalePose {
  readonly visible: boolean;
  readonly position: V3;
  readonly quaternion: Quat;
  readonly scale: number;
  readonly bank: number;
  readonly articulation: Articulation;
  readonly fwd: V3;
  readonly up: V3;
  readonly speed: number;
  readonly swim: number;
  readonly bend: [number, number];
}

export interface PassageSample {
  readonly p: number;
  readonly stillness: number;
  readonly blend: number;
  readonly globalOpacity: number;
  readonly whales: readonly [PassageWhalePose, PassageWhalePose];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const clamp01 = (x: number) => clamp(x, 0, 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** C2 quintic smootherstep: continuous position, velocity, and acceleration. */
export function smooth5(x: number): number {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function smoothRange(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return smooth5((p - start) / (end - start));
}

/** Ocean stillness curve over p ∈ [0, 1]: hushes over 0.00..0.18, holds through emergence, eases out by 0.92. */
export function passageStillness(p: number): number {
  const t = clamp01(p);
  return smoothRange(t, 0.00, 0.18) * (1 - smoothRange(t, 0.54, 0.92));
}

/** Blend weight between ambient TravelState (0) and Passage choreography (1). */
export function passageBlendWeight(p: number, mode: 'magnetic' | 'scroll' = 'magnetic'): number {
  const t = clamp01(p);
  const fadeOut = 1 - smoothRange(t, 0.82, 1.00);
  if (mode === 'magnetic') return fadeOut;
  return smoothRange(t, 0.00, 0.08) * fadeOut;
}

/** Portrait vs landscape blend (0 = desktop wide, 1 = portrait phone). */
function narrowFactor(cam: AmbientCamera): number {
  const aspect = cam.halfW / Math.max(0.1, cam.halfH);
  return clamp01((0.92 - aspect) / 0.45);
}

const sigmoid = (x: number, center: number, width: number) => 0.5 + 0.5 * Math.tanh((x - center) / width);

/** Smooth C∞ 3D trajectory for Whale 0 (near, massive, lower-mid) or Whale 1 (far, scale anchor, upper-opposite) at normalized p. */
export function passagePath(i: number, p: number, cam: AmbientCamera): V3 {
  const mobile = narrowFactor(cam);

  if (i === 0) {
    // Whale 0: emerges smoothly from deep right-lower -Z (-3.25 -> -0.08 desktop / -0.34 portrait)
    // and sweeps across the lower-mid foreground with zero awkward viewport clipping.
    const zPeak = mix(-0.08, -0.34, mobile);
    const eIn = sigmoid(p, 0.175, 0.095);
    const eOut = sigmoid(p, 0.92, 0.14);
    const z = -3.25 + (3.25 + zPeak) * eIn - (zPeak + 0.14) * eOut;

    const u0 = (p - 0.10) / 0.85;
    const xAmp = mix(0.56, 0.32, mobile);
    const nx = xAmp * (0.92 - 2.0 * u0) + 0.04 * Math.sin(Math.PI * p);

    const yDipOut = sigmoid(p, 0.94, 0.11);
    const yArc = Math.exp(-(((p - 0.50) / 0.34) ** 2));
    const ny = mix(-0.40, -0.36, mobile) + 0.04 * yArc - 0.24 * yDipOut;

    const perspInv = (cam.z - z) / cam.z;
    return [nx * cam.halfW * perspInv, ny * cam.halfH * perspInv, z];
  }

  // Whale 1: enters strictly off-screen upper-left on deep plane z ≈ -2.96..-2.54 (~0.40–0.46x screen length),
  // holding the upper-opposite ocean band across the crossing window so open water separates the silhouettes.
  const s1z = sigmoid(p, 0.58, 0.20);
  const z = -2.96 + 0.42 * s1z;

  const u1 = (p - 0.25) / 0.56;
  const nx = -1.78 + 2.72 * u1 + 0.05 * Math.sin(Math.PI * p);

  const ny = mix(0.64, 0.54, mobile) + 0.05 * Math.sin(Math.PI * p);

  const perspInv = (cam.z - z) / cam.z;
  return [nx * cam.halfW * perspInv, ny * cam.halfH * perspInv, z];
}

export interface PassageSampleOptions {
  readonly mode?: 'magnetic' | 'scroll';
  readonly reduced?: boolean;
}

/**
 * Sample both whales' full 3D poses, stillness, and blend weights at normalized passage progress p ∈ [0, 1].
 */
export function samplePassageWhales(
  rawP: number,
  seconds: number,
  width: number,
  height: number,
  opts: PassageSampleOptions = {}
): PassageSample {
  const reduced = !!opts.reduced;
  const mode = opts.mode ?? 'magnetic';
  const p = clamp01(reduced ? WHALE_PASSAGE_STATIC_P : rawP);
  const cam = ambientCamera(width, height);
  const stillness = passageStillness(p);
  const blend = reduced ? 1 : passageBlendWeight(p, mode);

  // Fade Whale 0 cleanly out of the abyssal hush (0.08..0.24) so there is zero pop-in.
  // Whale 1 enters strictly off-screen left at p = 0.25 and swims naturally into view.
  const whale0Fade = reduced ? 1 : mode === 'scroll'
    ? (p < 0.08 ? 1 - smoothRange(p, 0.02, 0.08) : smoothRange(p, 0.09, 0.24))
    : smoothRange(p, 0.08, 0.24);

  const dp = 0.015;
  const poses: PassageWhalePose[] = [];

  for (let i = 0; i < 2; i++) {
    const scale = WHALE_RIG.scale[i];
    const pos = passagePath(i, p, cam);
    const before = passagePath(i, p - dp, cam);
    const after = passagePath(i, p + dp, cam);

    // Effective velocity over the ~5.1s passage (units/s)
    const durSec = WHALE_PASSAGE_DURATION_MS / 1000;
    const vel = vScale(vSub(after, before), 1 / (2 * dp * durSec));
    const acc = vScale(
      [after[0] + before[0] - pos[0] * 2, after[1] + before[1] - pos[1] * 2, after[2] + before[2] - pos[2] * 2],
      1 / (dp * dp * durSec * durSec)
    );
    const speed = Math.max(0.04, vLen(vel));
    const fwd = vNorm(vel);
    const level = orientWhale(fwd, Y_AXIS);
    const speed2 = speed * speed + (0.18 * scale) ** 2;
    const turn = clamp((vDot(acc, qRotate(level, X_AXIS)) * scale) / speed2, -WHALE_RIG.maxTurn, WHALE_RIG.maxTurn);
    const climb = clamp((vDot(acc, qRotate(level, Y_AXIS)) * scale) / speed2, -WHALE_RIG.maxClimb, WHALE_RIG.maxClimb);
    const bank = clamp(turn * (i === 0 ? 0.36 : 0.45), -0.42, 0.42);

    const activeTime = reduced ? 0 : seconds;
    const swim = activeTime * (i === 0 ? 0.14 : 0.17) + p * (i === 0 ? 1.15 : 0.92);
    const effort = i === 0
      ? 0.58 + 0.24 * Math.sin(Math.PI * clamp01((p - 0.10) / 0.78))
      : 0.52 + 0.18 * Math.sin(Math.PI * clamp01((p - 0.26) / 0.64));

    const articulation = articulate({
      distance: swim,
      effort,
      powerStroke: WHALE_RIG.powerStroke,
      turn,
      climb,
      bank,
      phase: WHALE_RIG.phase[i],
      stride: WHALE_RIG.stride[i]
    });
    const beat = beatBody(orientWhale(fwd, Y_AXIS, bank), articulation, scale);
    const position: V3 = [pos[0] + beat.offset[0], pos[1] + beat.offset[1], pos[2] + beat.offset[2]];
    const visible = i === 0 ? (reduced || p >= 0.07) : (reduced || p >= 0.25);

    poses.push({
      visible,
      position,
      quaternion: beat.quaternion,
      scale,
      bank,
      articulation,
      fwd,
      up: Y_AXIS,
      speed,
      swim,
      bend: [turn, climb]
    });
  }

  return {
    p,
    stillness,
    blend,
    globalOpacity: whale0Fade,
    whales: [poses[0], poses[1]]
  };
}

export interface PassageRevealState {
  readonly p: number;
  /** Viewport Y dividing Whale 1's upper sweep (left → right) from Whale 0's lower sweep (right → left). */
  readonly splitY: number;
  /** Whale 1 (upper, left → right) reveal front X in viewport px. */
  readonly upperFrontX: number;
  /** Whale 1 (upper) reveal feather width in px. */
  readonly upperFeather: number;
  /** Whale 1 active presence [0..1]. */
  readonly upperPresence: number;
  /** Whale 0 (lower, right → left) reveal front X in viewport px. */
  readonly lowerFrontX: number;
  /** Whale 0 (lower) reveal feather width in px. */
  readonly lowerFeather: number;
  /** Whale 0 active presence [0..1]. */
  readonly lowerPresence: number;
  /** Safety floor [0..1] over late passage guaranteeing 100% crisp settle before p = 1. */
  readonly settleFloor: number;
}

/** Project a 3D world point to viewport pixels using the ambient whale camera. */
function projectPointPx(pt: V3, cam: AmbientCamera, width: number, height: number): [number, number] {
  const d = Math.max(0.2, cam.z - pt[2]);
  const nx = (pt[0] * cam.z) / (d * cam.halfW);
  const ny = (pt[1] * cam.z) / (d * cam.halfH);
  return [(nx + 1) * 0.5 * width, (1 - ny) * 0.5 * height];
}

/**
 * Sample the screen-space text-reveal fronts carried by both swimming whales at passage progress p ∈ [0, 1].
 * Whale 1 (upper) unveils upper copy left → right; Whale 0 (lower, foreground) unveils lower copy right → left.
 */
export function samplePassageReveal(rawP: number, width: number, height: number): PassageRevealState {
  const p = clamp01(rawP);
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const cam = ambientCamera(w, h);
  const sample = samplePassageWhales(p, p * (WHALE_PASSAGE_DURATION_MS / 1000), w, h);

  const w0 = sample.whales[0];
  const w1 = sample.whales[1];
  const fwd0 = qRotate(w0.quaternion, [0, 0, -1]);
  const fwd1 = qRotate(w1.quaternion, [0, 0, -1]);

  const nose0 = projectPointPx(
    [w0.position[0] + fwd0[0] * 0.5 * w0.scale, w0.position[1] + fwd0[1] * 0.5 * w0.scale, w0.position[2] + fwd0[2] * 0.5 * w0.scale],
    cam, w, h
  );
  const mid0 = projectPointPx(w0.position, cam, w, h);
  const nose1 = projectPointPx(
    [w1.position[0] + fwd1[0] * 0.5 * w1.scale, w1.position[1] + fwd1[1] * 0.5 * w1.scale, w1.position[2] + fwd1[2] * 0.5 * w1.scale],
    cam, w, h
  );
  const mid1 = projectPointPx(w1.position, cam, w, h);

  // Split band sits cleanly between Whale 1's upper lane and Whale 0's lower lane.
  const splitY = mix(mid1[1], mid0[1], 0.44);

  // Whale 1 swims left -> right: reveal trails just behind its head/dorsal fin.
  const upperFrontX = mix(nose1[0], mid1[0], 0.35);
  const upperFeather = Math.max(96, w * 0.14);
  const upperPresence = smoothRange(p, 0.24, 0.36);

  // Whale 0 emerges on the right and swims right -> left: reveal trails its shoulder/pectoral zone.
  const lowerFrontX = mix(nose0[0], mid0[0], 0.5) - w * 0.08;
  const lowerFeather = Math.max(110, w * 0.16);
  const lowerPresence = smoothRange(p, 0.20, 0.34);

  // Guarantee every edge word settles cleanly to 1.0 before the passage hands off.
  const settleFloor = smoothRange(p, 0.82, 0.94);

  return {
    p,
    splitY,
    upperFrontX,
    upperFeather,
    upperPresence,
    lowerFrontX,
    lowerFeather,
    lowerPresence,
    settleFloor
  };
}

/**
 * Reveal weight [0..1] for a word at viewport center (x, blockY) during the Whale Passage.
 * Upper-band copy unveils left -> right in Whale 1's wake; lower-band copy unveils right -> left in Whale 0's wake.
 */
export function wordPassageReveal(x: number, blockY: number, reveal: PassageRevealState): number {
  if (reveal.p <= 0.16) return 0;
  let whaleReveal: number;
  if (blockY < reveal.splitY) {
    const t = clamp01((reveal.upperFrontX - x) / reveal.upperFeather + 0.5);
    whaleReveal = smooth5(t) * reveal.upperPresence;
  } else {
    const t = clamp01((x - reveal.lowerFrontX) / reveal.lowerFeather + 0.5);
    whaleReveal = smooth5(t) * reveal.lowerPresence;
  }
  return Math.max(whaleReveal, reveal.settleFloor);
}
