/**
 * THE SHOAL (Skills). One school of small fish lives in the open water of the chapter. Point at a
 * tool, or tap it, and the school pours to the water beside it; point at another and the same fish go
 * there: one person moves between all of them, and the school never splits (shoalMind.ts). A whale
 * swimming through parts it.
 *
 * The fish are guests in the plankton's canvas (plankton.ts) and go round the ambient whales wherever
 * those really are. Reduced motion shows the school at rest, and nothing follows the pointer.
 */
import { copyOnScreen } from './copyOnScreen';
import type { MomentScene } from './momentHost';
import { registerFilm } from './moments';
import { READING_ZONES_EVENT, ambientWhalesLive } from './oceanDirection';
import { openPlace, type Box } from './openPlace';
import { GLYPH, TONE, joinPlankton, refreshGuests, turned, type AddLight } from './plankton';
import { cellHash } from './planktonLife';
import { createShoal, type Bulk, type Call, type Home, type Shoal } from './shoalMind';
import { openWater } from './whaleEye';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
/** How long the school waits beside a tool once nobody points at it: with a mouse, and after a tap or a key (seconds). */
const LINGER = { mouse: 0.7, touch: 6 };
const STEP = 1 / 60;

export function arrive(): MomentScene | null {
  const section = document.getElementById('skills');
  const tools = [...(section?.querySelectorAll<HTMLElement>('.skill-item') ?? [])];
  let home: Home = { x: 0, y: 0, rx: 100, ry: 60 }, top = 0, read = 0, before = 0, copy: Box[] = [], shoal: Shoal | null = null;
  let call: Call | null = null, called = -1, until = Infinity;
  let time = 0, last = 0, owed = 0, shown = 0, leaving = false, film = false;
  const small = innerWidth < 700;

  /** Where the words and the school's own water are. Reads the layout: on arrival, and when it changes. */
  const lay = () => {
    top = read = scrollY;
    copy = copyOnScreen();
    const p = openPlace(copy, innerWidth, innerHeight, (p) => (p.width < 90 || p.height < 60 ? 0 : Math.min(p.width, 760) * Math.min(p.height, 300) * (0.6 + p.top / innerHeight)));
    const box = p ?? { left: innerWidth * 0.5, top: innerHeight * 0.6, width: innerWidth * 0.45, height: innerHeight * 0.3 };
    home = { x: box.left + box.width / 2, y: box.top + box.height / 2, rx: Math.min(290, box.width * 0.44), ry: Math.min(90, box.height * 0.4) };
  };
  /** On a screen shorter than the chapter, the words that have come into sight since. The school stays where it was. */
  const readOn = () => {
    read = scrollY;
    copy = copyOnScreen().map((b) => ({ ...b, top: b.top + read - top }));
  };
  const beside = (i: number): Call | null => {
    const name = tools[i]?.querySelector('.skill-item-name')?.getBoundingClientRect(), row = tools[i]?.getBoundingClientRect();
    if (!name || !row) return null;
    const down = scrollY - top;
    // As far as the next column, or the edge of the screen
    return { from: name.right + 16, to: Math.max(name.right + 40, Math.min(row.right + 20, innerWidth - 26)), y: name.top + name.height / 2 + down, rule: row.bottom - 1 + down, deep: row.height * 0.54 };
  };
  const summon = (i: number, lasts = Infinity) => {
    if (motion.matches || leaving) return;
    called = i;
    call = i < 0 ? null : beside(i);
    until = time + lasts;
  };

  const bulks: Bulk[] = Array.from({ length: 22 }, () => ({ x: 0, y: 0, r: 0 }));
  const whales = (down: number) => {
    ambientWhalesLive.spines.forEach((spine, w) => {
      let length = 0;
      for (let n = 4; n < 48; n += 4) length += Math.hypot(spine[n * 2] - spine[n * 2 - 8], spine[n * 2 + 1] - spine[n * 2 - 7]);
      for (let k = 0; k < 11; k++) {
        const b = bulks[w * 11 + k], n = 2 + k * 4;
        b.x = spine[n * 2]; b.y = spine[n * 2 + 1] + down;
        b.r = ambientWhalesLive.presence > 0.2 && Number.isFinite(length + b.x + b.y) ? length * 0.13 * Math.sin(Math.PI * (0.14 + 0.8 * (n / 47))) + 22 : 0;
      }
    });
  };
  const swim = () => { time += STEP; shoal!.step(time, STEP, home, call, bulks, copy, small ? 620 : 1150); };
  const draw = (down: number, add: AddLight) => {
    const s = shoal!;
    for (let i = 0; i < s.count; i++) {
      const own = cellHash(i, 0, 5), pace = clamp01(Math.hypot(s.vx[i], s.vy[i]) / 120);
      const beat = Math.sin(time * 14 + cellHash(i, 0, 1) * 56) > 0 ? GLYPH.fish : GLYPH.fishOther;
      add(s.x[i], s.y[i] + down, (0.5 + 0.45 * own) * (0.75 + 0.25 * pace) * (1 - 0.5 * s.packed) * shown * openWater(copy, s.x[i], s.y[i], 9), turned(beat, s.heading[i]), own > 0.86 ? TONE.sea : TONE.ink);
    }
  };
  const guest = {
    step(now: number, scroll: number, add: AddLight) {
      const dt = last ? Math.min(0.1, now - last) : 0, down = top - scroll;
      last = now;
      if (scroll === before && Math.abs(scroll - read) > 40 && !leaving) readOn();
      before = scroll;
      if (motion.matches) shown = 1;
      else shown = clamp01(shown + (leaving ? -dt / 0.35 : dt / 0.9));
      if (leaving && !shown) { gone?.(); gone = null; return; }
      if (!film && !motion.matches) {
        if (time > until) summon(-1);
        whales(-down);
        for (owed += dt; owed >= STEP; owed -= STEP) swim();
      }
      draw(down, add);
    }
  };

  // --- What the visitor does ---
  const indexOf = (target: EventTarget | null) => {
    const item = target instanceof Element ? target.closest<HTMLElement>('.skill-item') : null;
    return item ? tools.indexOf(item) : -1;
  };
  const onOver = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || film) return;
    const i = indexOf(e.target);
    if (i >= 0) summon(i);
    // Between two rows it waits a moment: the pointer is usually on its way to the next
    else if (called >= 0 && until === Infinity) until = time + LINGER.mouse;
  };
  let byTouch = false;
  const onDown = (e: PointerEvent) => { byTouch = e.pointerType !== 'mouse'; };
  const onClick = (e: MouseEvent) => { if (byTouch && !film) summon(indexOf(e.target), LINGER.touch); };
  const again = () => { lay(); if (called >= 0) summon(called, until - time); refreshGuests(); };
  const onResize = () => { if (shoal) again(); };
  const onMotion = () => { summon(-1); if (motion.matches) { call = null; called = -1; shoal = createShoal(shoal!.count, home); } refreshGuests(); };
  const onBlur = (e: FocusEvent) => { if (e.target instanceof Element && e.target.closest('[data-moment-keys="shoal"]')) summon(-1); };

  lay();
  shoal = createShoal(small ? 64 : 124, home);
  let gone = joinPlankton(guest);
  if (!gone) return null;
  document.addEventListener('pointerover', onOver, { passive: true });
  section?.addEventListener('pointerdown', onDown, { passive: true });
  section?.addEventListener('click', onClick);
  section?.addEventListener('focusout', onBlur);
  addEventListener('resize', onResize);
  addEventListener(READING_ZONES_EVENT, onResize);
  motion.addEventListener('change', onMotion);
  const unfilm = registerFilm('shoal', {
    chapter: 'skills',
    duration: 9,
    // It has no formula: each picture is swum to from the start, whales left out
    seek(t) {
      film = t !== null;
      for (const b of bulks) b.r = 0;
      summon(-1);
      shoal = createShoal(shoal!.count, home);
      time = 0;
      if (t !== null) for (shown = 1; time < t;) { const i = time < 1.5 || time > 7.6 ? -1 : time < 3.9 ? 1 : time < 5.8 ? 8 : 12; if (i !== called) summon(i); swim(); }
    }
  });
  const next = (by: number) => summon((called + by + tools.length + (called < 0 && by < 0 ? 1 : 0)) % tools.length, LINGER.touch * 4);

  return {
    leave() {
      summon(-1);
      leaving = true;
      unfilm();
      document.removeEventListener('pointerover', onOver);
      section?.removeEventListener('pointerdown', onDown);
      section?.removeEventListener('click', onClick);
      section?.removeEventListener('focusout', onBlur);
      removeEventListener('resize', onResize);
      removeEventListener(READING_ZONES_EVENT, onResize);
      motion.removeEventListener('change', onMotion);
      const end = () => { gone?.(); gone = null; };
      // Over the cover the plankton has no frames to let it go in
      if (motion.matches || document.hidden) end(); else setTimeout(end, 600);
    },
    press() { next(1); },
    key(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
      next(e.key === 'ArrowRight' ? 1 : -1);
      return true;
    }
  };
}
