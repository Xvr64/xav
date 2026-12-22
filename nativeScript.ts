import { noteDecodeActivity } from './decodeAudio.ts';
import { passage } from './magneticCVState.ts';

/**
 * A LANGUAGE IN ITS OWN SCRIPT — the decode's one detour. The first time a language written in
 * another alphabet is read, its name arrives in that alphabet (العربية, Русский, 中文), rests there
 * for a moment, then decodes letter by letter into the English word that stays. Afterwards nothing
 * of it is left: the page at rest is exactly what it was. Reduced motion never sees it.
 *
 * The page's own decode (TerminalEditorial) keeps running untouched underneath; this only decides
 * how much of each name shows, always cut between two letters, with a few unresolved glyphs at the
 * boundary. The English text is what is laid out, read aloud, copied and printed throughout.
 */
const GLYPHS = '·:-~/\\|+*=;_';
/** The name rests in its own script, then decodes; each row starts a little after the one above. */
export const NATIVE_HOLD_MS = 520;
export const NATIVE_DECODE_MS = 720;
export const NATIVE_STAGGER_MS = 130;
const FRONT_GLYPHS = 3;

/** Letters of the English word already set, of `count`, `ms` after the decode began. */
export function nativeLettersSet(ms: number, count: number): number {
  const x = Math.max(0, Math.min(1, ms / NATIVE_DECODE_MS));
  // Even in the middle, unhurried at both ends
  return Math.min(count, Math.floor((x * x * (3 - 2 * x)) * count + 1e-9));
}

export interface NativeName {
  /** It has been read in both scripts; nothing of it is left on the page. */
  readonly done: boolean;
  /** Put the name in its own script, before its line is shown. */
  open(): void;
  /** The line has arrived: rest, then decode into English. Once only. */
  play(): void;
  destroy(): void;
}

export function createNativeName(name: HTMLElement, order: number): NativeName | null {
  const text = name.dataset.native;
  const latin = name.querySelector<HTMLElement>('.ascii-text');
  if (!text || !latin) return null;
  let overlay: HTMLSpanElement | null = null;
  let script: HTMLSpanElement | null = null;
  let front: HTMLSpanElement[] = [];
  /** Left and right edge of every letter of the English word, from the name's left edge. */
  let letters: [number, number][] = [];
  let frame = 0;
  let playing = false;
  let done = false;

  const finish = () => {
    done = true;
    cancelAnimationFrame(frame);
    overlay?.remove();
    overlay = script = null;
    latin.style.removeProperty('clip-path');
  };
  const measure = () => {
    const box = name.getBoundingClientRect();
    const range = document.createRange();
    letters = [];
    latin.querySelectorAll('.ascii-source').forEach((source) => {
      const node = source.firstChild;
      if (!(node instanceof Text)) return;
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        letters.push([r.left - box.left, r.right - box.left]);
      }
    });
  };
  const open = () => {
    if (overlay) return;
    overlay = document.createElement('span');
    overlay.className = 'native-name';
    overlay.setAttribute('aria-hidden', 'true');
    script = document.createElement('span');
    script.className = 'native-script';
    script.lang = name.dataset.nativeLang ?? '';
    script.dir = 'auto';
    script.textContent = text;
    front = Array.from({ length: FRONT_GLYPHS }, () => {
      const glyph = document.createElement('span');
      glyph.className = 'native-glyph';
      return glyph;
    });
    overlay.append(script, ...front);
    name.append(overlay);
    latin.style.clipPath = 'inset(0 100% 0 0)';
  };
  const paint = (set: number, tick: number) => {
    const edge = set ? letters[set - 1][1] : 0;
    latin.style.clipPath = set ? `inset(-0.4em ${(letters[letters.length - 1][1] - edge).toFixed(1)}px -0.4em -0.3em)` : 'inset(0 100% 0 0)';
    // The other script gives way from just ahead of the letters
    const ahead = set ? letters[Math.min(letters.length, set + FRONT_GLYPHS) - 1][1] : 0;
    if (script) script.style.clipPath = set ? `inset(-0.4em -0.3em -0.4em ${Math.max(0, ahead).toFixed(1)}px)` : '';
    if (script && set > letters.length * 0.7) script.style.opacity = String(Math.max(0, 1 - (set / letters.length - 0.7) / 0.25));
    front.forEach((glyph, i) => {
      const at = set ? letters[set + i] : undefined;
      glyph.textContent = at ? GLYPHS[(tick * 7 + i * 5 + set * 3) % GLYPHS.length] : '';
      if (at) { glyph.style.left = `${at[0].toFixed(1)}px`; glyph.style.width = `${(at[1] - at[0]).toFixed(1)}px`; }
    });
  };

  return {
    get done() { return done; },
    open() { if (!done) open(); },
    play() {
      if (done || playing) return;
      playing = true;
      open();
      const from = performance.now() + NATIVE_HOLD_MS + order * NATIVE_STAGGER_MS;
      let set = -1;
      let tick = -1;
      let measured = -1;
      const step = (now: number) => {
        // The reader has moved on: the word is simply there
        if (!name.isConnected || (passage.destination && !passage.destination.contains(name))) { finish(); return; }
        frame = requestAnimationFrame(step);
        if (now < from) return;
        // Measured when needed, and again if the page was laid out anew in between
        if (measured !== name.clientWidth) { measure(); measured = name.clientWidth; }
        if (!letters.length) { finish(); return; }
        const next = nativeLettersSet(now - from, letters.length);
        const nextTick = Math.floor((now - from) / 48);
        if (next >= letters.length) { finish(); return; }
        if (next === set && nextTick === tick) return;
        noteDecodeActivity(FRONT_GLYPHS, next - Math.max(0, set), false);
        set = next;
        tick = nextTick;
        paint(set, tick);
      };
      frame = requestAnimationFrame(step);
    },
    destroy: finish
  };
}
