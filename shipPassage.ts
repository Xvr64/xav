/**
 * A SHIP OVER EXPERIENCE. Xavier followed the files of air and sea freight; here one of the ships
 * goes by, once, on the surface far above. It is never lit: what is seen is its shadow sliding over
 * the whales and the water, the day glinting round its hull, and the churn its screw leaves behind,
 * which wakes the small lives under it. The words stay as bright as they were the whole way.
 *
 * The shadow is one picture, painted once and moved; the glints are guests in the plankton's canvas
 * (plankton.ts), so they lie on the water's own lattice and go out over copy. It sets out by itself
 * a second after the visitor arrives, once a visit. Reduced motion never sees it.
 */
import { copyOnScreen } from './copyOnScreen';
import { onDecodeSoundChange } from './decodeAudio';
import type { MomentScene } from './momentHost';
import { registerFilm } from './moments';
import { GLYPH, TONE, joinPlankton, type AddLight } from './plankton';
import { CELL_H, CELL_W, cellHash } from './planktonLife';
import { PASSAGE, courseFor, within, type Course } from './shipCourse';
import { playShip, stopWaterVoices } from './waterVoices';
import { openWater } from './whaleEye';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const motion = matchMedia('(prefers-reduced-motion: reduce)');
/** Seconds of quiet on arriving, before the bow shows. */
const QUIET = 1;
/** How far from copy the glints are whole. */
const REACH = 26;
/** The shadow's soft edge lies this far outside the hull, and it is painted at half size: it has no detail to lose. */
const SOFT = 20, FINE = 0.5;

/** It has gone by on this visit to the page. */
let sailed = false;

function paintShadow(c: Course): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = Math.ceil((c.long + SOFT) * 2), h = Math.ceil((c.beam + SOFT) * 2);
  canvas.width = Math.ceil(w * FINE);
  canvas.height = Math.ceil(h * FINE);
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0, i = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++, i += 4) {
    const inside = within(c, ((x + 0.5) / FINE - w / 2) / c.long, (y + 0.5) / FINE - h / 2);
    image.data[i] = 5; image.data[i + 1] = 8; image.data[i + 2] = 34;
    image.data[i + 3] = 194 * smooth(-16, 34, inside);
  }
  ctx.putImageData(image, 0, 0);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'ship-shadow';
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.style.margin = `${-h / 2}px 0 0 ${-w / 2}px`;
  return canvas;
}

