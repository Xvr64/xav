/**
 * The lantern cursor: a small core and a thin ring that follow the pointer through the water.
 * At the surface it is a quiet slate-blue mark; as the page descends into the dark it becomes
 * a pale seafoam light with a soft halo, like the lure of a deep-sea fish. Depth is the page's
 * own `abyss` value (the same one that darkens the water), so the cursor never keeps a timeline
 * of its own: scrolling back up reverses it exactly.
 *
 * Layers: the halo sits between the ocean canvases and the page content, so it lights the water
 * without washing over text; the core, ring and click ripple sit above everything. All motion is
 * transform/opacity only, driven by one rAF loop that sleeps whenever the cursor is at rest.
 */

type RGB = readonly [number, number, number];

/** Surface ink: the muted ocean blue-grey of the fluid's ink on white. */
const SLATE: RGB = [47, 72, 88];
/** Deep core: near-white with a breath of aqua. */
const PALE: RGB = [226, 244, 240];
/** Deep ring and halo: desaturated seafoam, never neon. */
const SEAFOAM: RGB = [150, 214, 204];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number, a: number, b: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t)
];
const rgba = (c: RGB, a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(a * 1000) / 1000})`;

export type LanternLook = {
  core: RGB;
  coreAlpha: number;
  /** Contrasting hairline around the core while its tone crosses the mid-grey water. */
  edgeAlpha: number;
  ring: RGB;
  ringAlpha: number;
  /** Halo opacity: none at the surface, a soft glow in the deep. */
  glow: number;
  /** Halo size multiplier. */
  glowScale: number;
  /** Follow time constants (ms): the ring and halo drift a little more in deeper water. */
  ringLag: number;
  haloLag: number;
};

/**
 * Pure: the cursor's whole look at a given abyss depth (0 white water → 1 black water).
 * The core flips from slate to pale where the water is mid-tone (the same place the page's ink
 * flips), and the glow grows from the middle of the descent to the bottom.
 */
export function lanternLook(depth: number): LanternLook {
  const d = clamp01(depth);
  const flip = smooth(d, 0.46, 0.6);
  const glow = smooth(d, 0.28, 1);
  return {
    core: mix(SLATE, PALE, flip),
    coreAlpha: 0.88 + 0.12 * flip,
    // A white hairline across the whole mid-tone band, where neither dark nor pale stands out
    edgeAlpha: 0.75 * smooth(1 - Math.abs(d - 0.53) / 0.17, 0, 1),
    ring: mix(SLATE, SEAFOAM, flip),
    ringAlpha: 0.36 + 0.06 * glow,
    glow: 0.62 * glow ** 1.15,
    glowScale: 0.82 + 0.3 * glow,
    ringLag: 70 + 35 * glow,
    haloLag: 140 + 70 * glow
  };
}

// --- DOM controller ----------------------------------------------------------------------------

let applyDepth: ((depth: number) => void) | null = null;
let pendingDepth = 0;

/** Called by the page whenever its abyss value changes. */
export function setLanternDepth(depth: number) {
  pendingDepth = depth;
  applyDepth?.(depth);
}

const INTERACTIVE = 'a[href], button, [role="button"], input, select, textarea, summary, label[for]';

/** Native OS cursor is always preserved; only the sub-text ambient water halo (.lantern-light) is shown. */
export const NATIVE_CURSOR_PRESERVED = true as const;

/**
 * Mounts the sub-text ambient water halo on fine-pointer, hover-capable devices and returns its cleanup.
 * The native OS cursor always remains visible and responsive at hardware refresh rate.
 */
export function mountLanternCursor(): () => void {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let teardown: (() => void) | null = null;

  const sync = () => {
    if (fine.matches && !teardown) teardown = start(reduced);
    else if (!fine.matches && teardown) {
      teardown();
      teardown = null;
    }
  };
  sync();
  fine.addEventListener('change', sync);
  return () => {
    fine.removeEventListener('change', sync);
    teardown?.();
    teardown = null;
  };
}

function start(reduced: MediaQueryList): () => void {
  const root = document.documentElement;
  const make = (className: string, parent: HTMLElement) => {
    const el = document.createElement('div');
    el.className = className;
    parent.appendChild(el);
    return el;
  };

  // Halo: under the content. Native OS cursor always leads.
  const light = make('lantern-light', document.body);
  light.setAttribute('aria-hidden', 'true');
  const halo = make('lantern-halo', light);
  make('lantern-halo-glow', halo);

  let look = lanternLook(pendingDepth);
  let depthKey = -1;
  const paint = (depth: number) => {
    const key = Math.round(clamp01(depth) * 200);
    if (key === depthKey) return;
    depthKey = key;
    look = lanternLook(key / 200);
    light.style.setProperty('--lantern-glow', look.glow.toFixed(3));
    light.style.setProperty('--lantern-glow-scale', look.glowScale.toFixed(3));
    light.classList.toggle('is-deep', look.glow > 0.04);
  };
  paint(pendingDepth);
  applyDepth = paint;

  let px = 0;
  let py = 0;
  let hx = 0;
  let hy = 0;
  let shown = false;
  let frame = 0;
  let last = 0;

  const place = (el: HTMLElement, x: number, y: number) => {
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  };

  const tick = (now: number) => {
    const dt = Math.min(64, last ? now - last : 16);
    last = now;
    if (reduced.matches) {
      hx = px;
      hy = py;
    } else {
      const kh = 1 - Math.exp(-dt / look.haloLag);
      hx += (px - hx) * kh;
      hy += (py - hy) * kh;
    }
    place(halo, hx, hy);
    const settled = Math.abs(px - hx) + Math.abs(py - hy) < 0.2;
    frame = settled ? 0 : requestAnimationFrame(tick);
    if (settled) last = 0;
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    light.classList.toggle('is-shown', on);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') {
      // Touch or pen: the native behaviour comes back untouched
      show(false);
      return;
    }
    if (e.clientX >= root.clientWidth || e.clientY >= root.clientHeight || window.length > 0) {
      show(false);
      return;
    }
    px = e.clientX;
    py = e.clientY;
    if (!shown) {
      hx = px;
      hy = py;
      place(halo, hx, hy);
    }
    show(true);
    wake();
  };

  const onOver = (e: PointerEvent) => {
    const target = e.target instanceof Element ? e.target.closest(INTERACTIVE) : null;
    const on = !!target && !(target as HTMLButtonElement).disabled;
    light.classList.toggle('is-hover', on);
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || reduced.matches) return;
    // The lure brightens for a moment in the deep
    halo.firstElementChild?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }],
      { duration: 420, easing: 'ease-out', composite: 'add' }
    );
  };
  const onLeave = () => {
    show(false);
    light.classList.remove('is-hover');
  };
  const onOut = (e: PointerEvent) => {
    // Leaving the window, or entering an iframe (the CV preview): the native cursor takes over
    if (!e.relatedTarget) onLeave();
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerover', onOver, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('blur', onLeave);
  document.addEventListener('pointerout', onOut, { passive: true });
  root.addEventListener('pointerleave', onLeave);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerover', onOver);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('blur', onLeave);
    document.removeEventListener('pointerout', onOut);
    root.removeEventListener('pointerleave', onLeave);
    if (applyDepth === paint) applyDepth = null;
    light.remove();
  };
}
