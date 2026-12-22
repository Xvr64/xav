/**
 * THE WHALE LOOKS BACK — the end of the descent. The film opened on an eye; at the bottom of the
 * page, on Contact, one of the whales swims up beside the address, opens its own, and follows the
 * visitor's cursor or finger with it. Leave, and it closes the eye and swims on.
 *
 * Nothing is laid over the animal. The eye is modelled in the whale's own skin (whale3dRenderer.ts)
 * and engraved in the same characters as the rest of it. This file holds what the eye is doing: how
 * near the whale has come, its lids, its gaze, its pupil, and the light the visitor carries.
 */
export const EYE_PORTRAIT_NARROW = 851;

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

/** The pose in the open water right of the address; on phones, right of the short lines below it. */
export function eyePortrait(width: number, height: number): EyePortrait {
  if (width < EYE_PORTRAIT_NARROW) return { x: 0.735, y: 0.62, length: Math.min(2.15 * width, 1.05 * height), rise: 1.02, half: 0.08 };
  return { x: 0.84, y: 0.385, length: Math.min(1.3 * width, 2.1 * height), rise: 0.66, half: 0.062 };
}

/** Which way the pupil goes for something at (dx, dy) px from the eye: a unit disc, eye-aligned. */
export function gazeToward(dx: number, dy: number, reach: number, tilt: number): [number, number] {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const x = (dx * c + dy * s) / reach, y = (dy * c - dx * s) / reach;
  const r = Math.hypot(x, y);
  const k = r > 1e-6 ? Math.tanh(r * 1.4) / r : 0;
  return [x * k, y * k];
}

/** The pupil's radius (eye units): it tightens as the light comes near, as an eye does. */
export function pupilFor(distance: number, half: number): number {
  const near = Math.exp(-((distance / (half * 2.6)) ** 2));
  return 0.25 - 0.12 * near;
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
  /** Contact is the chapter on screen, or the one being arrived at. */
  settled(): boolean;
  reduced(): boolean;
}
export interface Lamp { x: number; y: number; amount: number }

export function createContactEye(host: EyeHost) {
  // Off its marks slowly and into place slowly: the approach eases twice
  let lead = 0, near = 0, lids = 0;
  let gx = 0, gy = 0, pupil = 0.25, clock = 0, last = 0, dt = 0, blinkAt = 0, awakeAt = -1;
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
    /** Advance by real time; returns how far into its portrait the whale is (0 swimming, 1 there). */
    step(now: number): number {
      dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      const settled = host.settled();
      if (host.reduced()) { lead = near = lids = settled ? 1 : 0; gx = -0.3; gy = 0.05; return near; }
      clock += dt;
      lead += ((settled ? 1 : 0) - lead) * ease(settled ? 1.9 : 4);
      near += (lead - near) * ease(settled ? 2.6 : 3.2);
      if (near < 0.001 && !settled) near = lead = 0;
      if (near < 0.86 || !settled) awakeAt = -1; else if (awakeAt < 0) { awakeAt = clock; blinkAt = clock + 3.8; }
      // It opens unhurriedly, closes at once when the visitor leaves, and blinks now and then
      if (clock > blinkAt + 0.2) blinkAt = clock + 3.6 + 3.2 * Math.abs(Math.sin(clock * 12.9));
      const blinking = clock > blinkAt && clock < blinkAt + 0.14;
      lids += ((awakeAt >= 0 && !blinking ? 1 : 0) - lids) * ease(awakeAt < 0 ? 16 : blinking ? 30 : clock - awakeAt < 1.8 ? 2.3 : 13);
      return near;
    },
    /** Turn the eye at (x, y) CSS px, `half` px wide each side, toward the visitor. */
    look(x: number, y: number, half: number, tilt: number, now: number, width: number) {
      if (host.reduced()) return;
      const p = present(now);
      // Nobody there: it reads the address, then looks ahead
      const [tx, ty] = p ? gazeToward(p.x - x, p.y - y, width * 0.24, tilt) : [-0.45 + 0.35 * Math.sin(clock * 0.43), 0.18 * Math.sin(clock * 0.31)];
      gx += (tx - gx) * ease(7);
      gy += (-ty - gy) * ease(7);
      pupil += (pupilFor(Math.hypot(lamp.x - x, lamp.y - y), half) - pupil) * ease(3.2);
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
    state: () => ({ near, open: lids, gx, gy, pupil }),
    destroy() {
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      document.removeEventListener('pointerout', onOut);
    }
  };
}
