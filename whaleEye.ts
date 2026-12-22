/**
 * THE WHALES LOOK BACK. The film opens on an eye, and from the cover on both animals have a living
 * one: it follows the visitor's cursor or finger, blinks, and its pupil tightens near the light.
 * Twice a whale comes to be looked at: on the cover, gliding down through the open water beside
 * the title, and at the end of the descent, beside the address on Contact.
 *
 * Nothing is laid over the animals. The eye is modelled in the whale's own skin (whale3dRenderer.ts)
 * and engraved in the same characters as the rest of it. This file holds what the eyes are doing:
 * how near the whale has come, the lids, the gaze, the pupil, the turn of the head that goes with
 * them, and the light the visitor carries.
 */
export const EYE_PORTRAIT_NARROW = 851;

export type EyeStage = 'cover' | 'contact';
export interface EyePortrait {
  /** Where the eye stands (fractions of the viewport). */
  x: number;
  y: number;
  /** The whale's length, CSS px. */
  length: number;
  /** The way the whale faces, on screen: radians above the horizontal, toward the left. */
  rise: number;
  /** Half the eye's width, in body lengths (larger than life, to be read in characters). */
  half: number;
}

/** The two poses: each in the open water its chapter leaves, on a wide screen and on a phone. */
export function eyePortrait(stage: EyeStage, width: number, height: number): EyePortrait {
  const narrow = width < EYE_PORTRAIT_NARROW;
  if (stage === 'cover') {
    if (narrow) return { x: 0.6, y: 0.76, length: Math.min(1.7 * width, 0.85 * height), rise: -0.3, half: 0.09 };
    return { x: 0.845, y: 0.65, length: Math.min(0.86 * width, 1.42 * height), rise: -0.66, half: 0.07 };
  }
  if (narrow) return { x: 0.735, y: 0.62, length: Math.min(2.15 * width, 1.05 * height), rise: 1.02, half: 0.08 };
  return { x: 0.84, y: 0.385, length: Math.min(1.3 * width, 2.1 * height), rise: 0.66, half: 0.062 };
}

/** Half the eye's width on a whale simply swimming by: near its own size, never too small to read. */
export const swimmingEye = (lengthPx: number) => Math.min(0.07, Math.max(0.042, 26 / Math.max(1, lengthPx)));

/**
 * Which way the pupil goes for something at (dx, dy) px from the eye: a unit disc, along the body
 * (toward the tail +) and across it (toward the back +), whichever way the animal is turned.
 */
export function gazeToward(dx: number, dy: number, reach: number, tail: readonly [number, number], back: readonly [number, number]): [number, number] {
  const x = (dx * tail[0] + dy * tail[1]) / reach, y = (dx * back[0] + dy * back[1]) / reach;
  const r = Math.hypot(x, y);
  const k = r > 1e-6 ? Math.tanh(r * 1.4) / r : 0;
  return [x * k, y * k];
}

/** The pupil's radius (eye units): it tightens as the light comes near, as an eye does. */
export function pupilFor(distance: number, half: number): number {
  const near = Math.exp(-((distance / (half * 2.6)) ** 2));
  return 0.29 - 0.14 * near;
}

interface Box { left: number; top: number; width: number; height: number }
/** How much of the light is let through at (x, y): none on a line of copy, all of it a reach away. */
export function openWater(lines: readonly Box[], x: number, y: number, reach: number): number {
  let d = reach;
  for (const r of lines) d = Math.min(d, Math.hypot(Math.max(r.left - x, 0, x - r.left - r.width), Math.max(r.top - y, 0, y - r.top - r.height)));
  const t = Math.max(0, d / reach - 0.12) / 0.88;
  return t * t * (3 - 2 * t);
}

export interface EyeHost {
  /** The chapter on screen (or being arrived at) where a whale comes to be looked at. */
  stage(): EyeStage | null;
  reduced(): boolean;
}
export interface Lamp { x: number; y: number; amount: number }
export interface EyeState { open: number; gx: number; gy: number; pupil: number; headYaw: number; headPitch: number }

/** The lids of a whale swimming by; it opens them wide when it comes to look. */
const HALF_LID = 0.8;