export function arrive(): MomentScene {
  let course = courseFor(innerWidth, innerHeight);
  let shadow: HTMLCanvasElement | null = null;
  let t = -QUIET, last = 0, film: number | null = null, leaving = 0, unheard = false, gone: (() => void) | null = null;

  const place = () => {
    shadow ??= document.body.appendChild(paintShadow(course));
    const at = Math.max(0, film ?? t) * course.speed;
    shadow.style.transform = `translate3d(${(course.x + course.cos * at).toFixed(1)}px, ${(course.y + course.sin * at).toFixed(1)}px, 0) rotate(${course.angle}rad)`;
  };
  const done = () => {
    gone?.();
    gone = null;
    shadow?.remove();
    shadow = null;
  };

  const draw = (now: number, light: number, add: AddLight) => {
    const { cos, sin, long, beam, tall } = course, go = now * course.speed;
    const x0 = course.x + cos * go, y0 = course.y + sin * go, copy = copyOnScreen();
    const glint = light * smooth(0, 1.2, now) * (1 - smooth(PASSAGE - 1.4, PASSAGE, now));
    const halo = tall ? 20000 : 52000, far = tall ? 250 : 400, trail = tall ? 420 : 700;
    // On a very large screen only the crests glint: as many lights, further apart
    const crest = 0.42 + Math.min(0.24, 0.15 * Math.max(0, (innerWidth * innerHeight) / 1.3e6 - 1));
    const put = (x: number, y: number, bright: number, glyph: number, tone: number) => {
      if (bright > 0.07) add(x, y, bright * openWater(copy, x, y, REACH), glyph, tone);
    };
    for (let row = 0; row * CELL_H < innerHeight; row++) for (let col = 0; col * CELL_W < innerWidth; col++) {
      const x = (col + 0.5) * CELL_W, y = (row + 0.5) * CELL_H, dx = x - x0, dy = y - y0;
      const u = (dx * cos + dy * sin) / long, v = dy * cos - dx * sin, across = Math.abs(v), inside = within(course, u, v);
      const own = cellHash(col, row, 3);
      if (inside > 0) {
        // The hull: its edge, here and there, its keel, a few plates
        if (inside < 9) { if (own < 0.68) put(x, y, 0.4 * light, Math.abs(u) > 0.93 ? GLYPH.bar : own < 0.34 ? GLYPH.slash : tall ? GLYPH.bar : GLYPH.low, TONE.ink); }
        else if (across < CELL_H / 2 && !tall) put(x, y, 0.3 * light, GLYPH.dash, TONE.ink);
        else if (own < 0.05) put(x, y, 0.24 * light, GLYPH.stop, TONE.ink);
        continue;
      }
      let bright = 0, glyph: number = GLYPH.dash, tone: number = TONE.ink;
      if (inside > -far) {
        // The surface far above: the day in its swell, brightest round the hull
        const swell = Math.sin(x * 0.021 + now * 1.3 + Math.sin(y * 0.03 - now * 0.9) * 1.7) * Math.sin(y * 0.034 + x * 0.006 - now * 1.1);
        if (swell > crest) {
          bright = clamp01((swell - crest) * 2.5) * Math.exp(-(inside * inside) / halo) * glint * 0.85;
          glyph = swell > crest + 0.26 ? GLYPH.wave : own < 0.5 ? GLYPH.dash : GLYPH.tick;
        }
      }
      const back = (-u - 1) * long;
      if (back > -6) {
        // The churn behind the screw, and the lives it wakes
        const wide = 14 + back * 0.17, k = Math.exp(-((v / wide) ** 2) - back / trail);
        if (own < k * 0.95) {
          bright = Math.max(bright, (0.35 + 0.6 * k) * light * (1 - smooth(PASSAGE - 1.2, PASSAGE, now)));
          glyph = own < k * 0.3 ? GLYPH.ring : own < k * 0.6 ? GLYPH.colon : GLYPH.dot;
          tone = cellHash(col, row, 9 + Math.floor(now * 5)) < 0.35 ? TONE.cyan : TONE.ink;
        }
      }
      if (u < 0.9 && u > -1.9) {
        // The bow wave's two arms
        const arm = Math.abs(across - (beam + 6 + (0.9 - u) * long * 0.2));
        if (arm < 10) {
          const k = Math.exp((u - 0.9) * 1.1) * (1 - arm / 10);
          if (own < k * 1.4) { bright = Math.max(bright, (0.75 * k + 0.15) * glint); glyph = own < 0.3 ? GLYPH.wave : GLYPH.dash; }
        }
      }
      put(x, y, bright, glyph, tone);
    }
  };

  const guest = {
    step(now: number, _top: number, add: AddLight) {
      // Its clock is the frames': in a hidden tab the ship waits
      const dt = last ? Math.min(0.25, now - last) : 0, before = t;
      last = now;
      t += dt;
      const at = film ?? t;
      if (at < 0) return;
      if (film === null && (before < 0 || unheard) && playShip(Math.max(0, t))) unheard = false;
      // Half way over, it has been seen
      if (at > PASSAGE / 2 && film === null) sailed = true;
      if (leaving) leaving -= dt / 0.35;
      if (leaving < 0 || (film === null && at > PASSAGE)) { done(); return; }
      const light = leaving || 1;
      place();
      shadow!.style.opacity = String(light);
      draw(at, light, add);
    }
  };
  const sail = () => { if (!gone && !motion.matches) gone = joinPlankton(guest); };
  const onResize = () => { course = courseFor(innerWidth, innerHeight); shadow?.remove(); shadow = null; };
  const onMotion = () => { if (motion.matches) { stopWaterVoices(); done(); } };
  const quiet = onDecodeSoundChange((on) => { if (on && gone && !leaving && t > 0 && t < PASSAGE) { unheard = false; playShip(t); } });
  // A hidden page takes its sound back (decodeAudio.ts): it is heard again once the page is, with the next frames
  const onHide = () => { if (document.hidden && t > 0) unheard = true; };
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onHide);
  motion.addEventListener('change', onMotion);
  if (!sailed) sail();
  const unfilm = registerFilm('ship', { chapter: 'experience', duration: PASSAGE, seek(s) { film = s; if (s === null) done(); else sail(); } });

  return {
    leave() {
      unfilm();
      quiet();
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onHide);
      motion.removeEventListener('change', onMotion);
      stopWaterVoices();
      unheard = false;
      if (t < 0 || document.hidden || motion.matches) done();
      // It goes out with the plankton's frames; over the cover there are none, so it is also taken down by the clock
      else if (gone) { leaving = 1; setTimeout(done, 600); }
    }
  };
}
