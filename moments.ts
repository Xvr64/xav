import { parseSwitches } from './oceanExperiments.ts';

/**
 * THE MOMENTS — one event in the water per chapter, each on its own switch.
 *
 *   skin        Work: a lens over the whale shows how it is made (whaleLens.ts)
 *   breach      past Contact: back up through the whole ocean to the cover (breach.ts)
 *   instrument  Interests: the water is a sequencer anyone can play (oceanInstrument.ts)
 *
 * `MOMENT_DEFAULTS` is what the site ships. The address bar overrides it, on the live site too, in
 * the grammar of `?ocean=`: `?moments=none` is the page without them, `?moments=breach` only that one.
 */
export type Moment = 'skin' | 'breach' | 'instrument';
export type Moments = Record<Moment, boolean>;

export const MOMENTS: readonly Moment[] = ['skin', 'breach', 'instrument'];
export const MOMENT_DEFAULTS: Moments = { skin: true, breach: true, instrument: true };

export const parseMoments = (search: string, defaults: Moments = MOMENT_DEFAULTS): Moments =>
  parseSwitches(search, 'moments', MOMENTS, defaults);

export const moments: Moments = parseMoments(typeof window === 'undefined' ? '' : window.location.search);

/**
 * Development only: a moment's own clock, so the harness can photograph it frame by frame
 * (`node dev/phase2.mjs film <moment>`). `seek(null)` gives the moment back to the visitor.
 */
export interface MomentFilm {
  /** The chapter the film is shot in (a section id). */
  chapter: string;
  /** Seconds. */
  duration: number;
  seek(seconds: number | null): void;
}

export function registerFilm(moment: Moment, film: MomentFilm): () => void {
  if (!(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV || typeof window === 'undefined') return () => {};
  const host = window as unknown as { __moments?: Partial<Record<Moment, MomentFilm>> };
  const films = (host.__moments ??= {});
  films[moment] = film;
  return () => { if (films[moment] === film) delete films[moment]; };
}