export function createWhaleEyes(host: EyeHost) {
  // Off its marks slowly and into place slowly: the approach eases twice
  let lead = 0, near = 0, stage: EyeStage = 'cover', started = false;
  let clock = 0, last = 0, dt = 0;
  const eyes = [0, 1].map((i) => ({ open: HALF_LID, gx: -0.3, gy: 0.05, pupil: 0.29, headYaw: 0, headPitch: 0, blinkAt: 2.4 + 2.1 * i }));
  let pointer: { x: number; y: number; at: number; touch: boolean } | null = null;
  const lamp: Lamp = { x: 0, y: 0, amount: 0 };
  let lampSet = false;

  const onPointer = (e: PointerEvent) => { pointer = { x: e.clientX, y: e.clientY, at: performance.now(), touch: e.pointerType !== 'mouse' }; };
  const onOut = (e: PointerEvent) => { if (!e.relatedTarget && e.pointerType === 'mouse') pointer = null; };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  document.addEventListener('pointerout', onOut, { passive: true });
  /** The visitor's light: the cursor, or a finger for a moment after it has left the glass. */
  const present = (now: number) => (pointer && (!pointer.touch || now - pointer.at < 2600) ? pointer : null);
  const ease = (rate: number) => 1 - Math.exp(-dt * rate);

  return {
    /** Advance by real time; returns how far into its portrait the first whale is (0 swimming, 1 there). */
    step(now: number): number {
      dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      const want = host.stage();
      // One portrait is left before the other begins; a page opened on one starts in it
      if (want && (near < 0.02 || !started)) stage = want;
      const settled = want === stage;
      if (host.reduced() || (!started && settled)) lead = near = settled ? 1 : 0;
      started = true;
      if (host.reduced()) { for (const e of eyes) { e.open = 0.9; e.gx = -0.3; e.gy = 0.05; e.headYaw = e.headPitch = 0; } return near; }
      clock += dt;
      lead += ((settled ? 1 : 0) - lead) * ease(settled ? 1.9 : 2.4);
      near += (lead - near) * ease(settled ? 2.6 : 2.4);
      if (near < 0.001 && !settled) near = lead = 0;
      eyes.forEach((e, i) => {
        if (clock > e.blinkAt + 0.2) e.blinkAt = clock + 3.4 + 3.4 * Math.abs(Math.sin(clock * 12.9 + i * 4));
        const blinking = clock > e.blinkAt && clock < e.blinkAt + 0.14;
        e.open += ((blinking ? 0 : i ? HALF_LID : HALF_LID + (1 - HALF_LID) * near) - e.open) * ease(blinking ? 30 : 11);
      });
      return near;
    },
    stage: () => stage,
    /**
     * Turn whale i's eye, at (x, y) CSS px and `half` px wide each side, toward the visitor; the
     * head follows, slower and less. `tail` and `back` are the body's directions on screen (y down);
     * `side` is where the visitor stands from the whale's median plane (its right +).
     */
    look(i: number, x: number, y: number, half: number, tail: readonly [number, number], back: readonly [number, number], side: number, now: number, width: number) {
      if (host.reduced()) return;
      const e = eyes[i], p = present(now);
      // Nobody there: it looks ahead and about, each whale in its own time
      const [tx, ty] = p ? gazeToward(p.x - x, p.y - y, width * 0.24, tail, back)
        : [-0.4 + 0.35 * Math.sin(clock * 0.43 + i * 2), 0.2 * Math.sin(clock * 0.31 + i)];
      e.gx += (tx - e.gx) * ease(7);
      e.gy += (ty - e.gy) * ease(7);
      e.pupil += (pupilFor(Math.hypot(lamp.x - x, lamp.y - y), half) - e.pupil) * ease(3.2);
      // What it looks at behind the eye turns the head toward the visitor's side; above, it lifts
      e.headYaw += (0.11 * side * (0.55 + e.gx) - e.headYaw) * ease(1.1);
      e.headPitch += (0.13 * e.gy - e.headPitch) * ease(1.1);
    },
    /**
     * The light over the whales. In the dark chapters the cursor carries one, and the animal it
     * passes over takes the light on its real relief. On Contact, with no one there, a slow light
     * wanders over the head by itself, so a phone sees it too. It goes out over the copy: behind a
     * line of text the animal stays as quiet as it was.
     */
    light(deep: boolean, x: number, y: number, length: number, reach: number, lines: readonly Box[], now: number): Lamp {
      const still = host.reduced();
      const p = still ? null : present(now);
      const wander = { x: x - length * (0.05 + 0.05 * Math.sin(clock * 0.37)), y: y - length * (0.07 + 0.06 * Math.sin(clock * 0.53)) };
      const to = p ?? (near > 0.02 ? wander : null);
      const strength = !deep || !to ? 0 : (p ? 0.55 + 0.45 * near : 0.8 * near) * openWater(lines, to.x, to.y, reach);
      if (to) {
        const k = lampSet && !still ? ease(9) : 1;
        lamp.x += (to.x - lamp.x) * k;
        lamp.y += (to.y - lamp.y) * k;
        lampSet = true;
      }
      lamp.amount += (strength - lamp.amount) * (still ? 1 : ease(strength < lamp.amount ? 12 : 4));
      if (lamp.amount < 0.004 && strength === 0) { lamp.amount = 0; lampSet = false; }
      return lamp;
    },
    state: (i: number): EyeState => eyes[i],
    destroy() {
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      document.removeEventListener('pointerout', onOut);
    }
  };
}
