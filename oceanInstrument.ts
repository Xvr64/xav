/**
 * THE OCEAN IS AN INSTRUMENT (Interests). Xavier makes music; here the water does. The whale is
 * the drummer: each downstroke of its flukes sends one wave across the whole water, and every light
 * standing in it flares, and sounds, as the wave goes by. How far a light is from the flukes is when
 * it plays, how high it stands is what it plays (instrumentScore.ts). A tap in open water leaves a
 * light there; a tap on a light takes it back.
 *
 * It reads with the sound off. What is heard is only what the visitor has turned on, here or in the
 * Menu, through the page's one sound switch (waterVoices.ts, decodeAudio.ts). Nothing here has a
 * canvas or a loop: the lights and the wave are guests in the plankton's (plankton.ts), the whale is
 * posed in the whales' own frame (whaleCrew.ts), and both, like the notes, are read off one clock.
 */
import type { MomentScene } from './momentHost';
import { ambientCamera } from './ambientWhaleScene';
import { decodeSoundEnabled, disableDecodeSound, enableDecodeSound, onDecodeSoundChange } from './decodeAudio';
import {
  LEAD, MAX_LIGHTS, OPENING, STEP, STEPS, TAP_ENOUGH, TRAIL, TURN, astray, createScheduler, flashAt, glowIn, lastsFor, pitchOf,
  plankters, rungAt, rungForStep, settle, sinceStep, spotFor, strokeAt, swimOn, tune, voiceOf, waterFor, waveAt,
  waveSpeed, type Plankter, type Tail, type Water
} from './instrumentScore';
import { registerFilm } from './moments';
import { READING_ZONES_EVENT, fixedCopy, readingZones, whaleStage } from './oceanDirection';
import { GLYPH, TONE, joinPlankton, refreshGuests, type AddLight, type PlanktonGuest } from './plankton';
import { cellHash } from './planktonLife';
import { seaFilm } from './seaFilm';
import { isOpenWaterClick } from './sonarPing';
import { articulate, blendArticulation, orientWhale, qRotate, skinFrames, vNorm } from './whale3dPose';
import type { V3 } from './whale3dAnatomy';
import { whaleCrew, type WhaleCrew, type WhaleFrame } from './whaleCrew';
import { holdWay, turnAlong, type Way } from './whaleWay';
import { playWaterVoice, soundClock, stopWaterVoices } from './waterVoices';
import { openWater } from './whaleEye';

/** A light in the water: where it stands (CSS px in the chapter's screen), and when it plays what. */
interface Light {
  x: number; y: number; step: number; rung: number;
  /** When it was left there, and from where it was let go to drift onto its beat. */
  born: number; fromX: number; fromY: number;
}
/** What the visitor has made of it lasts as long as the visit: leaving the chapter does not undo it. */
let score: Light[] | null = null;
let scoreFor = '';
/** When they were last given places (seconds). */
let placed = -Infinity;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * t * (t * (t * 6 - 15) + 10); };
const seconds = () => performance.now() / 1000;
/** How far from copy a light must stand (CSS px; openWater). */
const REACH = 44;
/** How near a tap must be to a light to take it back. */
const TAKE = { touch: 26, mouse: 19 };
/** Reduced motion shows this one instant of the turn: the wave on the third step's arc, its light just struck. */
const STILL = 2 * STEP + 0.04;

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => motion.matches;
/** Whether the sound was turned on here: the Menu has the same switch, and what is chosen there is not ours to undo. */
let ours = false;
onDecodeSoundChange((on) => { if (!on) ours = false; });
// The still picture has nothing to hear, and its control is not offered (terminal.css): what it turned on goes off with it
motion.addEventListener('change', () => { if (still() && ours) disableDecodeSound(); });

// --- The drummer ---------------------------------------------------------------------------------

/**
 * The nearer whale, going down with its flukes in the air of the open water: they beat where the
 * wave begins, once a turn. It swims there from wherever it was and swims on when the visitor goes.
 */
