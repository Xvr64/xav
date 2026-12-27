/**
 * THE BREACH — past the end of the page a new, deliberate push (or the control that says so) carries
 * the visitor up through the whole ocean with the whale, out through the surface and down onto the
 * cover, live.
 *
 * What happens when is breachScene.ts, a pure function of the film's second. When a push counts is
 * breachGate.ts. This file is the only thing with a clock: one animation frame loop on wall time that
 * writes where the water is (seaFilm.ts) and what is left of the page's copy. The ocean and the
 * whales draw themselves from that on their own loops; the characters the film adds are one draw on
 * the whales' canvas (whaleCrew.ts). If either canvas is lost the clock still runs out.
 *
 * The page never scrolls through its chapters: scrollY is Contact's until the whale hangs in the air,
 * and 0 from then on.
 */
import * as THREE from 'three';
import { applyAbyssPalette, globeScrollGeometry } from './abyssPalette';
import { seaLook } from './asciiOcean';
import { createFilmGuard, createSurfaceGate, GUARD, type FilmGuard } from './breachGate';
import {
  bedAt, blurAt, CELL, depthAt, durationOf, filmTime, FILM_GLYPHS, HANG_EYE, hash, JUMP_AT, landsOn, latticeAt, LENGTH, livedAt, edgeAt, throughX, MARK, marksAt, MAX_MARKS,
  FREED_AT, handOver, HANDOVER, heaveAt, newCrossing, newMarks, pageAt, shedFrom, stillnessAt, surfaceAt, TITLE_AT, whaleLook, whalesAt, blendAt, type Shed, type StartPose, type View
} from './breachScene';
import { ENCRYPTED_CHARSET } from './encryptedMotion';
import { chapter, gestureClaims, type GestureEvent } from './magneticCVState';
import type { MomentScene } from './momentHost';
import { registerFilm } from './moments';
import { notifyWhalePassage, whalePassage } from './oceanDirection';
import { scrollAtDepth, type OceanGeometry } from './oceanWorld';
import { holdRootScroll, type RootScrollHold } from './rootScrollLock';
import { releaseSea, seaFilm } from './seaFilm';
import { glyphIndex, type AsciiStyle } from './whale3dRenderer';
import { qRotate } from './whale3dPose';
import { whaleCrew, type WhaleCrew, type WhaleFrame } from './whaleCrew';
import { gazeToward } from './whaleEye';

/** An interrupted film still arrives somewhere, by the way it was going or the way it came (s). */
const WAY_OUT = 0.5;
/** Never hold the page longer than this after a film, whatever a wheel goes on sending (ms). */
const DRAIN_MAX = 4000;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const viewNow = (): View => ({ width: window.innerWidth, height: window.innerHeight });

