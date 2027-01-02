/**
 * THE SHIP'S COURSE (Experience) — a hull seen from below, and the line it takes across any screen:
 * slantwise over a wide one, down a tall one. Pure, in CSS px and seconds; shipPassage.ts draws it.
 */
export const PASSAGE = 9;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Course {
  /** Half the hull's length and half its beam. */
  long: number; beam: number;
  /** The direction it goes in. */
  angle: number; cos: number; sin: number;
  /** Where its middle is at the start, and how fast it goes (px a second). */
  x: number; y: number; speed: number;
  tall: boolean;
}

export function courseFor(width: number, height: number): Course {
  const tall = height > width * 1.1;
  const length = tall ? clamp(0.853 * height, 520, 900) : clamp(0.785 * width, 640, 1400);
  const long = length / 2, beam = length * (tall ? 0.08 : 0.068), angle = tall ? 1.93 : 0.36;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  // From just out of sight, past the middle of the screen, until most of its wake has followed it out
  const reach = Math.min(width / 2 / Math.abs(cos), height / 2 / Math.abs(sin)) + long + beam;
  return { long, beam, angle, cos, sin, x: width * (tall ? 0.56 : 0.5) - cos * reach, y: height / 2 - sin * reach, speed: (reach * 2.42) / PASSAGE, tall };
}

/** Half the hull's width at `u` of its length (-1 the stern, 1 the bow): a fine bow, a round stern. */
export const halfBeam = (beam: number, u: number): number =>
  u > 0.48 ? beam * Math.max(0, 1 - ((u - 0.48) / 0.52) ** 1.9) ** 0.8
    : u < -0.8 ? beam * Math.sqrt(Math.max(0, 1 - ((-u - 0.8) / 0.2) ** 2.4)) : beam;

/** How far inside the hull's edge a point is (px, negative outside): `u` along it, `v` px across it. */
export function within(c: Course, u: number, v: number): number {
  const across = Math.abs(v);
  return Math.abs(u) < 1 ? halfBeam(c.beam, u) - across : -Math.hypot((Math.abs(u) - 1) * c.long, Math.max(0, across - c.beam));
}
