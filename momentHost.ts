import { apart, chapter, gestureClaims, magneticCV, type GestureEvent } from './magneticCVState';
import { moments, type Moment } from './moments';

/**
 * WHEN A MOMENT IS ON — its chapter is on screen and at rest. The host loads a moment's code while
 * the visitor is on the way to its chapter, starts it when they arrive and ends it when they leave.
 * It has no loop: the controller says where the visitor is (chapter, magneticCVState.ts).
 *
 * With every moment off (`?moments=none`), or without the Magnetic CV, nothing here listens and no
 * moment's code is ever fetched.
 */
export interface MomentScene {
  /** The visitor has left the chapter (or the page is unmounting). Everything it put up comes down. */
  leave(): void;
  /** Still at work although the page has moved on (the breach lands on the cover): leave later. */
  holding?(): boolean;
  /** What the chapter's own control does (MomentControl.tsx). */
  press?(): void;
  /** A key on that control, while it has focus. True when it was used; otherwise it is the page's. */
  key?(e: KeyboardEvent): boolean;
  /** The control's words, when they change with the moment's state. */
  label?(): string | null;
}
export interface MomentModule {
  /** Null where it has nothing to draw in (no WebGL, `?ocean=none`): then its control is not offered. */
  arrive(host: { changed(): void }): MomentScene | null;
}

const HOMES: Record<Moment, string> = { skin: 'work', breach: 'contact', instrument: 'interests', ship: 'experience', song: 'languages', shoal: 'skills' };
/** The chapter a visitor is most likely to come from: its neighbours fetch the moment ahead of it. */
const NEAR: Record<Moment, readonly string[]> = {
  skin: ['experience', 'work', 'education'],
  breach: ['interests', 'contact'],
  instrument: ['languages', 'interests', 'contact'],
  ship: ['introduction', 'experience', 'work'],
  song: ['skills', 'languages', 'interests'],
  shoal: ['education', 'skills', 'languages']
};
const LOAD: Record<Moment, () => Promise<MomentModule>> = {
  skin: () => import('./whaleLens'),
  breach: () => import('./breach'),
  instrument: () => import('./oceanInstrument'),
  ship: () => import('./shipPassage'),
  song: () => import('./whaleSong'),
  shoal: () => import('./toolShoal')
};

const loaded: Partial<Record<Moment, Promise<MomentModule>>> = {};
const live: Partial<Record<Moment, MomentScene>> = {};
/** Moments whose code would not load or start, or that have no water here: their control has nothing to offer. */
const lost = new Set<Moment>();
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((fn) => fn());

const load = (moment: Moment) =>
  (loaded[moment] ??= LOAD[moment]().catch((error) => { delete loaded[moment]; throw error; }));

/** Whether a moment can answer its control, now or once the visitor has arrived. */
export const momentPlays = (moment: Moment): boolean => moments[moment] && magneticCV && !lost.has(moment);
export const momentScene = (moment: Moment): MomentScene | null => live[moment] ?? null;
export function onMomentChange(listener: () => void): () => void {
  watchers.add(listener);
  return () => { watchers.delete(listener); };
}

export function mountMoments(): () => void {
  const on = (Object.keys(HOMES) as Moment[]).filter((m) => moments[m]);
  if (!magneticCV || !on.length) return () => {};
  let mounted = true;
  const leave = (scene: MomentScene) => apart(() => scene.leave(), undefined);
  // Asked before the chapter controller reads the key (MomentControl.tsx marks the control)
  const keys = (e: GestureEvent) => {
    if (e.type !== 'keydown' || !(e.target instanceof Element)) return false;
    const control = e.target.closest<HTMLElement>('[data-moment-keys]');
    return !!control && !!live[control.dataset.momentKeys as Moment]?.key?.(e as KeyboardEvent);
  };
  const here = (m: Moment) => mounted && chapter.settled && chapter.id === HOMES[m];
  const sync = () => {
    for (const m of on) {
      const scene = live[m];
      if (scene && !here(m) && !apart(() => scene.holding?.() ?? false, false)) {
        delete live[m];
        leave(scene);
        changed();
      }
      const near = NEAR[m].includes(chapter.next ?? chapter.id ?? '');
      if (live[m] || !(near || here(m))) continue;
      load(m).then((module) => {
        // The visitor may have gone on, or come back twice, while it loaded
        if (!here(m) || live[m]) return;
        const scene = module.arrive({ changed: () => { sync(); changed(); } });
        if (scene) { lost.delete(m); live[m] = scene; } else lost.add(m);
        changed();
      }).catch((error) => { console.error('[moments]', error); lost.add(m); changed(); });
    }
  };
  gestureClaims.add(keys);
  chapter.listeners.add(sync);
  sync();
  return () => {
    mounted = false;
    chapter.listeners.delete(sync);
    gestureClaims.delete(keys);
    for (const m of on) { const scene = live[m]; delete live[m]; if (scene) leave(scene); }
    changed();
  };
}