export function arrive(host: { changed(): void }): MomentScene {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const gate = createSurfaceGate(performance.now());
  let film: Film | null = null;
  let guard: FilmGuard | null = null;
  let fingerDown = false;
  /** A film that has ended on the cover and is handing its whales to the live swim. */
  let tail: Film | null = null, letting = 0;
  /** When a gesture's event last got through: on a busy page that is later than the event itself says. */
  let heard = 0;
  let gone = false;
  const home = document.getElementById('contact');
  /** The whales as they were last drawn: where the film picks them up. */
  let live: { whales: StartPose[]; style: AsciiStyle } | null = null;

  // ---- Before the push: only listening -----------------------------------------------------------
  const atEnd = () => chapter.settled && chapter.id === 'contact' && window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 2;
  const busy = (target: EventTarget | null) => !!document.querySelector('[aria-modal="true"]')
    || (target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"], dialog'));
  const at = (e: Event) => { const now = performance.now(); return e.timeStamp > 0 && Math.abs(now - e.timeStamp) < 1000 ? Math.min(now, e.timeStamp) : now; };
  const px = (e: WheelEvent) => (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
  const claim = (e: GestureEvent): boolean => {
    if (film || guard) return during(e);
    if (motion.matches || document.hidden || busy(e.target)) return false;
    if (e instanceof WheelEvent) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !gate.wheel(e.deltaY * px(e), e.deltaX * px(e), at(e), atEnd())) return false;
    } else if (e instanceof KeyboardEvent) {
      const further = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && !(e.target instanceof Element && e.target.closest('a, button')));
      if (e.type !== 'keydown' || !further || e.ctrlKey || e.metaKey || e.altKey || !gate.key(e.repeat, at(e), atEnd())) return false;
    } else {
      const t = e.touches[0];
      if (e.type === 'touchstart') gate.touchStart(t?.clientX ?? 0, t?.clientY ?? 0, e.touches.length, at(e), atEnd());
      else if (e.type === 'touchmove') { if (t && gate.touchMove(t.clientX, t.clientY, e.touches.length)) { fingerDown = true; launch(); return true; } }
      else gate.touchEnd();
      return false;
    }
    launch();
    return true;
  };
  const onScroll = () => gate.rest(performance.now());

  // ---- While it plays: every gesture is the film's, and a new one ends it ------------------------
  const during = (e: GestureEvent): boolean => {
    const now = at(e);
    heard = performance.now();
    // Something has opened over the page, or is about to (⌘K): it opens on a page at rest, never on
    // one whose scrolling the film still holds
    if (busy(null) || (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      if (film) film.settle(); else letGo();
      return false;
    }
    if (e instanceof WheelEvent) { if (guard?.wheel(e.deltaY * px(e), now, film?.stall)) film?.wayOut(); return true; }
    if (e instanceof KeyboardEvent) {
      // The browser's own shortcuts are not the page's to swallow
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return false;
      if (guard?.key(e.repeat, now)) film?.wayOut();
      return true;
    }
    // The chapter controller must see a finger land, or it would not know the swipe if the film ends under it
    if (e.type === 'touchmove') { guard?.touchMove(now); return true; }
    fingerDown = e.touches.length > 0;
    if (e.type === 'touchstart') { if (guard?.touchStart(now)) film?.wayOut(); } else guard?.touchMove(now);
    return false;
  };
  const swallow = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const onPointer = (e: PointerEvent) => { if (e.pointerType === 'mouse') { if (guard?.touchStart(at(e))) film?.wayOut(); swallow(e); } };

  // ---- The film's ends ---------------------------------------------------------------------------
  const launch = (held = false): Film | null => {
    if (film || gone) return film;
    letGo();
    clearTimeout(letting);
    tail = null;
    guard = createFilmGuard(performance.now());
    film = createFilm(live, held, ended);
    addEventListener('pointerdown', onPointer, true);
    addEventListener('click', swallow, true);
    return film;
  };
  let hold: RootScrollHold | null = null, drain = 0;
  /** The film has given the page back; the gesture that launched or ended it may not have. */
  function ended(root: RootScrollHold, atOnce: boolean) {
    const slack = 1.5 * (film?.stall ?? 0);
    // The page is the visitor's at once; the whale is let go of over the next seconds (heldAfter)
    if (film?.landed && !atOnce && !gone) {
      tail = film;
      const wait = () => {
        // Never for long: a canvas that no longer draws would never let go
        if (!tail?.letGo && performance.now() < latest) { letting = window.setTimeout(wait, 100); return; }
        tail = null;
        host.changed();
      };
      const latest = performance.now() + 4000 * HANDOVER;
      wait();
    }
    film = null;
    hold = root;
    gate.rest(performance.now());
    if (atOnce || gone) { letGo(); return; }
    const since = performance.now();
    const wait = () => {
      const now = performance.now();
      if ((!fingerDown && guard?.quiet(now, slack) && now - heard >= GUARD.quiet + slack) || now - since > DRAIN_MAX) letGo(); else drain = window.setTimeout(wait, 25);
    };
    wait();
  }
  function letGo() {
    clearTimeout(drain);
    if (!hold && !guard) return;
    hold?.release();
    hold = guard = null;
    fingerDown = false;
    removeEventListener('pointerdown', onPointer, true);
    removeEventListener('click', swallow, true);
    host.changed();
  }

  // ---- Its place on the whales' canvas -----------------------------------------------------------
  const crew: WhaleCrew = {
    overlay: false,
    fullRate: false,
    step(frame) {
      if (film) { film.engrave(frame); crew.overlay = film.drawing; return; }
      crew.overlay = false;
      crew.fullRate = !!tail;
      if (tail) { tail.engrave(frame); return; }
      live = {
        whales: frame.whales.map((w) => ({ position: [...w.position], quaternion: [...w.quaternion], scale: w.scale, articulation: w.articulation }) as StartPose),
        style: { ...frame.ascii.style, ink: [...frame.ascii.style.ink], inkFar: [...frame.ascii.style.inkFar] }
      };
      // While the visitor pushes, it looks where they are going
      const lean = gate.lean(performance.now());
      if (lean > 0) lookUp(frame, lean);
    }
  };
  whaleCrew.add(crew);
  gestureClaims.add(claim);
  addEventListener('scroll', onScroll, { passive: true });

  const unregister = registerFilm('breach', {
    chapter: 'contact',
    get duration() { return durationOf(viewNow()); },
    seek(seconds) {
      if (seconds === null) { film?.settle(); return; }
      (film ?? launch(true))?.show(filmTime(seconds, viewNow()));
    }
  });

  return {
    press() {
      if (film || guard) return;
      if (motion.matches) { toCover(home); return; }
      launch();
    },
    holding: () => !!film || !!guard || !!tail,
    leave() {
      if (gone) return;
      gone = true;
      film?.settle();
      letGo();
      clearTimeout(letting);
      tail = null;
      unregister();
      whaleCrew.delete(crew);
      gestureClaims.delete(claim);
      removeEventListener('scroll', onScroll);
    }
  };
}

