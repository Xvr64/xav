/**
 * HOW A GREETING IS SAID (Languages) — where its syllables fall and how the voice bends in each, as
 * anyone hears it: Bonjour rises, Hello falls, mar-ha-ban is highest in the middle, nǐ hǎo rises and
 * then dips. Drawn by hand, until Xavier's own recordings are there to be measured. Pure.
 */
import { qAxisAngle, qMul, qRotate, vCross, vDot, vLen, vNorm, type Quat } from './whale3dPose.ts';
import type { V3 } from './whale3dAnatomy.ts';

export interface Syllable {
  /** 0 … 1 of the greeting's length. */
  from: number; to: number;
  /** Its pitch (0 low … 1 high) and its loudness (0 … 1), evenly spaced in time. */
  pitch: Float32Array; loud: Float32Array;
}

/** By language (cvData.ts): each syllable's time, and its pitch as it starts, half way and as it ends. */
const SAID: Record<string, readonly (readonly [from: number, to: number, start: number, middle: number, end: number])[]> = {
  fr: [[0, 0.36, 0.42, 0.46, 0.5], [0.43, 1, 0.55, 0.78, 0.66]],
  en: [[0, 0.3, 0.4, 0.43, 0.46], [0.35, 1, 0.82, 0.66, 0.28]],
  es: [[0, 0.46, 0.5, 0.68, 0.72], [0.5, 1, 0.62, 0.5, 0.32]],
  ar: [[0, 0.28, 0.4, 0.5, 0.56], [0.33, 0.6, 0.62, 0.84, 0.7], [0.65, 1, 0.56, 0.34, 0.12]],
  ru: [[0, 0.44, 0.74, 0.72, 0.6], [0.5, 0.74, 0.46, 0.44, 0.4], [0.79, 1, 0.36, 0.28, 0.2]],
  zh: [[0, 0.42, 0.34, 0.5, 0.84], [0.5, 1, 0.44, 0.1, 0.24]]
};
const POINTS = 33;

export function songOf(language: string): Syllable[] {
  return (SAID[language] ?? []).map(([from, to, start, middle, end]) => {
    const pitch = new Float32Array(POINTS), loud = new Float32Array(POINTS);
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      pitch[i] = (1 - t) ** 2 * start + 2 * t * (1 - t) * (2 * middle - (start + end) / 2) + t * t * end;
      loud[i] = Math.sqrt(Math.max(0, Math.sin(Math.PI * t)));
    }
    return { from, to, pitch, loud };
  });
}

/** What is being said at `u` (0 … 1) of the greeting; null in the breath between two syllables. */
export function saidAt(song: readonly Syllable[], u: number): { pitch: number; loud: number } | null {
  for (const s of song) if (u >= s.from && u <= s.to) {
    const i = ((u - s.from) / (s.to - s.from)) * (POINTS - 1), a = Math.floor(i), b = Math.min(POINTS - 1, a + 1), k = i - a;
    return { pitch: s.pitch[a] + (s.pitch[b] - s.pitch[a]) * k, loud: s.loud[a] + (s.loud[b] - s.loud[a]) * k };
  }
  return null;
}

// --- The whales' answer ----------------------------------------------------------------------------

/** The most a listening whale turns from the way it was going (radians): it looks, it does not wheel about. */
export const MOST = 1.5;
/**
 * Turns a whale's nose toward `look`, `amount` of the way (0 … 1). Which side it turns to is kept from
 * one frame to the next (`axis`, the one it last turned about): a whale that swims past the opposite
 * direction would otherwise throw itself round to the other side at once.
 */
export function lookToward(free: Quat, look: V3, amount: number, axis: V3 | null): { quaternion: Quat; axis: V3 } {
  const nose = qRotate(free, [0, 0, -1]), to = vNorm(look);
  let about = vCross(nose, to), angle = Math.atan2(vLen(about), vDot(nose, to));
  about = vLen(about) < 1e-4 ? axis ?? qRotate(free, [0, 1, 0]) : vNorm(about);
  if (axis && vDot(about, axis) < 0 && angle > Math.PI / 2) { about = [-about[0], -about[1], -about[2]]; angle = 2 * Math.PI - angle; }
  return { quaternion: qMul(qAxisAngle(about, Math.min(MOST, angle) * amount), free), axis: about };
}