const POSE = {
  wide: { length: 1180, nose: [-0.42, -0.86, -0.3] as V3, back: [0.62, 0.02, 0.78] as V3, depth: -0.1 },
  narrow: { length: 520, nose: [-0.3, -0.92, -0.26] as V3, back: [0.55, 0.05, 0.83] as V3, depth: -0.1 }
};
const drummer = (() => {
  let want = 0, amount = 0, water: Water | null = null, top = 0, scroll = 0, cut = false;
  let tail: Tail | null = null, way: Way | null = null, swum = 0, drawn = 0;
  const done = () => { whaleCrew.delete(crew); tail = way = null; };
  let beat: () => number = () => 0;
  let met: ((beat: number) => void) | null = null;
  const crew: WhaleCrew = {
    overlay: false,
    fullRate: false,
    step({ ascii, whales, seconds: clock, dt, width, height, reduced }: WhaleFrame) {
      const w = whales[0];
      if (!w?.visible || !water) { if (!want) { amount = 0; done(); } return; }
      // A film takes the whale from the pose it was last drawn in, and has it to itself from there
      if (!want && seaFilm.active) { amount = 0; done(); return; }
      // Going, it swims off from where it was on screen: the page can be a chapter away in one frame (Back)
      if (want) scroll = scrollY;
      const cutNow = reduced || cut, free = w.articulation;
      amount = cutNow ? want : clamp01(amount + (want ? dt / 2.8 : -dt / 1.1));
      if (met) {
        // Its own beat sets the clock: the stroke it is in runs on into the first of the turn
        const shown = tail?.stroke ?? free.stroke;
        let phase = shown;
        for (let i = 0; i < 6; i++) phase = shown - 0.18 * Math.sin(phase);
        met(phase / (2 * Math.PI));
        met = null;
      }
      const k = ease(amount), clear = ease(amount * 1.6), out = width < 851 ? 1 : 0, pose = width < 851 ? POSE.narrow : POSE.wide;
      const mine = articulate({ distance: beat(), stride: 1, effort: 1.05, powerStroke: 0.18, turn: 0.12, climb: -0.1 });
      // The drummer keeps the page's time, the free swimmer the whales' own, which slows with the frames
      const now = seconds(), elapsed = tail ? Math.max(0, want ? now - drawn : clock - swum) : 0;
      if (cutNow) tail = { stroke: mine.stroke, drum: mine.stroke, free: free.stroke };
      else tail = swimOn(tail ?? { stroke: free.stroke, drum: mine.stroke, free: free.stroke }, mine.stroke, free.stroke, !!want, elapsed);
      drawn = now;
      swum = clock;
      // While the pose is all the drummer's, whole beats are dropped: there are none to give back on leaving
      if (want && k >= 1) tail.stroke -= 2 * Math.PI * Math.round((tail.stroke - free.stroke) / (2 * Math.PI));
      if (!want && amount <= 0 && (cutNow || astray(tail) < 0.02)) { done(); return; }
      w.articulation = { ...blendArticulation(free, mine, k), stroke: tail.stroke };
      // It has swum back already; only its tail is still falling in with its own beat
      if (k <= 0) { way = null; ascii.setWhale(0, w); return; }
      // Out from behind the copy first (to the side of it, on a phone under it), then into the dive
      const camera = ambientCamera(width, height), z = pose.depth, far = (camera.z - z) / camera.z;
      const scale = (pose.length / camera.px) * far, quaternion = orientWhale(vNorm(pose.nose), pose.back);
      const rest = skinFrames({ ...mine, amplitude: 0 }).p, root = 46 * 4;
      const reach = qRotate(quaternion, [rest[root] * scale, rest[root + 1] * scale, rest[root + 2] * scale]);
      const at: V3 = [
        ((water.x / width) * 2 - 1) * camera.halfW * far - reach[0],
        (1 - ((water.y + top - scroll) / height) * 2) * camera.halfH * far - reach[1],
        z - reach[2]
      ];
      w.position = w.position.map((v, i) => v + (at[i] - v) * (i === out ? clear : k)) as V3;
      w.scale += (scale - w.scale) * k;
      way = k < 1 ? holdWay(way, w.quaternion, quaternion) : null;
      w.quaternion = way ? turnAlong(way, k) : quaternion;
      ascii.setWhale(0, w);
    }
  };
  return {
    pose: POSE,
    beat(to: Water, page: number, clock: () => number, meet: ((beat: number) => void) | null) {
      water = to; top = page; beat = clock; want = 1;
      if (meet) met = meet;
      whaleCrew.add(crew);
      whaleStage.refresh?.();
    },
    /** A film seeks: the whale is where it would be, not on its way. */
    cut(on: boolean) { cut = on; },
    rest() { want = 0; met = null; cut = false; whaleStage.refresh?.(); }
  };
})();

