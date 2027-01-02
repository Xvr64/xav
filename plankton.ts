/**
 * BIOLUMINESCENT PLANKTON: the deep water is full of small lives nobody sees until something
 * moves among them. A whale, the cursor or a finger passing through wakes those it brushes; each
 * flashes, is carried a little by the push, and goes out in its own time.
 *
 * The plankters live in the water, not on the screen: their places are cells of one lattice laid
 * over the page, fixed by a hash, so light left behind scrolls away with the water it was left in.
 * Nothing is drawn for those at rest. Where the page is light, under reduced motion and in a hidden
 * tab there are no frames at all, and the canvas gives its pixels back.
 *
 * It lies between the whales and the page's content and goes out over a line of copy (openWater,
 * whaleEye.ts), so it never lowers the contrast of anything there is to read.
 *
 * Four chapters have a moment in this same water (moments.ts): the lights of the instrument, the
 * ship, the song and the shoal are drawn here too, each as a guest in this loop and this draw call,
 * with room of their own.
 */
import { creation } from './creationTimeline';
import { arrival } from './journeyEntry';
import { WATER_MOMENTS, moments } from './moments';
import { ambientWhalesLive, readingZones } from './oceanDirection';
import { oceanEffects } from './oceanExperiments';
import { CAPACITY, createPlankton, planktonStrength } from './planktonLife';
import { halfWidthAt } from './whale3dAnatomy';
import { openWater } from './whaleEye';
import { seaFilm, seaLattice } from './seaFilm';

/** How far from a line of copy the light is whole again (CSS px). */
const COPY_REACH = 44;

let applyDepth: ((abyss: number) => void) | null = null;
let pendingDepth = 0;
/** Called by the page whenever its abyss value changes. */
export function setPlanktonDepth(abyss: number) {
  pendingDepth = abyss;
  applyDepth?.(abyss);
}

/** The glyphs, mostly the small ones, and the three ages of a light: white-blue, cyan, deep blue. */
const LIVES = ['·', '·', ':', '•', '+', '*'];
/** Whether anyone else will ever draw here. */
const HOST = WATER_MOMENTS.some((m) => moments[m]);
/** And what a guest may draw besides: marks of the page's own engraving, and a small fish in its two strokes. */
const GLYPHS = HOST ? [...LIVES, '~', '-', '=', '#', '/', '|', '_', '.', "'", 'o', '>=>', '-=>'] : LIVES;
const TONES = ['176, 244, 255', '104, 226, 240', '58, 132, 236', ...(HOST ? ['150, 240, 228', '244, 252, 255', '196, 216, 246', '140, 232, 226'] : [])];
/** From this tone on they are ink, not light: no glow round them. */
const INK = 5;
export const GLYPH = { dot: 0, colon: 2, bullet: 3, plus: 4, star: 5, wave: 6, dash: 7, equals: 8, hash: 9, slash: 10, bar: 11, low: 12, stop: 13, tick: 14, ring: 15, fish: 16, fishOther: 17 } as const;
export const TONE = { pale: 0, cyan: 1, blue: 2, placed: 3, struck: 4, ink: 5, sea: 6 } as const;
const TILE = 26;

function bakeSprites(dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(TILE * dpr) * GLYPHS.length;
  canvas.height = Math.ceil(TILE * dpr) * TONES.length;
  const ctx = canvas.getContext('2d')!;
  const size = Math.ceil(TILE * dpr);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  TONES.forEach((tone, t) => GLYPHS.forEach((glyph, g) => {
    const x = (g + 0.5) * size, y = (t + 0.5) * size;
    if (t < INK) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, size / 2);
      halo.addColorStop(0, `rgba(${tone}, 0.42)`);
      halo.addColorStop(0.35, `rgba(${tone}, 0.13)`);
      halo.addColorStop(1, `rgba(${tone}, 0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    ctx.font = `600 ${(glyph[1] ? 9.5 : 13) * dpr}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.fillStyle = `rgb(${tone})`;
    ctx.fillText(glyph, x, y);
  }));
  return canvas;
}