/** The pupil of the near whale goes to the light above, by `amount`. */
function lookUp(frame: WhaleFrame, amount: number) {
  const w = frame.whales[0], tail = qRotate(w.quaternion, [0, 0, 1]), back = qRotate(w.quaternion, [0, 1, 0]);
  const [x, y] = gazeToward(0, -400, 300, [tail[0], -tail[1]], [back[0], -back[1]]);
  const eye = frame.ascii.bodies.whales[0].material.uniforms.uEye.value as THREE.Vector4;
  eye.y = mix(eye.y, x, amount);
  eye.z = mix(eye.z, y, amount);
}

/**
 * From Contact to the cover, in one step that nobody sees. The chapter being left is kept in the
 * history as the reader left it, so Back returns to it; the cover is one new entry with no hash.
 */
function toCover(home: HTMLElement | null) {
  const reading = { id: 'contact', offset: Math.max(0, window.scrollY - (home ? home.getBoundingClientRect().top + window.scrollY : window.scrollY)) };
  history.replaceState({ ...history.state, cvReading: reading }, '', '#contact');
  history.pushState({ ...history.state, cvReading: { id: 'home', offset: 0 } }, '', location.pathname + location.search);
  if (globeScrollGeometry.playing || globeScrollGeometry.controlledY !== null) globeScrollGeometry.release?.();
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  // Nothing in the chapter below keeps the focus, and the next Tab starts from the top of the page
  const top = document.body, tabs = top.getAttribute('tabindex');
  top.setAttribute('tabindex', '-1');
  top.focus({ preventScroll: true });
  top.blur();
  if (tabs === null) top.removeAttribute('tabindex'); else top.setAttribute('tabindex', tabs);
}

interface Film {
  /** One frame at film second `t`. */
  show(t: number): void;
  /** End it, by the shortest way, in half a second. */
  wayOut(): void;
  /** End it now. */
  settle(): void;
  /** The longest the page went without a frame, over the last few (ms). */
  readonly stall: number;
  engrave(frame: WhaleFrame): void;
  readonly drawing: boolean;
  /** It ended on the cover. */
  readonly landed: boolean;
  /** And its whales are the live swim's again. */
  readonly letGo: boolean;
}

