import { globeScrollGeometry } from './abyssPalette';
import { magneticCV } from './magneticCVState';

/**
 * Reliable navigation to any portfolio section or back to the cover.
 * Releases any active Globe cinematic takeover first so Magnetic CV and smooth scroll never stall.
 */
export function navigateToSection(id: string) {
  if (typeof window === 'undefined') return;
  if (globeScrollGeometry.playing || globeScrollGeometry.controlledY !== null) {
    globeScrollGeometry.release?.();
  }
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