export function arrive(host: { changed(): void }): MomentScene {
  const section = document.getElementById('interests');
  const page = section?.closest('main') ?? section;

  let water = waterFor(innerWidth, innerHeight), top = 0, heights: number[] = [];
  let lines: { left: number; top: number; width: number; height: number }[] = [];
  let wave: Plankter[] = [];
  const open = (x: number, y: number) => openWater(lines, x, y, REACH);

  /** When the flukes were last at the bottom of their stroke, and when the first wave leaves them. */
  let origin = NaN, begins = Infinity;
  let film: number | null = null;
  let leaving = 0, arrived = seconds();
  let chosen: number | null = null;

  const place = (step: number, rung: number, now: number): Light | null => {
    const at = spotFor(water, heights, open, step, rung, score ?? []);
    return at && { ...at, step, rung: rungAt(heights, at.y), born: now, fromX: at.x, fromY: at.y };
  };
  /** Where the copy, the flukes and the lights are on this screen. Reads the layout: on arrival and on resize only. */
  const lay = () => {
    const box = section?.getBoundingClientRect();
    top = Math.round((box?.bottom ?? innerHeight) + scrollY - innerHeight);
    const down = scrollY - top;
    lines = readingZones.read().map((r) => ({ left: r.left, top: r.top + down, width: r.width, height: r.height }));
    water = waterFor(innerWidth, innerHeight, lines.reduce((foot, l) => Math.max(foot, l.top + l.height), 0) || undefined);
    // The depth gauge's box is its strokes; the chapter's name stands to their left
    for (const r of fixedCopy.rects) { const name = r.height > 100 ? 72 : 0; lines.push({ left: r.left - name, top: r.top, width: r.width + name, height: r.height }); }
    heights = tune(water, open);
    wave = plankters(water, top, lines);
    const key = `${innerWidth}x${innerHeight}`;
    if (!score || scoreFor !== key) {
      // Another screen is other water: every light keeps its beat and finds a new place on it
      const before = score?.map((l) => [l.step, l.rung] as const) ?? OPENING;
      score = [];
      for (const [step, rung] of before) { const l = place(step, rung, -Infinity); if (l) score.push(l); }
      scoreFor = key;
      placed = seconds();
    }
  };

  const time = () => film ?? (still() ? STILL : seconds());
  /** The clock the whale beats to. */
  const beat = () => strokeAt(Number.isFinite(origin) ? (time() - origin) / TURN : 0);
  /** A whale that comes late (its context was lost) finds the clock running, and falls in with it. */
  const meet = (turn: number) => { if (!Number.isFinite(origin)) begin(turn); };
  const begin = (turn: number) => {
    if (still()) { origin = begins = 0; return; }
    origin = seconds() - turn * TURN;
    // The first wave leaves the flukes once they are nearly where it starts from
    begins = origin + TURN * (turn > 0.4 ? 2 : 1);
  };

  // --- What is seen ---
  let faded = 1;
  const drawWave = (now: number, down: number, add: AddLight) => {
    if (now < begins) return;
    const turns = (now - origin) / TURN, first = Math.floor(turns);
    const speed = waveSpeed(water);
    // This turn's wave, and what the last one is still leaving behind
    for (let n = first; n >= first - 1; n--) {
      if (origin + n * TURN < begins - 1e-3) continue;
      const r = waveAt(water, turns - n), lasts = lastsFor(water, turns - n) * faded;
      if (lasts <= 0) continue;
      let i = 0, b = wave.length;
      while (i < b) { const m = (i + b) >> 1; if (wave[m].d <= r) i = m + 1; else b = m; }
      for (i--; i >= 0; i--) {
        const p = wave[i], since = (r - p.d) / speed;
        if (since > TRAIL) break;
        const glow = glowIn(since, p.fade);
        if (glow < 0.03) continue;
        add(p.x, p.y + down, glow * p.light * lasts, p.glyph, since < 0.12 ? TONE.pale : since < 0.4 ? TONE.cyan : TONE.blue);
      }
    }
  };
  const drawLight = (l: Light, now: number, down: number, add: AddLight) => {
    const age = now - l.born;
    const drift = still() ? 1 : ease(age / 0.7);
    const x = l.fromX + (l.x - l.fromX) * drift, y = l.fromY + (l.y - l.fromY) * drift + down;
    let since = sinceStep(now, origin, l.step), hit = now - since;
    // The first wave is what lights the opening pattern; a light just left answers its own tap
    if (hit < begins - LEAD || !(hit > l.born)) { since = age - LEAD; hit = l.born; }
    const lit = Number.isFinite(l.born) || still() ? 1 : clamp01((now - (begins + l.step * STEP)) / 0.12);
    const flash = flashAt(since) * faded;
    add(x, y, 0.6 * lit * (1 - flash) * faded, GLYPH.plus, TONE.placed);
    if (flash <= 0 || since > 1.2) return;
    add(x, y, flash, GLYPH.star, TONE.struck);
    // Its glow, wider than one glyph's own
    for (let i = 0; i < 4; i++) add(x + (i & 1 ? 6 : -6), y + (i & 2 ? 6 : -6), flash * 0.42, GLYPH.dot, TONE.placed);
    const t = Math.max(0, since), voice = voiceOf(l.rung);
    // What spreads from it dims before it reaches a line of copy
    const spill = (px: number, py: number, light: number, glyph: number, tone: number) =>
      add(px, py, light * (0.1 + 0.9 * clamp01((open(px, py - down) - 0.025) / 0.035)), glyph, tone);
    if (voice === 'drum') {
      // Ragged, like everything the water draws: a ripple, not a ring
      const spread = 1 - (1 - clamp01(t / 0.62)) ** 2, n = 18;
      for (let i = 0; i < n; i++) {
        const own = cellHash(i, l.step, 8), a = ((i + 0.7 * own) / n) * 6.2832, r = 14 + (34 + 12 * cellHash(i, l.step, 9)) * spread;
        spill(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.sqrt(flash) * (0.25 + 0.5 * own) * Math.min(1, t / 0.08), i % 3 ? GLYPH.dot : GLYPH.colon, TONE.cyan);
      }
    } else if (voice === 'click') {
      const r = 7 + 17 * (1 - (1 - clamp01(t / 0.3)) ** 2);
      for (let i = 0; i < 4; i++) spill(x + (i & 1 ? r : -r), y + (i & 2 ? r : -r), flash, GLYPH.colon, TONE.pale);
    } else {
      const away = Math.hypot(water.x - l.x, water.y - l.y) || 1, r = 10 + 40 * clamp01(t / 0.66);
      spill(x + ((water.x - l.x) / away) * r, y + ((water.y - l.y) / away) * r, Math.min(1, flash * 1.3), GLYPH.wave, TONE.pale);
    }
  };
  const drawChoice = (down: number, add: AddLight) => {
    if (chosen === null || !score) return;
    const on = score.filter((l) => l.step === chosen).pop();
    const at = on ?? place(chosen, rungForStep(chosen), 0);
    if (!at) return;
    if (!on) add(at.x, at.y + down, 0.5, GLYPH.plus, TONE.pale);
    for (let i = 0; i < 8; i++) add(at.x + Math.cos((i / 8) * 6.2832) * 18, at.y + down + Math.sin((i / 8) * 6.2832) * 18, 0.5, GLYPH.dot, TONE.pale);
  };

  // --- What is heard ---
  const notes = createScheduler();
  let ahead = 0, playing = false;
  const hush = () => { if (playing) { stopWaterVoices(); notes.reset(); playing = false; } };
  const play = () => {
    const clock = still() || leaving || film !== null ? null : soundClock();
    if (!clock || !score) { hush(); return; }
    const now = seconds(), gap = clock.time - clock.lag - now;
    // The sound's clock ticks in blocks: its distance from the page's is followed, not copied
    if (!playing || Math.abs(gap - ahead) > 0.06) { hush(); ahead = gap; playing = true; }
    else ahead += (gap - ahead) * 0.05;
    notes.due(now, origin, (step, at) => {
      if (at < begins - 1e-3) return;
      const said = new Set<number>();
      for (const l of score!) if (l.step === step && at > l.born && !said.has(l.rung)) {
        said.add(l.rung);
        playWaterVoice(voiceOf(l.rung), pitchOf(l.rung), at + ahead, step % 4 ? 0.82 : 1);
      }
    }, 0.15 + clock.lag);
  };

  const guest: PlanktonGuest = {
    step(now, scroll, add) {
      if (!score) return;
      // No whale to set the clock (no WebGL left for it): the water keeps time by itself
      if (!Number.isFinite(origin) && now - arrived > 0.8) begin(0);
      if (leaving) {
        faded = clamp01(1 - (now - leaving) / 0.35);
        if (!faded) { gone?.(); gone = null; return; }
      } else play();
      const t = film ?? (still() ? STILL : now), down = top - scroll;
      drawWave(t, down, add);
      for (const l of score) drawLight(l, t, down, add);
      drawChoice(down, add);
    }
  };

  // --- What the visitor does ---
  const changed = () => { if (still()) refreshGuests(); };
  const leaveLight = (l: Light) => {
    score!.push(l);
    if (score!.length > MAX_LIGHTS) score!.shift();
    // It answers at once, then waits for the wave
    const clock = still() ? null : soundClock();
    if (clock) playWaterVoice(voiceOf(l.rung), pitchOf(l.rung), clock.time, 0.9);
    changed();
  };
  const toggleStep = (step: number) => {
    const on = score!.map((l) => l.step).lastIndexOf(step);
    if (on >= 0) { score!.splice(on, 1); changed(); return; }
    const l = place(step, rungForStep(step), seconds());
    if (l) leaveLight(l);
  };
  // The keyboard's way in: the arrows go from beat to beat, L leaves a light there. What the eye sees
  // of it is the ring in the water; this is the same for the ear.
  const control = document.querySelector<HTMLElement>('[data-moment-keys="instrument"]');
  const help = document.createElement('span'), said = document.createElement('span');
  help.id = 'instrument-keys';
  help.hidden = true;
  help.textContent = 'Left and Right choose a beat in the water, L leaves a light on it or takes it back, Escape lets go.';
  said.className = 'sr-only';
  said.setAttribute('role', 'status');
  const say = (step: number | null) => {
    const on = step === null ? undefined : score?.filter((l) => l.step === step).pop();
    said.textContent = step === null ? '' : `Beat ${step + 1} of ${STEPS}, ${on ? `${voiceOf(on.rung)} light` : 'no light'}`;
  };
  const choose = (step: number | null) => { chosen = step; say(step); changed(); };
  let pressed: { x: number; y: number } | null = null;
  // A press that lets go of a selection has done its work: by the click there is none left to see
  const onDown = (e: PointerEvent) => { pressed = e.isPrimary && e.button === 0 && !String(getSelection() ?? '') ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = (e: MouseEvent) => {
    const from = pressed;
    pressed = null;
    if (!score || !joined || e.button || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 10) return;
    // Behind a dialog or the console the water is not being played
    if (document.querySelector('[aria-modal="true"]') || !isOpenWaterClick(e.target, String(getSelection() ?? ''))) return;
    const x = e.clientX, y = e.clientY + scrollY - top;
    if (open(x, y) < TAP_ENOUGH) return;
    const reach = (e as PointerEvent).pointerType === 'mouse' ? TAKE.mouse : TAKE.touch;
    let near = -1, d = reach;
    score.forEach((l, i) => { const away = Math.hypot(l.x - x, l.y - y); if (away < d) { d = away; near = i; } });
    if (near >= 0) { score.splice(near, 1); changed(); return; }
    const at = settle(water, open, x, y);
    if (at) leaveLight({ ...at, rung: rungAt(heights, at.y), born: seconds(), fromX: x, fromY: y });
  };
  const onBlur = (e: FocusEvent) => {
    if (chosen === null || !(e.target instanceof Element) || !e.target.closest('[data-moment-keys="instrument"]')) return;
    choose(null);
  };
  // A hidden tab has no frames: what was already handed to the sound is taken back here
  const onHide = () => { if (document.hidden) hush(); };
  const onMotion = () => { hush(); choose(null); begin(0); whaleStage.refresh?.(); refreshGuests(); };
  const onResize = () => { lay(); drummer.beat(water, top, beat, null); changed(); };
  // On another screen the words are found a moment after it: lights that have just been given places
  // among the old ones are given them again. At any other time a visitor's lights stay where they are
  const onWords = () => { if (seconds() - placed < 2) scoreFor = ''; onResize(); };

  lay();
  if (still()) begin(0);
  control?.parentElement?.append(help, said);
  control?.setAttribute('aria-describedby', help.id);
  control?.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight L');
  let gone = joinPlankton(guest);
  const joined = !!gone;
  if (joined) drummer.beat(water, top, beat, meet);
  // The water goes on past the page's column on a wide screen. The column listens for itself too: iOS
  // sends no click for plain water to the document alone (one that has been answered is not answered twice)
  const waters = [page, document];
  for (const w of waters) { w?.addEventListener('pointerdown', onDown as EventListener, { passive: true }); w?.addEventListener('click', onClick as EventListener); }
  document.addEventListener('focusout', onBlur);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('resize', onResize);
  addEventListener(READING_ZONES_EVENT, onWords);
  motion.addEventListener('change', onMotion);
  const quiet = onDecodeSoundChange(() => host.changed());
  const unfilm = registerFilm('instrument', {
    chapter: 'interests',
    duration: 2 * TURN,
    seek(t) {
      film = t;
      if (t === null) { drummer.cut(false); begin(0); } else { origin = begins = 0; drummer.cut(true); }
    }
  });

  return {
    leave() {
      leaving = seconds();
      if (playing) hush(); else stopWaterVoices();
      drummer.rest();
      for (const w of waters) { w?.removeEventListener('pointerdown', onDown as EventListener); w?.removeEventListener('click', onClick as EventListener); }
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('visibilitychange', onHide);
      removeEventListener('resize', onResize);
      removeEventListener(READING_ZONES_EVENT, onWords);
      motion.removeEventListener('change', onMotion);
      quiet();
      unfilm();
      help.remove();
      said.remove();
      control?.removeAttribute('aria-describedby');
      control?.removeAttribute('aria-keyshortcuts');
      if (still() || document.hidden) { gone?.(); gone = null; }
    },
    press() {
      if (decodeSoundEnabled()) disableDecodeSound(); else if (!still()) void enableDecodeSound().then((on) => { ours = on; });
    },
    key(e) {
      if (!score || !joined || still() || e.altKey || e.ctrlKey || e.metaKey) return false;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const by = e.key === 'ArrowRight' ? 1 : -1;
        choose(chosen === null ? (by > 0 ? 0 : STEPS - 1) : (chosen + by + STEPS) % STEPS);
        return true;
      }
      // Enter and Space are always the control's own: they do what it says
      if (chosen === null) return false;
      if (e.key.toLowerCase() === 'l') { if (!e.repeat) { toggleStep(chosen); say(chosen); } return true; }
      if (e.key === 'Escape') { choose(null); return true; }
      return false;
    },
    label: () => (decodeSoundEnabled() ? 'silence it' : 'hear it')
  };
}