function createFilm(live: { whales: StartPose[]; style: AsciiStyle } | null, held: boolean, ended: (root: RootScrollHold, atOnce: boolean) => void): Film {
  const view = viewNow(), from = window.scrollY;
  const root = holdRootScroll(document.documentElement.style);
  const geometry: OceanGeometry = {
    journeyStart: globeScrollGeometry.start,
    journeyTravel: globeScrollGeometry.travel,
    maxScroll: Math.max(1, document.documentElement.scrollHeight - view.height),
    viewHeight: view.height
  };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const page = createPage(), marks = createMarks(shedFrom(view)), crossings = [newCrossing(0), newCrossing(1)];
  let t = 0, jumped = false, over = false, raf = 0;
  let began = performance.now(), ticked = began, stall = 0, ending = 0, after = 0;
  let out: { from: number; to: number; at: number } | null = null;

  const show = (next: number) => {
    if (over) return;
    t = next;
    seaFilm.active = true;
    seaFilm.y = Math.min(from, scrollAtDepth(depthAt(t), geometry));
    seaFilm.lattice = latticeAt(t, view, from);
    seaFilm.surface = surfaceAt(t, view);
    seaFilm.whales = pose;
    seaLook.blur = blurAt(t, view, from);
    seaLook.bed = bedAt(t);
    seaLook.clock = livedAt(t);
    [seaLook.heave, seaLook.reach] = heaveAt(t, view);
    // Under the surface again the live swim takes the whales back: the cover can call one up beside its
    // title while the film still draws its own (engrave)
    whalePassage.active = t < FREED_AT;
    whalePassage.mode = 'magnetic';
    whalePassage.reduced = false;
    // Any place in the middle of the passage: only "under way" is read from it
    whalePassage.progress = 0.5;
    whalePassage.blend = blendAt(t);
    whalePassage.stillness = stillnessAt(t);
    page.show(t);
    if (t >= JUMP_AT && !jumped) jump();
    notifyWhalePassage();
  };
  const jump = () => {
    jumped = true;
    page.cover();
    // The words of the cover need the ink of light water; the page has not seen the water change
    applyAbyssPalette(0);
    toCover(page.contact);
  };
  const tick = () => {
    raf = 0;
    if (over) return;
    const now = performance.now();
    stall = Math.max(now - ticked, stall * 0.8);
    ticked = now;
    if (out) {
      const u = Math.min(1, (now - out.at) / (WAY_OUT * 1000));
      show(mix(out.from, out.to, u * (2 - u)));
      if (u >= 1) { finish(false); return; }
    } else {
      const elapsed = (now - began) / 1000;
      show(filmTime(elapsed, view));
      if (elapsed >= durationOf(view)) { finish(false); return; }
    }
    raf = requestAnimationFrame(tick);
  };

  /** Everything back as the page keeps it, at Contact or on the cover. */
  function finish(atOnce: boolean, navigate = true) {
    if (over) return;
    if (navigate && landsOn(t) === 'cover' && !jumped) jump();
    over = true;
    ending = performance.now();
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    removeEventListener('pagehide', settle);
    removeEventListener('popstate', onHistory, true);
    motion.removeEventListener('change', settle);
    document.removeEventListener('visibilitychange', settle);
    document.removeEventListener('webglcontextlost', settle, true);
    page.restore();
    marks.dispose();
    releaseSea();
    seaLook.blur = seaLook.bed = seaLook.heave = 0;
    whalePassage.active = false;
    whalePassage.progress = whalePassage.blend = whalePassage.stillness = 0;
    notifyWhalePassage();
    ended(root, atOnce);
  }
  const settle = () => finish(true);
  const onResize = () => { if (window.innerWidth !== view.width) finish(true); };
  const pose = (seconds: number) => whalesAt(t, seconds, view, live?.whales ?? null);
  // Back or Forward: the chapter controller goes where the history says
  const onHistory = () => finish(true, false);
  addEventListener('resize', onResize);
  addEventListener('pagehide', settle);
  addEventListener('popstate', onHistory, true);
  motion.addEventListener('change', settle);
  document.addEventListener('visibilitychange', settle);
  document.addEventListener('webglcontextlost', settle, true);

  show(0);
  if (!held) raf = requestAnimationFrame(() => { began = performance.now(); tick(); });

  return {
    show,
    settle,
    wayOut() {
      if (out || over) return;
      out = { from: t, to: landsOn(t) === 'contact' ? 0 : LENGTH, at: performance.now() };
    },
    get stall() { return stall; },
    get landed() { return over && jumped; },
    get letGo() { return after >= HANDOVER; },
    get drawing() { return !over && marks.count > 0; },
    engrave(frame) {
      if (over) {
        // On the clock of the eye's own approach, which slows with a slow page (whaleEye.ts): what
        // counts is not how long it has been but how near the live whale has come
        const now = performance.now();
        after += Math.min(0.1, (now - ending) / 1000);
        ending = now;
      }
      if (t >= FREED_AT) {
        const film = whalesAt(t + after, frame.seconds, view, null).whales;
        frame.whales.forEach((w, i) => {
          handOver(w as StartPose, film[i], after, view, crossings[i]);
          w.visible = true;
          frame.ascii.setWhale(i, w);
        });
      }
      if (over) return;
      const { ascii } = frame, style = ascii.style;
      // From the look the whales had to the film's own, and on into the cover's
      const w = Math.min(ramp(0, 0.55, t), 1 - ramp(LENGTH - 0.6, LENGTH, t)), early = 1 - ramp(0, 0.55, t);
      const was = live?.style;
      const opacity = was ? mix(style.opacity, was.opacity, early) : style.opacity;
      ascii.setStyle({
        opacity: opacity * whaleLook.opacity(t),
        farFade: mix(was && early > 0 ? was.farFade : style.farFade, whaleLook.farFade(t), w),
        inkFar: style.inkFar.map((c, i) => mix(c, style.ink[i], 0.6 * w)) as AsciiStyle['inkFar']
      });
      ascii.clearDepthBaseline();
      // What is still in the water is seen through it
      const line = edgeAt(throughX(t, view), t, view), under = ramp(3.2, 3.45, t) * (1 - ramp(4.95, 5.25, t));
      if (under > 0) ascii.setVeil([{ left: 0, top: line, width: view.width, height: view.height - line }], mix(0.55, 0.61, ramp(4.35, 4.55, t)) * under);
      const eye = ascii.bodies.whales[0].material.uniforms.uEyeAt.value as THREE.Vector4, wide = whaleLook.eye(t);
      eye.z = mix(eye.z, HANG_EYE, wide);
      ascii.setIrisGain(whaleLook.iris(t));
      if (whaleLook.up(t) > 0) lookUp(frame, whaleLook.up(t));
      marks.draw(t, view, frame, page.letters);
    }
  };
}

