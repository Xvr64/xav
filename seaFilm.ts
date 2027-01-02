/**
 * THE SEA'S OWN DEPTH — normally the water is where the page is scrolled to. A film (breach.ts) may
 * take the visitor through the ocean while the page stands still: for its length every reader of the
 * water (the ocean, the palette, the whales' ink, the plankton, the sound) takes its depth from here
 * instead of from the scroll, so they always agree and the page's own scroll films never see a move.
 *
 * Nothing here keeps time or draws. The film writes these fields on its own clock, then wakes the
 * canvases (notifyWhalePassage, oceanDirection.ts); `releaseSea` gives the water back to the scroll.
 */
import type { PassageSample } from './whalePassageScene.ts';

export const seaFilm = {
  active: false,
  /** The scroll position whose depth the water has now (CSS px, as window.scrollY). */
  y: 0,
  /** How far the glyphs themselves have moved (CSS px); the page's scroll when no film plays. */
  lattice: 0,
  /** The surface seen on screen, for the ocean's own shader; null when it is out of sight. */
  surface: null as SeaSurface | null,
  /** Both whales, in place of the open-water passage's poses, while whalePassage is active. */
  whales: null as ((seconds: number, width: number, height: number) => PassageSample) | null
};

export interface SeaSurface {
  /** Where the waterline stands, px from the top of the screen (above it, air). */
  line: number;
  /** The window of light seen from below: its half width in px (0 = none) and its centre. */
  window: number;
  x: number;
  y: number;
  /** Swell, px, and the bulge where something large comes through (px, at `x`). */
  swell: number;
  bulge: number;
  /** Shafts of light through the water, 0 … 1. */
  shafts: number;
}

/** The scroll position the water's depth is read at. */
export const seaY = (): number => (seaFilm.active ? seaFilm.y : window.scrollY);
/** The scroll position the glyph lattice and the lives in it are drawn at. */
export const seaLattice = (): number => (seaFilm.active ? seaFilm.lattice : window.scrollY);

export function releaseSea(): void {
  seaFilm.active = false;
  seaFilm.y = seaFilm.lattice = 0;
  seaFilm.surface = null;
  seaFilm.whales = null;
}
