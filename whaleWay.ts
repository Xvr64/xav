/**
 * THE WAY ROUND — a whale a moment has borrowed is turned between its own free pose, which goes on
 * changing underneath, and the one it is wanted in. Which way it turns is chosen once.
 */
import type { Quat } from './whale3dPose.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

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