// ---- What is on the page in front of the water ----------------------------------------------------

interface Letter { x: number; y: number; size: number }
function createPage() {
  const contact = document.getElementById('contact');
  const chrome = Array.from(document.querySelectorAll<HTMLElement>('.fixed-top-controls, .depth-gauge'));
  const stage = document.querySelector<HTMLElement>('[data-hero-stage]');
  const cue = stage?.querySelector<HTMLElement>('[data-hero-chrome]') ?? null;
  const type = Array.from(stage?.querySelectorAll<HTMLElement>('[data-hero-letter]') ?? []);
  /** Inline opacities as the page had them, given back exactly. */
  const saved = new Map<HTMLElement, { opacity: string; bare: boolean }>();
  const fade = (el: HTMLElement | null, value: number) => {
    if (!el) return;
    if (!saved.has(el)) saved.set(el, { opacity: el.style.opacity, bare: !el.hasAttribute('style') });
    const next = value >= 1 ? '1' : value <= 0 ? '0' : value.toFixed(3);
    if (el.style.opacity !== next) el.style.opacity = next;
  };
  const words = Array.from(contact?.querySelectorAll<HTMLElement>('.ascii-visual') ?? [])
    .flatMap((el, i) => (el.childNodes.length === 1 && el.firstChild instanceof Text && el.firstChild.data.trim() ? [{ node: el.firstChild, text: el.firstChild.data, chars: Array.from(el.firstChild.data), seed: i }] : []));
  let lastScramble = 0;
  const scramble = (p: number) => {
    const step = Math.round(p * 12);
    if (step === lastScramble) return;
    lastScramble = step;
    for (const w of words) {
      // Characters give way one by one to the water's, the decode the chapter arrived with, backwards
      w.node.data = step ? w.chars.map((c, i) => (c === ' ' || hash(w.seed * 31 + i, 3) > step / 12 ? c : ENCRYPTED_CHARSET[Math.floor(hash(i + step * 7, w.seed) * ENCRYPTED_CHARSET.length)])).join('') : w.text;
    }
  };
  const letters: Letter[] = [];
  let covered = false, typed = false;
  return {
    contact,
    letters,
    show(t: number) {
      const copy = pageAt.copy(t);
      if (!covered) { scramble(pageAt.scramble(t)); fade(contact, copy); }
      chrome.forEach((el) => fade(el, pageAt.chrome(t)));
      if (!covered || !stage) return;
      if (t < TITLE_AT) { fade(stage, 0); return; }
      if (!typed) {
        typed = true;
        for (const el of type) { const r = el.getBoundingClientRect(); letters.push({ x: r.left + r.width / 2, y: r.top + r.height * 0.56, size: CELL }); }
      }
      type.forEach((el, i) => fade(el, pageAt.letter(t, i, type.length)));
      fade(cue, pageAt.cue(t));
      fade(stage, 1);
    },
    /** The cover is about to be the page under the film: keep it out of sight. */
    cover() {
      covered = true;
      scramble(0);
      fade(stage, 0);
    },
    restore() {
      scramble(0);
      for (const [el, was] of saved) {
        el.style.opacity = was.opacity;
        if (was.bare && !el.getAttribute('style')) el.removeAttribute('style');
      }
      saved.clear();
    }
  };
}