const POINTS = `
attribute vec2 aAt;
attribute vec3 aLook;
uniform vec3 uView;
varying vec3 vLook;
varying vec2 vTurn;
void main() {
  vLook = vec3(aLook.x, floor(aLook.y), aLook.z);
  float turn = fract(aLook.y) * 6.2832;
  vTurn = vec2(cos(turn), sin(turn));
  gl_Position = vec4(aAt.x / uView.x * 2.0 - 1.0, 1.0 - aAt.y / uView.y * 2.0, 0.0, 1.0);
  gl_PointSize = uView.z;
}`;
const LIGHT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uSprites;
varying vec3 vLook;
varying vec2 vTurn;
void main() {
  vec2 at = gl_PointCoord - 0.5;
  at = clamp(vec2(at.x * vTurn.x + at.y * vTurn.y, at.y * vTurn.x - at.x * vTurn.y) + 0.5, 0.0, 1.0);
  gl_FragColor = texture2D(uSprites, (floor(vLook.yz + 0.5) + at) / vec2(${GLYPHS.length}.0, ${TONES.length}.0)) * vLook.x;
}`;

/** A glyph's fraction is how far round it is turned (0 upright … 1 once round, clockwise). */
export const turned = (glyph: number, radians: number): number => glyph + Math.min(0.999, (((radians / (2 * Math.PI)) % 1) + 1) % 1);
export type AddLight = (x: number, y: number, light: number, glyph: number, tone: number) => void;
/** Someone else's lights in this water, for as long as they stay. They have no loop and no canvas of their own. */
export interface PlanktonGuest {
  /** Called once per drawn frame (and once, for a still, under reduced motion): `now` in seconds of
   * performance.now(), `top` the scroll the water is drawn at. Lights go on screen, in CSS px. */
  step(now: number, top: number, add: AddLight): void;
}
/** While a guest plays, the farther whale's tail stirs a cloud of its own, dimmed to this: one event in the water at a time. */
const AWAY_LIGHT = 0.3;
/** Lights kept for guests, beyond the plankton's own: neither ever goes out to make room for the other. */
export const GUEST_LIGHTS = 3000;
const guests = new Set<PlanktonGuest>();
let wakeGuests: (() => void) | null = null;
/** Join the water; null where there is none (`?ocean=none`, no WebGL). Returns how to leave it. */
export function joinPlankton(guest: PlanktonGuest): (() => void) | null {
  if (!wakeGuests) return null;
  guests.add(guest);
  wakeGuests();
  return () => { if (guests.delete(guest)) wakeGuests?.(); };
}
/** Under reduced motion there are no frames: a guest that has changed asks for its still again. */
export const refreshGuests = () => wakeGuests?.();

/** Every light in one draw call: as drawImage calls on a 2D canvas they cost a third of the frame. */
function createLights(canvas: HTMLCanvasElement, capacity: number, restoredAgain: () => void) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const data = new Float32Array(capacity * 5);
  let view: WebGLUniformLocation | null = null, ready = false, count = 0, baked = 0;
  const build = () => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, POINTS], [gl.FRAGMENT_SHADER, LIGHT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'aAt');
    gl.bindAttribLocation(program, 1, 'aLook');
    gl.linkProgram(program);
    ready = !!gl.getProgramParameter(program, gl.LINK_STATUS);
    if (!ready) return;
    gl.useProgram(program);
    view = gl.getUniformLocation(program, 'uView');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
    baked = 0;
  };
  // A lost context leaves nothing on the page, never a black sheet over it
  const lost = (e: Event) => { e.preventDefault(); ready = false; canvas.style.visibility = 'hidden'; };
  const restored = () => { build(); canvas.style.visibility = ''; restoredAgain(); };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  build();
  return {
    /** One light, at a place on screen (device px). */
    add(x: number, y: number, light: number, glyph: number, tone: number) {
      if (count >= capacity) return;
      const i = count++ * 5;
      data[i] = x; data[i + 1] = y; data[i + 2] = light; data[i + 3] = glyph; data[i + 4] = tone;
    },
    draw(dpr: number) {
      if (ready) {
        if (baked !== dpr) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bakeSprites(dpr));
          baked = dpr;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (count) {
          gl.uniform3f(view, canvas.width, canvas.height, Math.ceil(TILE * dpr));
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 5));
          gl.drawArrays(gl.POINTS, 0, count);
        }
      }
      count = 0;
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
}

/** Mounts the plankton and returns its cleanup. */
export function mountPlankton(): () => void {
  if (!oceanEffects.plankton) return () => {};
  const canvas = document.createElement('canvas');
  canvas.className = 'plankton';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = canvas.height = 1;
  const capacity = innerWidth < 768 ? 560 : CAPACITY;
  const lights = createLights(canvas, capacity + (HOST ? GUEST_LIGHTS + capacity / 2 : 0), () => still());
  if (!lights) return () => {};
  document.body.appendChild(canvas);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const life = createPlankton(capacity);
  const away = HOST ? createPlankton(capacity / 2) : null;
  let dpr = 1, strength = 0, frame = 0, last = 0, lastScroll = seaLattice(), drawn = false, sized = false;
  const hand = { x: NaN, y: NaN, px: NaN, py: NaN };
  const nodes = new Float64Array(2 * 48 * 2).fill(NaN);

  const release = () => {
    cancelAnimationFrame(frame);
    frame = 0; last = 0; drawn = false;
    life.clear();
    away?.clear();
    nodes.fill(NaN);
    canvas.width = canvas.height = 1;
    sized = false;
  };
  const wanted = () => strength > 0 && !document.hidden && !motion.matches;
  const sync = () => {
    if (wanted()) { if (!frame) frame = requestAnimationFrame(tick); }
    else {
      // A guest's still stays up while the next one is drawn
      if (frame || (sized && !(guests.size && motion.matches && strength > 0))) release();
      still();
    }
  };
  const size = () => {
    if (sized) return;
    sized = true;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  };
  let room = 0;
  const addGuest: AddLight = (x, y, light, glyph, tone) => {
    const alpha = light * strength;
    if (alpha < 0.012 || room <= 0 || x < -TILE || y < -TILE || x > innerWidth + TILE || y > innerHeight + TILE) return;
    room--;
    lights.add(Math.round(x * dpr), Math.round(y * dpr), Math.min(1, alpha), glyph, tone);
  };
  const drawGuests = (now: number, top: number) => {
    room = GUEST_LIGHTS;
    for (const guest of guests) {
      try { guest.step(now, top, addGuest); } catch (error) { guests.delete(guest); console.error('[moments]', error); }
    }
  };
  /** Reduced motion: no loop, one frame of what the guests have to show, again whenever it changes. */
  let owed = 0;
  const still = () => {
    if (owed || !guests.size || !motion.matches) return;
    owed = requestAnimationFrame((ms) => {
      owed = 0;
      if (!guests.size || !motion.matches || document.hidden || !(strength > 0)) return;
      size();
      drawGuests(ms / 1000, seaLattice());
      lights.draw(dpr);
    });
  };

  /** What the whales brush, along the body and most of all at the flukes. */
  const whales = (now: number, dt: number, scrolled: number) => {
    const presence = ambientWhalesLive.presence;
    ambientWhalesLive.spines.forEach((spine, w) => {
      let length = 0;
      for (let n = 4; n < 48; n += 4) length += Math.hypot(spine[n * 2] - spine[n * 2 - 8], spine[n * 2 + 1] - spine[n * 2 - 7]);
      for (let n = 2; n < 48; n += 3) {
        const k = (w * 48 + n) * 2, x = spine[n * 2], y = spine[n * 2 + 1];
        const px = nodes[k], py = nodes[k + 1];
        nodes[k] = x; nodes[k + 1] = y;
        if (!(presence > 0.2) || !Number.isFinite(x + y + px + py + length)) continue;
        const dx = x - px, dy = y - py;
        if (Math.hypot(dx, dy) > innerHeight * 0.3 || x < -80 || x > innerWidth + 80 || y < -80 || y > innerHeight + 80) continue;
        const flukes = n > 42, s = n / 47;
        const radius = length * (flukes ? 0.13 : halfWidthAt(s) + 0.035);
        // An animal this size moves a great deal of water at a speed that looks slow
        (w === 1 && away && guests.size ? away : life).stir(x, y + seaLattice(), radius, (dx / dt) * 3.2, (dy * 3.2 + scrolled) / dt, now, dt, presence * (flukes ? 1 : 0.2 + 0.22 * s), flukes ? 0 : 0.62, flukes ? 1.5 : 1, 0.6);
      }
    });
  };

  /** What the cursor or the finger brushes, all along the way it came. */
  const touch = (now: number, dt: number, scrolled: number) => {
    const { x, y } = hand;
    if (Number.isFinite(x + hand.px)) {
      const dx = x - hand.px, dy = y - hand.py;
      const moved = Math.hypot(dx, dy) > Math.hypot(dx, dy + scrolled) ? dy : dy + scrolled;
      const steps = Math.min(14, 1 + Math.floor(Math.hypot(dx, dy) / 16));
      for (let i = 1; i <= steps; i++) {
        life.stir(hand.px + (dx * i) / steps, hand.py + (dy * i) / steps + seaLattice(), 46, dx / dt, moved / dt, now, dt, 1.9, 0, 1.5);
      }
    }
    hand.px = x; hand.py = y;
  };

  const tick = (ms: number) => {
    frame = 0;
    if (!wanted()) { release(); return; }
    frame = requestAnimationFrame(tick);
    const now = ms / 1000;
    // Sixty frames a second carry this light as well as a hundred and twenty
    if (last && now - last < 0.0125) return;
    const dt = last ? Math.min(0.05, now - last) : 0;
    const at = seaLattice();
    const scrolled = at - lastScroll;
    lastScroll = at;
    last = now;
    // An anchor jump is not a swim, and the film and the arrivals have the water to themselves
    if (dt > 0 && Math.abs(scrolled) < innerHeight * 0.5 && !creation.active && !arrival.open && !seaFilm.active) {
      whales(now, dt, scrolled);
      touch(now, dt, scrolled);
      // Now and then one lights by itself: the water is alive before anything moves
      if (Math.random() < dt * 7) life.spark(Math.random() * innerWidth, at + Math.random() * innerHeight, now, 0.42);
    } else { nodes.fill(NaN); hand.px = NaN; }

    if (!life.count && !away?.count && !drawn && !guests.size) return;
    size();
    const top = at, copy = seaFilm.active ? [] : readingZones.read();
    drawn = life.count > 0 || guests.size > 0 || !!away?.count;
    const clear = (x: number, y: number) => openWater(copy, x, y - top, COPY_REACH);
    const put = (x: number, y: number, light: number, kind: number, age: number) => {
      const sy = y - top, alpha = light * strength;
      if (alpha < 0.015 || sy < -TILE || sy > innerHeight + TILE) return;
      lights.add(Math.round(x * dpr), Math.round(sy * dpr), Math.min(1, alpha), Math.floor(kind * LIVES.length), age < 0.35 ? 0 : age < 1.3 ? 1 : 2);
    };
    life.each(now, clear, put);
    if (away?.count) away.each(now, clear, (x, y, light, kind, age) => put(x, y, light * AWAY_LIGHT, kind, age));
    if (guests.size) drawGuests(now, top);
    lights.draw(dpr);
  };

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    hand.x = e.clientX; hand.y = e.clientY;
  };
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t || e.type === 'touchstart') hand.px = NaN;
    hand.x = t ? t.clientX : NaN; hand.y = t ? t.clientY : NaN;
  };
  const onOut = (e: PointerEvent) => { if (!e.relatedTarget) hand.x = hand.px = NaN; };
  const onResize = () => { sized = false; still(); };
  const onScroll = () => still();

  applyDepth = (abyss) => { strength = planktonStrength(abyss); sync(); };
  applyDepth(pendingDepth);
  wakeGuests = sync;
  addEventListener('pointermove', onPointer, { passive: true });
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) addEventListener(type, onTouch, { passive: true });
  document.addEventListener('pointerout', onOut, { passive: true });
  addEventListener('resize', onResize);
  if (HOST) addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);

  return () => {
    applyDepth = wakeGuests = null;
    cancelAnimationFrame(owed);
    guests.clear();
    release();
    removeEventListener('pointermove', onPointer);
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) removeEventListener(type, onTouch);
    document.removeEventListener('pointerout', onOut);
    removeEventListener('resize', onResize);
    removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', sync);
    motion.removeEventListener('change', sync);
    lights.destroy();
    canvas.remove();
  };
}
