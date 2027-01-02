/**
 * WHALE SONG (Languages). Choose a language: its name lets go of its characters, and they become a
 * voice in the water, the greeting drawn as it is said (songShape.ts), while the whales turn to it.
 *
 * It is heard only because it was asked for. Choosing a language turns the page's sound on for that
 * greeting and off again after it, unless the visitor had it on. The names are the controls: nothing
 * is added to the chapter, and without this moment they are plain words again. What tells them from
 * plain words is a little of what choosing one sets free: once a visit, and again under the pointer,
 * a few characters rise from a name and go out.
 *
 * No canvas and no loop here: the song is a guest in the plankton's (plankton.ts), and the whales are
 * turned in their own frame (whaleCrew.ts).
 */
import { ambientCamera } from './ambientWhaleScene';
import { copyOnScreen } from './copyOnScreen';
import { CV_DATA } from './cvData';
import { decodeSoundEnabled, disableDecodeSound, enableDecodeSound, onDecodeSoundChange, soundingEngine } from './decodeAudio';
import type { MomentScene } from './momentHost';
import { registerFilm } from './moments';
import { whaleStage } from './oceanDirection';
import { openPlace, type Box } from './openPlace';
import { GLYPH, TONE, joinPlankton, refreshGuests, type AddLight } from './plankton';
import { cellHash } from './planktonLife';
import { seaFilm } from './seaFilm';
import { lookToward, saidAt, songOf, type Syllable } from './songShape';
import type { V3 } from './whale3dAnatomy';
import { whaleCrew, type WhaleCrew } from './whaleCrew';
import { openWater } from './whaleEye';
import { playSong, stopWaterVoices } from './waterVoices';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const seconds = () => performance.now() / 1000;

/** The characters leave the word, the voice says it, it stands in the water, it is gone (seconds). */
const LET_GO = 0.6, SAY = 1.7, STAND = 2.5, GO = 0.8;
const WHOLE = LET_GO + SAY + STAND + GO;
/** The hint: when it comes, once the names have all turned into English (nativeScript.ts), from one name to the next, and how long it lasts (seconds). */
const HINT_AFTER = 3.2, HINT_NEXT = 0.12, HINT = 1.2;
let hinted = false;
/** What reduced motion shows of it: all of it, said. */
const STILL = LET_GO + SAY + 0.4;

interface Song { said: Syllable[]; seed: number; from: Box; place: Box; top: number; at: number; cut: number }

/** As large as the water allows, and high in it, where the whales look up to it. */
const place = (): Box => openPlace(copyOnScreen(), innerWidth, innerHeight, (p) => {
  if (p.width < 150 || p.height < 60) return 0;
  return Math.min(p.width, 820) * Math.min(p.height, 300) * (1.35 - p.top / innerHeight);
}) ?? { left: 0, top: innerHeight * 0.7, width: innerWidth, height: innerHeight * 0.25 };

// --- The listeners -------------------------------------------------------------------------------

const listeners = (() => {
  let target: { x: number; y: number } | null = null, amount = 0, scroll = 0, cut = false;
  const axes: (V3 | null)[] = [null, null];
  const crew: WhaleCrew = {
    overlay: false,
    fullRate: false,
    step({ ascii, whales, dt, width, height, reduced }) {
      const want = target ? 1 : 0;
      amount = reduced || cut ? want : clamp01(amount + dt * (want ? 1 / 3 : -1 / 2.6));
      // A film takes the whales from the pose they were last drawn in
      if (seaFilm.active || (!want && amount <= 0)) { amount = 0; axes[0] = axes[1] = null; whaleCrew.delete(crew); return; }
      if (target) { last.x = target.x; last.y = target.y; scroll = scrollY; }
      const camera = ambientCamera(width, height), k = smooth(0, 1, amount);
      const at: V3 = [((last.x / width) * 2 - 1) * camera.halfW, (1 - ((last.y - scroll) / height) * 2) * camera.halfH, 0.35];
      whales.forEach((w, i) => {
        if (!w.visible) return;
        const look: V3 = [at[0] - w.position[0], at[1] - w.position[1], at[2] - w.position[2]];
        const turn = lookToward(w.quaternion, look, k, axes[i]);
        axes[i] = turn.axis;
        w.quaternion = turn.quaternion;
        ascii.setWhale(i, w);
      });
    }
  };
  const last = { x: 0, y: 0 };
  return {
    /** Toward a place in the page (CSS px, the document's), or back to what they were doing. */
    hear(at: { x: number; y: number } | null) {
      target = at;
      if (at) whaleCrew.add(crew);
      whaleStage.refresh?.();
    },
    cut(on: boolean) { cut = on; }
  };
})();