// ---- The characters the film adds ------------------------------------------------------------------

/** Points on the whales' canvas, in the renderer's own characters: one draw behind the animals, one before them. */
function createMarks(shed: Shed) {
  const marks = newMarks(), tiles = Float32Array.from([...FILM_GLYPHS], (c) => glyphIndex(c));
  const place = new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 3), 3), look = new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 3), 3);
  place.setUsage(THREE.DynamicDrawUsage);
  look.setUsage(THREE.DynamicDrawUsage);
  const part = () => new THREE.BufferGeometry().setAttribute('position', place).setAttribute('look', look);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uView: { value: new THREE.Vector2(1, 1) }, uRatio: { value: 1 }, uAtlas: { value: null }, uCols: { value: 8 }, uTile: { value: new THREE.Vector2(6, 10) }, uInk: { value: new THREE.Vector3() }, uPale: { value: new THREE.Vector3() }, uDark: { value: new THREE.Vector3() }, uFront: { value: new THREE.Vector3(62, 120, 170).divideScalar(255) }, uBack: { value: new THREE.Vector3(122, 180, 220).divideScalar(255) }, uBody: { value: null }, uHide: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 look;
      uniform vec2 uView;
      uniform float uRatio;
      varying vec3 vLook;
      void main() {
        // On whole device pixels: a character between two pixels is a smudge
        vec2 at = floor(position.xy * uRatio + 0.5) / uRatio;
        gl_Position = vec4(at.x / uView.x * 2.0 - 1.0, 1.0 - at.y / uView.y * 2.0, 0.0, 1.0);
        gl_PointSize = floor(position.z * uRatio + 0.5);
        vLook = look;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform float uCols;
      uniform vec2 uTile;
      uniform vec3 uInk, uPale, uDark, uFront, uBack;
      uniform sampler2D uBody;
      uniform vec2 uView;
      uniform float uRatio, uHide;
      varying vec3 vLook;
      void main() {
        // The tile stands in the middle of the square point, as tall as it is
        vec2 p = vec2((gl_PointCoord.x - 0.5) * uTile.y / uTile.x + 0.5, gl_PointCoord.y);
        if (p.x < 0.0 || p.x > 1.0) discard;
        vec2 sheet = vec2(textureSize(uAtlas, 0));
        vec2 at = (vec2(mod(vLook.y, uCols), floor(vLook.y / uCols)) + clamp(p, 0.02, 0.98)) * uTile;
        float a = min(1.0, texture2D(uAtlas, at / sheet).a * 1.25) * vLook.x;
        // The animal is only its characters, so what stands behind it has to be kept from showing through
        if (uHide > 0.5) a *= 1.0 - smoothstep(0.2, 0.6, texture2D(uBody, gl_FragCoord.xy / (uView * uRatio)).a);
        if (a < 0.01) discard;
        vec3 tone = vLook.z < -1.0 ? mix(uDark, uFront, -vLook.z - 1.0) : vLook.z < 0.0 ? mix(uInk, uDark, -vLook.z)
          : vLook.z > 1.0 ? mix(uPale, uBack, vLook.z - 1.0) : mix(uInk, uPale, vLook.z);
        gl_FragColor = vec4(tone * a, a);
      }`
  });
  const veiled = material.clone();
  veiled.uniforms.uHide.value = 1;
  const behind = new THREE.Points(part(), veiled), before = new THREE.Points(part(), material);
  behind.frustumCulled = before.frustumCulled = false;
  let on = false;
  return {
    get count() { return marks.count; },
    draw(t: number, view: View, frame: WhaleFrame, letters: readonly Letter[]) {
      marksAt(t, view, shed, marks);
      // A letter of the cover comes as the water's characters first, and is type once they go
      letters.forEach((l, i) => {
        const p = pageAt.letter(t, i, letters.length), k = marks.count * MARK;
        if (p <= 0 || p >= 1 || marks.count >= MAX_MARKS) return;
        marks.data.set([l.x, l.y, l.size, 0.8 * Math.sin(Math.PI * p) ** 0.7, Math.floor(hash(i + Math.floor(t * 14) * 13, 51) * FILM_GLYPHS.length), 0], k);
        marks.count++;
      });
      const { ascii, ink } = frame, glyphs = ascii.glyphs, d = marks.data, P = place.array as Float32Array, L = look.array as Float32Array;
      for (let i = 0; i < marks.count; i++) {
        const k = i * MARK, j = i * 3;
        P[j] = d[k]; P[j + 1] = d[k + 1]; P[j + 2] = d[k + 2];
        L[j] = d[k + 3]; L[j + 1] = tiles[d[k + 4]]; L[j + 2] = d[k + 5];
      }
      behind.geometry.setDrawRange(0, marks.behind);
      before.geometry.setDrawRange(marks.behind, marks.count - marks.behind);
      behind.visible = marks.behind > 0;
      before.visible = marks.count > marks.behind;
      place.needsUpdate = look.needsUpdate = true;
      for (const { uniforms: u } of [veiled, material]) {
        u.uView.value.set(view.width, view.height);
        u.uRatio.value = (glyphs.tileH || 10) / ascii.style.cellH;
        u.uAtlas.value = glyphs.texture;
        u.uCols.value = glyphs.cols;
        u.uTile.value.set(glyphs.tileW, glyphs.tileH);
        u.uInk.value.set(mix(46, 160, ink) / 255, mix(121, 194, ink) / 255, mix(192, 218, ink) / 255);
        u.uPale.value.set(mix(240, 196, ink) / 255, mix(249, 222, ink) / 255, mix(253, 238, ink) / 255);
        u.uDark.value.set(24 / 255, 60 / 255, 89 / 255);
        u.uBody.value = ascii.bodies.mask;
      }
      if (!on) { ascii.underlay.add(behind); ascii.overlay.add(before); on = true; }
    },
    dispose() {
      marks.count = 0;
      for (const part of [behind, before]) { part.removeFromParent(); part.geometry.dispose(); }
      veiled.dispose();
      material.dispose();
    }
  };
}
