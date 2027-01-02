/**
 * WHEN A PUSH IS A PUSH — the end of the page asks for a new, deliberate one before it lets the
 * visitor go up through the ocean (breach.ts). Everything here is arithmetic on event times, so the
 * rules can be tested against the tails a real wheel and a real finger leave behind.
 *
 * The danger is momentum: a trackpad keeps sending for a second and a half after the fingers have
 * gone, a held key repeats, and a visitor who has just landed on Contact is often still scrolling.
 * So a stream of wheel events counts only if it BEGAN after a silence, with the page already at
 * rest at its end; once a stream is disqualified, nothing in it can launch anything.
 */
export const GATE = {
  /** A stream is new after this long without a single event (ms), before the film and during it: were
   *  the two different, a wheel turned slowly could launch the film and end it with one push. */
  silence: 600,
  /** How long the page must have been at rest at its end before the push begins (ms). */
  rest: 600,
  /** A key is quicker to press by habit than a wheel is to turn. */
  keyRest: 900,
  /** Travel that launches (px): a trackpad's stroke, or one whole notch of a wheel in a single event. */
  push: 160,
  notch: 90,
  /** A push is one movement: a stream that has not made its distance by then is only drifting (ms). */
  within: 1200,
  /** A finger's travel (px), and how much more vertical than sideways it must be. */
  touch: 90
} as const;

/** Whether a wheel event begins another stream than the one `last` was in. */
const isNew = (last: number, now: number, stall = 0) => now - last >= GATE.silence + stall;

export interface SurfaceGate {
  /** The page moved, or has only now come to rest here: everything in flight stops counting. */
  rest(now: number): void;
  /** A wheel event, px down positive. True when this one launches. */
  wheel(dy: number, dx: number, now: number, atEnd: boolean): boolean;
  /** A key that means "further down". True when it launches. */
  key(repeat: boolean, now: number, atEnd: boolean): boolean;
  touchStart(x: number, y: number, fingers: number, now: number, atEnd: boolean): void;
  /** True when this movement launches. */
  touchMove(x: number, y: number, fingers: number): boolean;
  touchEnd(): void;
  /** How much of the push has been made, 0 … 1: the whale's gaze lifts with it. */
  lean(now: number): number;
}

export function createSurfaceGate(now: number): SurfaceGate {
  let restAt = now;
  let lastWheel = -Infinity, began = 0, live = false, sum = 0;
  let finger: { x: number; y: number; travel: number } | null = null;
  const cancel = () => { live = false; sum = 0; finger = null; };
  return {
    rest(at) { restAt = at; cancel(); },
    wheel(dy, dx, at, atEnd) {
      const fresh = isNew(lastWheel, at);
      lastWheel = Math.max(lastWheel, at);
      if (fresh) { live = atEnd && at - restAt >= GATE.rest; sum = 0; began = at; }
      // Back up, sideways, off the end or too slow: this stream is about something else
      if (!live || !atEnd || dy < 0 || Math.abs(dx) > Math.abs(dy) || at - began > GATE.within) { live = false; sum = 0; return false; }
      sum += dy;
      if (sum < GATE.push && dy < GATE.notch) return false;
      cancel();
      return true;
    },
    key: (repeat, at, atEnd) => !repeat && atEnd && at - restAt >= GATE.keyRest,
    touchStart(x, y, fingers, at, atEnd) {
      finger = fingers === 1 && atEnd && at - restAt >= GATE.rest ? { x, y, travel: 0 } : null;
    },
    touchMove(x, y, fingers) {
      if (!finger) return false;
      const up = finger.y - y, across = Math.abs(finger.x - x);
      if (fingers !== 1 || across > Math.max(24, Math.abs(up))) { finger = null; return false; }
      finger.travel = Math.max(0, up);
      if (up < GATE.touch) return false;
      cancel();
      return true;
    },
    touchEnd() { finger = null; },
    lean(at) {
      if (finger) return Math.min(1, finger.travel / GATE.touch);
      return live && at - lastWheel < GATE.silence ? Math.min(1, sum / GATE.push) : 0;
    }
  };
}

export const GUARD = {
  /** For this long after the launch more of the same push is only the push (ms): nobody stops at one notch. */
  grace: 1200,
  /** What another stream must travel to be meant (px). */
  meant: 40,
  /** The page is the visitor's again once the last event is this old (ms). */
  quiet: 180
} as const;

export interface FilmGuard {
  /**
   * True when the event is a new gesture, and so ends the film. `stall` is how long the page has
   * lately gone without a frame (ms): a browser holds wheel events back that long, so a gap no
   * longer than it says nothing about the hand.
   */
  wheel(dy: number, now: number, stall?: number): boolean;
  key(repeat: boolean, now: number): boolean;
  touchStart(now: number): boolean;
  touchMove(now: number): void;
  /** Whatever launched or ended the film has died away. */
  quiet(now: number, stall?: number): boolean;
}

/**
 * While the film plays, and for as long afterwards as the gesture that launched it lasts, every event
 * is the film's. This tells the launching gesture's own tail (which must neither end the film nor
 * scroll the cover it lands on) from a new gesture, which ends it.
 */
export function createFilmGuard(launchedAt: number): FilmGuard {
  let lastWheel = launchedAt, last = launchedAt, own = true, sum = 0, dir = 1;
  const young = (now: number) => now - launchedAt < GUARD.grace;
  return {
    wheel(dy, now, stall = 0) {
      const heading = Math.sign(dy) || dir;
      if (isNew(lastWheel, now, stall) || heading !== dir) { own = young(now) && heading > 0; sum = 0; dir = heading; }
      lastWheel = last = Math.max(last, now);
      if (own) return false;
      sum += Math.abs(dy);
      return sum >= GUARD.meant;
    },
    key(repeat, now) { last = Math.max(last, now); return !repeat && !young(now); },
    touchStart(now) { last = Math.max(last, now); return !young(now); },
    touchMove(now) { last = Math.max(last, now); },
    quiet: (now, stall = 0) => now - last >= GUARD.quiet + stall
  };
}
