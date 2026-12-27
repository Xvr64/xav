/**
 * THE OCEAN IS AN INSTRUMENT (Interests). Xavier makes music; here the water does. The whale is
 * the drummer: each downstroke of its flukes sends one wave across the whole water, and every light
 * standing in it flares, and sounds, as the wave goes by. How far a light is from the flukes is when
 * it plays, how high it stands is what it plays (instrumentScore.ts). A tap in open water leaves a
 * light there; a tap on a light takes it back.
 *
 * It reads with the sound off. What is heard is only what the visitor has turned on, here or in the
 * Menu, through the page's one sound switch (decodeAudio.ts). Nothing here has a canvas or a loop:
 * the lights and the wave are guests in the plankton's (plankton.ts), the whale is posed in the
 * whales' own frame (whaleCrew.ts), and both, like the notes, are read off one clock.
 */
import type { MomentScene } from './momentHost';
import { ambientCamera } from './ambientWhaleScene';
import { decodeSoundEnabled, disableDecodeSound, enableDecodeSound, onDecodeSoundChange, playWaterVoice, soundClock, stopWaterVoices } from './decodeAudio';
import {
  LEAD, MAX_LIGHTS, OPENING, STEP, STEPS, TURN, createScheduler, flashAt, pitchOf, rungAt, rungForStep, settle, sinceStep,
  spotFor, stepAt, strokeAt, tune, turnOfStroke, voiceOf, waterFor, waveAt, type Water
} from './instrumentScore';
import { registerFilm } from './moments';
import { fixedCopy, readingZones, whaleStage } from './oceanDirection';
import { GLYPH, TONE, joinPlankton, refreshGuests, type AddLight, type PlanktonGuest } from './plankton';
import { CELL_H, CELL_W, SHARE, cellHash } from './planktonLife';
import { isOpenWaterClick } from './sonarPing';
import { articulate, blendArticulation, orientWhale, qRotate, qSlerp, skinFrames, vNorm, type Quat } from './whale3dPose';
import type { V3 } from './whale3dAnatomy';
import { whaleCrew, type WhaleCrew, type WhaleFrame } from './whaleCrew';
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

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * t * (t * (t * 6 - 15) + 10); };
const seconds = () => performance.now() / 1000;
/** How far from copy a light must stand (CSS px; openWater). */
const REACH = 44;
/** How near a tap must be to a light to take it back. */
const TAKE = { touch: 26, mouse: 19 };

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
  let want = 0, amount = 0, off = 0, water: Water | null = null, top = 0, cut = false;
  let beat: () => number = () => 0;
  let met: ((beat: number) => void) | null = null;
  const crew: WhaleCrew = {
    overlay: false,
    fullRate: false,
    step({ ascii, whales, dt, width, height, reduced }: WhaleFrame) {
      const w = whales[0];
      if (!w?.visible || !water) return;
      const cutNow = reduced || cut;
      amount = cutNow ? want : clamp01(amount + (want ? dt / 2.8 : -dt / 1.1));
      if (!want && amount <= 0) { whaleCrew.delete(crew); return; }
      if (met) {
        // Its own beat sets the clock: the stroke it is in runs on into the first of the turn
        let phase = w.articulation.stroke;
        for (let i = 0; i < 6; i++) phase = w.articulation.stroke - 0.18 * Math.sin(phase);
        met(phase / (2 * Math.PI));
        met = null;
        off = 0;
      }
      const k = ease(amount), pose = width < 851 ? POSE.narrow : POSE.wide;
      const mine = articulate({ distance: beat(), stride: 1, effort: 1.05, powerStroke: 0.18, turn: 0.12, climb: -0.1 });
      const free = w.articulation;
      const between = (mine.stroke - free.stroke) % (2 * Math.PI);
      off = between + 2 * Math.PI * Math.round((off - between) / (2 * Math.PI));
      w.articulation = { ...blendArticulation(free, mine, k), stroke: free.stroke + off * k };
      const camera = ambientCamera(width, height), z = pose.depth, far = (camera.z - z) / camera.z;
      const scale = (pose.length / camera.px) * far, quaternion = orientWhale(vNorm(pose.nose), pose.back);
      const rest = skinFrames({ ...mine, amplitude: 0 }).p, tail = 46 * 4;
      const reach = qRotate(quaternion, [rest[tail] * scale, rest[tail + 1] * scale, rest[tail + 2] * scale]);
      const at: V3 = [
        ((water.x / width) * 2 - 1) * camera.halfW * far - reach[0],
        (1 - ((water.y + top - scrollY) / height) * 2) * camera.halfH * far - reach[1],
        z - reach[2]
      ];
      w.position = w.position.map((v, i) => v + (at[i] - v) * k) as V3;
      w.scale += (scale - w.scale) * k;
      w.quaternion = qSlerp(w.quaternion, quaternion, k) as Quat;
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

// --- The wave ------------------------------------------------------------------------------------

/** How long the longest-lit plankter the wave wakes stays lit, seconds. */
const TRAIL = 0.95;
/** The share of the water's plankters that answer it. */
const ANSWER = 0.42;

/** The plankters the wave will wake, nearest the flukes first: the same ones the whole visit. */
function plankters(water: Water, top: number, open: (x: number, y: number) => number) {
  const found: { d: number; x: number; y: number; light: number; fade: number; glyph: number }[] = [];
  const first = Math.floor(top / CELL_H);
  for (let r = first; r * CELL_H < top + water.height; r++) for (let c = 0; c * CELL_W < water.width; c++) {
    if (cellHash(c, r) >= SHARE * ANSWER) continue;
    const x = (c + 0.5) * CELL_W, y = (r + 0.5) * CELL_H - top;
    const clear = open(x, y);
    if (clear < 0.05) continue;
    const own = cellHash(c, r, 5), last = cellHash(c, r, 6);
    found.push({
      // Each answers in its own time, a hair late: a wave in water, not a circle drawn on it
      d: Math.hypot(x - water.x, y - water.y) + 16 * own,
      x, y,
      light: clear * (0.4 + 0.6 * cellHash(c, r, 7)),
      fade: 0.07 + 0.36 * last ** 4,
      glyph: Math.floor(cellHash(c, r, 4) * 6)
    });
  }
  return found.sort((a, b) => a.d - b.d);
}

export function arrive(host: { changed(): void }): MomentScene {
  const section = document.getElementById('interests');
  const page = section?.closest('main') ?? section;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => motion.matches;

  let water = waterFor(innerWidth, innerHeight), top = 0, heights: number[] = [];
  let lines: { left: number; top: number; width: number; height: number }[] = [];
  let wave: ReturnType<typeof plankters> = [];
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
    water = waterFor(innerWidth, innerHeight);
    const box = section?.getBoundingClientRect();
    top = Math.round((box?.bottom ?? innerHeight) + scrollY - innerHeight);
    const down = scrollY - top;
    lines = readingZones.read().map((r) => ({ left: r.left, top: r.top + down, width: r.width, height: r.height }));
    // The depth gauge's box is its strokes; the chapter's name stands to their left
    for (const r of fixedCopy.rects) { const name = r.height > 100 ? 72 : 0; lines.push({ left: r.left - name, top: r.top, width: r.width + name, height: r.height }); }
    heights = tune(water, open);
    wave = plankters(water, top, open);
    const key = `${innerWidth}x${innerHeight}`;
    if (!score || scoreFor !== key) {
      // Another screen is other water: every light keeps its beat and finds a new place on it
      const before = score?.map((l) => [l.step, l.rung] as const) ?? OPENING;
      score = [];
      for (const [step, rung] of before) { const l = place(step, rung, -Infinity); if (l) score.push(l); }
      scoreFor = key;
    }
  };

  const time = () => film ?? seconds();
  /** The clock the whale beats to. */
  const beat = () => strokeAt(still() || !Number.isFinite(origin) ? 0.05 : (time() - origin) / TURN);
  const begin = (turn: number) => {
    origin = seconds() - turn * TURN;
    // The first wave leaves the flukes once they are nearly where it starts from
    begins = origin + TURN * (turn > 0.4 ? 2 : 1);
  };

  // --- What is seen ---
  let faded = 1;
  const drawWave = (now: number, down: number, add: AddLight) => {
    if (now < begins) return;
    const turns = (now - origin) / TURN, first = Math.floor(turns);
    const speed = (water.pace * STEPS) / TURN;
    // This turn's wave, and what the last one is still leaving behind
    for (let n = first; n >= first - 1; n--) {
      if (origin + n * TURN < begins - 1e-3) continue;
      const r = waveAt(water, turns - n);
      let i = 0, b = wave.length;
      while (i < b) { const m = (i + b) >> 1; if (wave[m].d <= r) i = m + 1; else b = m; }
      for (i--; i >= 0; i--) {
        const p = wave[i], since = (r - p.d) / speed;
        if (since > TRAIL) break;
        const glow = Math.min(1, since / 0.05) * Math.exp(-Math.max(0, since - 0.05) / p.fade);
        if (glow < 0.03) continue;
        // It spreads thin on its way, as a wave does
        const spread = 1 / (1 + (0.6 * r) / (water.pace * STEPS));
        add(p.x, p.y + down, glow * p.light * spread * faded, p.glyph, since < 0.12 ? TONE.pale : since < 0.4 ? TONE.cyan : TONE.blue);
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
    const flash = still() ? 0 : flashAt(since) * faded;
    add(x, y, 0.6 * lit * (1 - flash) * faded, GLYPH.plus, TONE.placed);
    if (flash <= 0 || since > 1.2) return;
    add(x, y, flash, GLYPH.star, TONE.struck);
    // Its glow, wider than one glyph's own
    for (let i = 0; i < 4; i++) add(x + (i & 1 ? 6 : -6), y + (i & 2 ? 6 : -6), flash * 0.42, GLYPH.dot, TONE.placed);
    const t = Math.max(0, since), voice = voiceOf(l.rung);
    if (voice === 'drum') {
      // Ragged, like everything the water draws: a ripple, not a ring
      const spread = 1 - (1 - clamp01(t / 0.62)) ** 2, n = 18;
      for (let i = 0; i < n; i++) {
        const own = cellHash(i, l.step, 8), a = ((i + 0.7 * own) / n) * 6.2832, r = 14 + (34 + 12 * cellHash(i, l.step, 9)) * spread;
        add(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.sqrt(flash) * (0.25 + 0.5 * own) * Math.min(1, t / 0.08), i % 3 ? GLYPH.dot : GLYPH.colon, TONE.cyan);
      }
    } else if (voice === 'click') {
      const r = 7 + 17 * (1 - (1 - clamp01(t / 0.3)) ** 2);
      for (let i = 0; i < 4; i++) add(x + (i & 1 ? r : -r), y + (i & 2 ? r : -r), flash, GLYPH.colon, TONE.pale);
    } else {
      const away = Math.hypot(water.x - l.x, water.y - l.y) || 1, r = 10 + 40 * clamp01(t / 0.66);
      add(x + ((water.x - l.x) / away) * r, y + ((water.y - l.y) / away) * r, Math.min(1, flash * 1.3), GLYPH.wave, TONE.pale);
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
      const t = film ?? now, down = top - scroll;
      if (!still()) drawWave(t, down, add);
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
  let pressed: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => { pressed = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
  const onClick = (e: MouseEvent) => {
    const from = pressed;
    pressed = null;
    if (!score || !joined || e.button || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 10) return;
    // Behind a dialog or the console the water is not being played
    if (document.querySelector('[aria-modal="true"]') || !isOpenWaterClick(e.target, String(getSelection() ?? ''))) return;
    const x = e.clientX, y = e.clientY + scrollY - top;
    if (open(x, y) <= 0) return;
    const reach = (e as PointerEvent).pointerType === 'mouse' ? TAKE.mouse : TAKE.touch;
    let near = -1, d = reach;
    score.forEach((l, i) => { const away = Math.hypot(l.x - x, l.y - y); if (away < d) { d = away; near = i; } });
    if (near >= 0) { score.splice(near, 1); changed(); return; }
    const at = settle(water, open, x, y);
    if (at) leaveLight({ ...at, rung: rungAt(heights, at.y), born: seconds(), fromX: x, fromY: y });
  };
  const onBlur = (e: FocusEvent) => {
    if (chosen === null || !(e.target instanceof Element) || !e.target.closest('[data-moment-keys="instrument"]')) return;
    chosen = null;
    changed();
  };
  // A hidden tab has no frames: what was already handed to the sound is taken back here
  const onHide = () => { if (document.hidden) hush(); };
  const onResize = () => { lay(); drummer.beat(water, top, beat, null); changed(); };

  lay();
  let gone = joinPlankton(guest);
  const joined = !!gone;
  if (joined) drummer.beat(water, top, beat, begin);
  page?.addEventListener('pointerdown', onDown as EventListener, { passive: true });
  page?.addEventListener('click', onClick as EventListener);
  document.addEventListener('focusout', onBlur);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('resize', onResize);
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
      page?.removeEventListener('pointerdown', onDown as EventListener);
      page?.removeEventListener('click', onClick as EventListener);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('visibilitychange', onHide);
      removeEventListener('resize', onResize);
      quiet();
      unfilm();
      if (still() || document.hidden) { gone?.(); gone = null; }
    },
    press() {
      if (decodeSoundEnabled()) disableDecodeSound(); else void enableDecodeSound();
    },
    key(e) {
      if (!score || !joined || e.altKey || e.ctrlKey || e.metaKey) return false;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const by = e.key === 'ArrowRight' ? 1 : -1;
        chosen = chosen === null ? (by > 0 ? 0 : STEPS - 1) : (chosen + by + STEPS) % STEPS;
        changed();
        return true;
      }
      // Until a step is chosen, Enter is the control's own: it does what it says
      if (chosen === null) return false;
      if (e.key === 'Enter') { if (!e.repeat) toggleStep(chosen); return true; }
      if (e.key === 'Escape') { chosen = null; changed(); return true; }
      return false;
    },
    label: () => (decodeSoundEnabled() ? 'silence it' : 'hear it')
  };
}
