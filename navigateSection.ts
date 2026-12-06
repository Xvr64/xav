import { globeScrollGeometry } from './abyssPalette';
import { CV_TRAVEL_EVENT, magneticCV } from './magneticCVState';

export interface NavigateOptions {
  /**
   * Travel rather than cut: the Magnetic CV plays its chapter transition when the reader is in
   * the CV; anywhere else (the cover, the Globe) a short dive veil covers the move. Used by the
   * ⌘K console. Without it the move is the long-standing direct one.
   */
  travel?: boolean;
}

const VEIL_IN_MS = 340;
const VEIL_OUT_MS = 620;

/**
 * Reliable navigation to any portfolio section or back to the cover.
 * Releases any active Globe cinematic takeover first so Magnetic CV and smooth scroll never stall.
 */
export function navigateToSection(id: string, options: NavigateOptions = {}) {
  if (typeof window === 'undefined') return;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!options.travel || reduce) {
    cutToSection(id, reduce);
    return;
  }
  if (id !== 'home' && magneticCV) {
    const event = new CustomEvent(CV_TRAVEL_EVENT, { detail: { id }, cancelable: true });
    if (!window.dispatchEvent(event)) return; // the Magnetic CV took the move
  }
  // Native smooth scrolling already travels; the Magnetic CV's cuts get the veil.
  if (!magneticCV && id !== 'home') cutToSection(id, reduce);
  else diveVeil(() => cutToSection(id, reduce));
}

function cutToSection(id: string, reduce: boolean) {
  if (globeScrollGeometry.playing || globeScrollGeometry.controlledY !== null) {
    globeScrollGeometry.release?.();
  }

  if (id === 'home') {
    if (location.hash) {
      history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    }
    window.scrollTo({ top: 0, behavior: magneticCV || reduce ? ('auto' as ScrollBehavior) : 'smooth' });
    return;
  }

  const hash = `#${id}`;
  if (magneticCV) {
    if (location.hash !== hash) {
      location.hash = hash;
    } else {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }

  const el = document.getElementById(id);
  if (!el) return;
  if (!magneticCV) {
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/**
 * Darken into deep water, make the move behind it, surface again. The move runs exactly once,
 * even if the tab is hidden and the veil's animation never reports its end.
 */
function diveVeil(move: () => void) {
  const veil = document.createElement('div');
  veil.className = 'nav-veil';
  veil.setAttribute('aria-hidden', 'true');
  document.body.appendChild(veil);

  let moved = false;
  const surface = () => {
    if (moved) return;
    moved = true;
    move();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const out = veil.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: VEIL_OUT_MS,
          easing: 'cubic-bezier(0.2, 0, 0.2, 1)',
          fill: 'forwards'
        });
        out.finished.catch(() => undefined).finally(() => veil.remove());
      })
    );
    // A hidden tab never runs the frames above: do not leave the veil behind.
    window.setTimeout(() => veil.isConnected && document.hidden && veil.remove(), VEIL_OUT_MS + 400);
  };

  veil
    .animate([{ opacity: 0 }, { opacity: 1 }], { duration: VEIL_IN_MS, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' })
    .finished.then(surface, surface);
  window.setTimeout(surface, VEIL_IN_MS + 200);
}
