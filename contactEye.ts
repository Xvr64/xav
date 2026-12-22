/**
 * THE WHALE LOOKS BACK — the end of the descent. The film opened on an eye; at the bottom of the
 * page, on Contact, one of the whales swims up beside the address, opens its own, and follows the
 * visitor's cursor or finger with it. Leave, and it closes the eye and swims on.
 *
 * It is the same living whale as everywhere else (ambientWhaleRuntime carries it into this pose
 * and back out); this file holds the pose, the lids and the gaze, and draws the one thing the 3D
 * engraving is too coarse for: the eye itself, in finer glyphs, exactly where the animal has it.
 */
export const EYE_PORTRAIT_NARROW = 851;

export interface EyePortrait {
  /** Where the eye stands (fractions of the viewport). */
  x: number;
  y: number;
  /** The whale's length and half the eye's width, CSS px. */
  length: number;
  half: number;
  /** The way the whale faces, on screen: radians above the horizontal, toward the left. */
  rise: number;
}
/** The pose in the open water right of the address; on phones, right of the short lines below it. */
export function eyePortrait(width: number, height: number): EyePortrait {
  if (width < EYE_PORTRAIT_NARROW) {
    const length = Math.min(1.7 * width, 0.86 * height);
    return { x: 0.75, y: 0.61, length, half: Math.min(58, length * 0.072), rise: 1.02 };
  }
  const length = Math.min(1.05 * width, 1.75 * height);
  return { x: 0.835, y: 0.35, length, half: length * 0.06, rise: 0.56 };
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const sq = (v: number) => v * v;

/** Which way the pupil goes for something at (dx, dy) px from the eye: a unit disc, eye-aligned. */
export function gazeToward(dx: number, dy: number, reach: number, tilt: number): [number, number] {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const x = (dx * c + dy * s) / reach, y = (dy * c - dx * s) / reach;
  const r = Math.hypot(x, y);
  const k = r > 1e-6 ? Math.tanh(r * 1.4) / r : 0;
  return [x * k, y * k];
}

export type EyeInk = 'lid' | 'white' | 'iris' | 'glint';
/** The film's eye (creationWorlds.ts), in the same coordinates: ±1.32 wide, y up. */
export function eyeAt(x: number, y: number, open: number, gx: number, gy: number, time: number): { ink: EyeInk; light: number } | null {
  const xn = clamp(x / 1.32, -1.6, 1.6);
  const lid = Math.max(0, 1 - xn * xn);
  const closed = -0.06 * lid - 0.02;
  const upper = closed + (0.62 * lid ** 0.7 + 0.04 * xn - closed) * open;
  const lower = closed + (-0.46 * lid ** 0.85 + 0.02 * xn - closed) * Math.min(1, open * 1.25);
  const du = upper - y, dl = y - lower;
  if (lid > 0.02 && du > 0 && dl > 0 && open > 0.04) {
    const px = x - gx * 0.42, py = y - gy * 0.16;
    const r = Math.hypot(px, py);
    const shade = 0.25 + 0.75 * ss(0, 0.22, Math.min(du, dl));
    const pupil = 0.17 * (1 + 0.05 * Math.sin(time * 0.8));
    if (sq(px + 0.13) + sq(py - 0.13) < 0.0055) return { ink: 'glint', light: 1 };
    if (r < pupil) return null;
    if (r < 0.43) {
      const t = (r - pupil) / (0.43 - pupil);
      const fibre = 0.5 + 0.5 * Math.sin(Math.atan2(py, px) * 23 + Math.sin(r * 19) * 1.4);
      return { ink: 'iris', light: (0.5 + 0.34 * fibre + 0.3 * Math.exp(-sq((t - 0.3) / 0.16))) * (1 - 0.35 * ss(0.8, 1, t)) * shade };
    }
    return { ink: 'white', light: 0.42 * shade * (1 - 0.6 * ss(0.5, 1, Math.abs(xn))) };
  }
  // The rims of the lids, then two folds of skin following them outward
  if (Math.abs(xn) >= 1.12) return null;
  const over = -du, under = -dl;
  const edge = 1 - ss(0.86, 1.12, Math.abs(xn));
  const rim = Math.exp(-sq((over - 0.035) / 0.05)) + 0.7 * Math.exp(-sq((under - 0.03) / 0.045));
  const fold = 0.55 * Math.exp(-sq((over - 0.22) / 0.045)) + 0.32 * Math.exp(-sq((over - 0.4) / 0.045)) + 0.4 * Math.exp(-sq((under - 0.2) / 0.045));
  const light = clamp(Math.max(rim, fold) * edge);
  return light > 0.12 ? { ink: 'lid', light } : null;
}

export interface EyeHost {
  /** Contact is the chapter on screen, or the one being arrived at. */
  settled(): boolean;
  reduced(): boolean;
}

const RAMP = '.:-=+*o#%@';
const INKS: Record<EyeInk, string> = { lid: '#a9cbe2', white: '#b9d2e4', iris: '#f0c98c', glint: '#ffffff' };
const REACH = 1.9;

export function createContactEye(parent: HTMLElement, host: EyeHost) {
  const canvas = document.createElement('canvas');
  canvas.dataset.contactEye = '';
  canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;visibility:hidden';
  parent.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  // Off its marks slowly and into place slowly: the approach eases twice
  let lead = 0, near = 0, lids = 0;
  let gx = 0, gy = 0, clock = 0, last = 0, blinkAt = 3.4, awakeAt = -1;
  let pointer: { x: number; y: number; at: number; touch: boolean } | null = null;
  let size = '';
  let cols = 0, rows = 0, cw = 5, chH = 8, dpr = 1;
  let sprites: HTMLCanvasElement | null = null;
  const inkNames = Object.keys(INKS) as EyeInk[];

  const onPointer = (e: PointerEvent) => { pointer = { x: e.clientX, y: e.clientY, at: performance.now(), touch: e.pointerType !== 'mouse' }; };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });

  const fit = (half: number) => {
    const nextDpr = Math.min(devicePixelRatio || 1, 2);
    const key = `${Math.round(half)}:${nextDpr}`;
    if (key === size || !ctx) return;
    size = key; dpr = nextDpr;
    cw = half < 60 ? 2.9 : 3.8; chH = cw * 1.7;
    const unit = half / 1.32;
    cols = Math.ceil((unit * REACH * 2) / cw); rows = Math.ceil((unit * REACH * 2) / chH);
    canvas.width = Math.ceil(cols * cw * dpr); canvas.height = Math.ceil(rows * chH * dpr);
    canvas.style.width = `${cols * cw}px`; canvas.style.height = `${rows * chH}px`;
    // Every glyph in every ink, once: a frame only copies them
    sprites = document.createElement('canvas');
    const sw = Math.ceil(cw * dpr) + 2, sh = Math.ceil(chH * dpr) + 2;
    sprites.width = sw * RAMP.length; sprites.height = sh * inkNames.length;
    const s = sprites.getContext('2d');
    if (!s) return;
    s.font = `500 ${chH * 0.98 * dpr}px "IBM Plex Mono", monospace`;
    s.textAlign = 'center'; s.textBaseline = 'middle';
    inkNames.forEach((ink, j) => { s.fillStyle = INKS[ink]; for (let i = 0; i < RAMP.length; i++) s.fillText(RAMP[i], (i + 0.5) * sw, (j + 0.5) * sh); });
  };

  return {
    /** Advance by real time; returns how far into its portrait the whale is (0 swimming, 1 there). */
    step(now: number): number {
      const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      const settled = host.settled();
      if (host.reduced()) { lead = near = lids = settled ? 1 : 0; gx = -0.25; gy = -0.1; return near; }
      clock += dt;
      const ease = (rate: number) => 1 - Math.exp(-dt * rate);
      lead += ((settled ? 1 : 0) - lead) * ease(settled ? 1.9 : 4);
      near += (lead - near) * ease(settled ? 2.6 : 3.2);
      if (near < 0.001 && !settled) near = lead = 0;
      if (near < 0.86 || !settled) awakeAt = -1; else if (awakeAt < 0) { awakeAt = clock; blinkAt = clock + 3.4; }
      // It opens unhurriedly, closes at once when the visitor leaves, and blinks now and then
      if (clock > blinkAt + 0.2) blinkAt = clock + 3.6 + 3.2 * Math.abs(Math.sin(clock * 12.9));
      const blinking = clock > blinkAt && clock < blinkAt + 0.13;
      lids += ((awakeAt >= 0 && !blinking ? 1 : 0) - lids) * ease(awakeAt < 0 ? 16 : blinking ? 30 : clock - awakeAt < 1.6 ? 2.8 : 13);
      return near;
    },
    /** Draw it at (x, y) CSS px, turned by `tilt`; `strength` is the whale's own opacity. */
    draw(x: number, y: number, half: number, tilt: number, strength: number, now: number, width: number) {
      const shown = ss(0.55, 0.9, near) * strength;
      if (!ctx || shown < 0.01) {
        if (canvas.style.visibility !== 'hidden') canvas.style.visibility = 'hidden';
        return;
      }
      fit(half);
      if (!sprites) return;
      if (!host.reduced()) {
        // A finger leaves no cursor behind: after a while it looks at the address, then ahead
        const followed = pointer && (!pointer.touch || now - pointer.at < 2600);
        const [tx, ty] = followed && pointer
          ? gazeToward(pointer.x - x, pointer.y - y, width * 0.24, tilt)
          : [-0.45 + 0.35 * Math.sin(clock * 0.43), 0.18 * Math.sin(clock * 0.31)];
        const k = 1 - Math.exp(-1 / 30 * 7);
        gx += (tx - gx) * k; gy += (-ty - gy) * k;
      }
      const W = cols * cw, H = rows * chH;
      canvas.style.transform = `translate3d(${(x - W / 2).toFixed(1)}px, ${(y - H / 2).toFixed(1)}px, 0)`;
      if (canvas.style.visibility !== 'visible') canvas.style.visibility = 'visible';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const unit = half / 1.32;
      // The dark of the eye itself, between the lids and just under their folds
      ctx.setTransform(dpr, 0, 0, dpr, (W / 2) * dpr, (H / 2) * dpr);
      ctx.rotate(tilt);
      for (let i = 0; i < 6; i++) {
        ctx.globalAlpha = shown * 0.34;
        ctx.fillStyle = '#0b0e18';
        ctx.beginPath();
        ctx.ellipse(0, -0.06 * unit, unit * (1.5 - i * 0.05), unit * (0.86 - i * 0.055), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const c = Math.cos(tilt), s = Math.sin(tilt);
      const sw = sprites.width / RAMP.length, sh = sprites.height / inkNames.length;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const dx = (i + 0.5) * cw - W / 2, dy = (j + 0.5) * chH - H / 2;
        const cell = eyeAt((dx * c + dy * s) / unit, -(dy * c - dx * s) / unit, lids, gx, gy, clock);
        if (!cell) continue;
        const glyph = Math.min(RAMP.length - 1, Math.floor(cell.light * RAMP.length));
        ctx.globalAlpha = shown * Math.min(1, 0.35 + cell.light * 0.75);
        ctx.drawImage(sprites, glyph * sw, inkNames.indexOf(cell.ink) * sh, sw, sh, Math.round(i * cw * dpr) - 1, Math.round(j * chH * dpr) - 1, sw, sh);
      }
      ctx.globalAlpha = 1;
    },
    state: () => ({ near, lids, gx, gy }),
    refit() { size = ''; },
    /** The whales are off the screen (the Globe, the intro): so is the eye. */
    hide() { near = lead = lids = 0; canvas.style.visibility = 'hidden'; },
    destroy() {
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      canvas.remove();
    }
  };
}