export function arrive(): MomentScene {
  const section = document.getElementById('languages');
  const rows = [...(section?.querySelectorAll<HTMLElement>('.lang-row') ?? [])];
  let songs: Song[] = [], film: number | null = null, ours = false, timer = 0, rest = 0, left = false, choice = 0;

  // --- What is seen ---
  const draw = (s: Song, t: number, down: number, light: number, add: AddLight) => {
    const small = innerWidth < 700, pitch = small ? 7 : 8, lines = copy;
    const { from } = s, wide = Math.min(s.place.width - 24, 900), high = Math.min(s.place.height, small ? 150 : 260);
    const x0 = s.place.left + (s.place.width - wide) / 2, y0 = s.place.top + Math.min(s.place.height - high, small ? 8 : 40) + high * 0.74;
    const range = high * 0.52, line = (p: number) => y0 + (0.5 - p) * range;
    const put = (x: number, y: number, bright: number, glyph: number, tone: number, reach = 16) => {
      const b = clamp01(bright) * light;
      if (b > 0.03) add(x, y + down, b * openWater(lines, x, y, reach), glyph, tone);
    };
    // The word lets go of its characters
    const first = saidAt(s.said, 0.02)?.pitch ?? 0.5;
    for (let n = 0; n < 46; n++) {
      const go = clamp01((t - 0.35 * cellHash(n, s.seed, 1)) / 0.8);
      if (go <= 0 || go >= 1) continue;
      const k = go * go * (3 - 2 * go), what = cellHash(n, s.seed, 6);
      const x = from.left + from.width * cellHash(n, s.seed, 2), y = from.top + from.height * (0.2 + 0.6 * cellHash(n, s.seed, 3));
      put(x + (x0 + 90 * cellHash(n, s.seed, 4) - x) * k + Math.sin(go * 3.1) * (small ? 18 : 60) * (cellHash(n, s.seed, 5) - 0.2), y + (line(first) - y) * k,
        0.85 * Math.sin(Math.PI * go), what < 0.5 ? GLYPH.dash : what < 0.8 ? GLYPH.equals : GLYPH.plus, TONE.ink, 6);
    }
    // And is said: the voice, doubled, with the harmonics over it that make it one
    const said = ((t - LET_GO) / SAY) * 1.06, stand = 1 - smooth(LET_GO + SAY + STAND, WHOLE, t), columns = Math.floor(wide / pitch);
    if (said <= 0) return;
    for (let c = 0; c < columns; c++) {
      const u = c / (columns - 1), heard = clamp01((said - u) * 14), now = heard ? saidAt(s.said, u) : null;
      if (!now) continue;
      const flash = said < 1.3 ? Math.exp(-(((said - u) * 9) ** 2)) : 0, x = x0 + c * pitch, b = heard * stand * now.loud ** 2;
      const row = (y: number) => Math.round(y / 6) * 6, y = row(line(now.pitch));
      put(x, y, b, flash > 0.3 ? GLYPH.hash : GLYPH.equals, flash > 0.3 ? TONE.sea : TONE.ink);
      put(x, y + 6, 0.7 * b, GLYPH.equals, TONE.ink);
      for (let h = 1; h < 6; h++) {
        put(x, row(line(now.pitch) - h * (0.45 + 0.75 * now.pitch) * range * 0.2 - 4), b * (0.85 / h ** 0.7) * (0.45 + 0.55 * cellHash(c, h, s.seed)) + (flash * 0.4 * stand) / h,
          h < 2 ? GLYPH.hash : h < 3 ? GLYPH.plus : h < 4 ? GLYPH.colon : GLYPH.stop, flash > 0.5 ? TONE.sea : TONE.ink);
      }
      if (cellHash(c, 77, s.seed) < 0.5 * now.loud) put(x, row(y0 + (cellHash(c, 8, s.seed) - 0.7) * high), 0.25 * heard * stand, GLYPH.stop, TONE.ink);
    }
  };
  let copy: Box[] = [];
  let hints: { from: DOMRect; top: number; at: number; row: number }[] = [];
  const shed = (row: number, delay = 0) => {
    const now = seconds(), from = names[row]?.getBoundingClientRect();
    if (!from || motion.matches || film !== null || songs.length || hints.some((h) => h.row === row && now < h.at + HINT)) return;
    hints.push({ from, top: scrollY, at: now + delay, row });
  };
  const drawHints = (now: number, top: number, add: AddLight) => {
    hints = hints.filter((h) => now < h.at + HINT);
    for (const { from, top: was, at, row } of hints) for (let n = 0; n < 5; n++) {
      const t = (now - at - 0.25 * cellHash(n, row, 31)) / (HINT - 0.25);
      if (t <= 0 || t >= 1) continue;
      const what = cellHash(n, row, 34);
      // Off the tops of the letters, and over them: it never stands on a word
      add(from.left + from.width * (0.08 + 0.84 * ((n + cellHash(n, row, 32)) / 5)), from.top + from.height * 0.24 - 26 * (1 - (1 - t) ** 2) + was - top,
        0.75 * Math.sin(Math.PI * t), what < 0.5 ? GLYPH.dash : what < 0.8 ? GLYPH.equals : GLYPH.plus, TONE.ink);
    }
  };
  const arrived = seconds();
  const guest = {
    step(now: number, top: number, add: AddLight) {
      if (!hinted && !left && now - arrived > HINT_AFTER && !motion.matches) { hinted = true; rows.forEach((_, i) => shed(i, i * HINT_NEXT)); }
      drawHints(now, top, add);
      const still = motion.matches && film === null;
      songs = songs.filter((s) => (film !== null || still || now - s.at < WHOLE) && (!s.cut || now - s.cut < 0.35));
      for (const s of songs) draw(s, film ?? (still ? STILL : now - s.at), s.top - top, s.cut ? 1 - (now - s.cut) / 0.35 : 1, add);
      if (songs.length || still) return;
      listeners.hear(null);
      if (left) { gone?.(); gone = null; }
    }
  };
  let gone = joinPlankton(guest);

  // --- What is heard ---
  /** The page's sound goes back to what it was, letting the water under the song fade first. */
  const hush = (now: boolean) => {
    clearTimeout(timer);
    if (!ours) return;
    const e = soundingEngine();
    if (now || !e) { ours = false; disableDecodeSound(); return; }
    e.master.gain.setTargetAtTime(0, e.ctx.currentTime, 0.2);
    timer = window.setTimeout(() => { if (ours) { ours = false; disableDecodeSound(); } }, 900);
  };
  const say = async (s: Song) => {
    const mine = ++choice;
    clearTimeout(timer);
    stopWaterVoices();
    if (!decodeSoundEnabled() || ours) {
      if (!(await enableDecodeSound())) return;
      // Chosen again, or gone, while the sound was starting
      if (left || mine !== choice) { if (left) disableDecodeSound(); return; }
      ours = true;
    }
    const wait = s.at + LET_GO - seconds();
    playSong(s.said, motion.matches ? 0.05 : Math.max(0.02, wait), SAY);
    timer = window.setTimeout(() => hush(false), (Math.max(0, wait) + SAY + 0.5) * 1000);
  };

  // --- What the visitor does ---
  const sing = (i: number) => {
    const name = rows[i]?.querySelector('.lang-name .ascii-text'), said = songOf(CV_DATA.languages[i]?.id ?? '');
    if (!name || !said.length) return null;
    const now = seconds(), box = name.getBoundingClientRect();
    for (const s of songs) s.cut ||= now;
    hints = [];
    hinted = true;
    copy = copyOnScreen();
    const s: Song = { said, seed: i * 7 + 3, from: box, place: place(), top: scrollY, at: now, cut: 0 };
    songs.push(s);
    clearTimeout(rest);
    if (motion.matches) {
      // No frames to end it: the still stands as long as the song would have
      songs = [s];
      rest = window.setTimeout(() => { songs = []; listeners.hear(null); refreshGuests(); }, WHOLE * 1000);
    }
    // Under reduced motion they stay as they are: a turn without its frames is a jump
    if (!motion.matches) listeners.hear({ x: s.place.left + s.place.width / 2, y: s.place.top + Math.min(s.place.height, 260) / 2 + scrollY });
    refreshGuests();
    return s;
  };
  const choose = (i: number) => { const s = sing(i); if (s) void say(s); };

  const names = rows.map((r) => r.querySelector<HTMLElement>('.lang-name .ascii-text'));
  const help = document.createElement('span');
  help.id = 'song-help';
  help.hidden = true;
  help.textContent = 'Heard in the water';
  section?.append(help);
  const offer = (on: boolean) => {
    for (const n of names) {
      if (!n) continue;
      if (on) { n.setAttribute('role', 'button'); n.tabIndex = 0; n.dataset.momentKeys = 'song'; n.setAttribute('aria-describedby', help.id); }
      else for (const a of ['role', 'tabindex', 'data-moment-keys', 'aria-describedby']) n.removeAttribute(a);
    }
  };
  const indexOf = (target: EventTarget | null) => {
    const name = target instanceof Element ? target.closest('.lang-name') : null;
    return name ? rows.findIndex((r) => r.contains(name)) : -1;
  };
  const onClick = (e: MouseEvent) => {
    const i = indexOf(e.target);
    if (i >= 0 && !e.button && !String(getSelection() ?? '').trim()) choose(i);
  };
  const onOver = (e: PointerEvent) => { const i = e.pointerType === 'mouse' ? indexOf(e.target) : -1; if (i >= 0 && !names[i]!.contains(e.relatedTarget as Node | null)) shed(i); };
  const onFocus = (e: FocusEvent) => { const i = indexOf(e.target); if (i >= 0 && (e.target as Element).matches(':focus-visible')) shed(i); };
  const quiet = onDecodeSoundChange((on) => { if (!on) { ours = false; clearTimeout(timer); } });
  const onResize = () => { songs = []; listeners.hear(null); refreshGuests(); };
  if (gone) {
    offer(true);
    section?.addEventListener('click', onClick);
    section?.addEventListener('pointerover', onOver, { passive: true });
    section?.addEventListener('focusin', onFocus);
  }
  addEventListener('resize', onResize);

  let shown = -1;
  const unfilm = registerFilm('song', {
    chapter: 'languages',
    duration: 2 * WHOLE,
    seek(t) {
      if (t === null) { film = null; songs = []; shown = -1; listeners.cut(false); listeners.hear(null); return; }
      const i = t < WHOLE ? 3 : 5;
      if (shown !== i) { songs = []; listeners.cut(true); sing(shown = i); }
      film = t % WHOLE;
    }
  });

  return {
    leave() {
      left = true;
      clearTimeout(rest);
      unfilm();
      offer(false);
      help.remove();
      section?.removeEventListener('click', onClick);
      section?.removeEventListener('pointerover', onOver);
      section?.removeEventListener('focusin', onFocus);
      hints = [];
      removeEventListener('resize', onResize);
      stopWaterVoices();
      hush(true);
      quiet();
      listeners.hear(null);
      const now = seconds();
      for (const s of songs) s.cut ||= now;
      if (motion.matches || document.hidden || !songs.length) { gone?.(); gone = null; }
    },
    key(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return false;
      const i = indexOf(e.target);
      if (i >= 0 && !e.repeat) choose(i);
      // A span is not a button to the browser: Space would scroll the page
      e.preventDefault();
      return true;
    }
  };
}
