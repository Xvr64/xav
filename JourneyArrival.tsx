import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { JOURNEYS, RECOMMENDED_JOURNEY, arrival, enterJourney, enterSection, type ArrivalShortcut, type JourneyId } from './journeyEntry';
import { mountArrivalField, type ArrivalField } from './arrivalField';
import { createDissolve, measureLetters } from './arrivalDissolve';
import { HANDOFF, endHandoff, handoff, handoffRunning } from './journeyHandoff';
import { creation, triggerCreationGesture } from './creationTimeline';
import { charGlyph, isDecodable } from './terminalMotion';
import { CV_PDF_URL } from './cvData';
import './journeyArrival.css';

type Phase = 'choosing' | 'leaving' | 'gone';

const RULE_REST = '· '.repeat(160);
const RULE_INK = '~'.repeat(320);
const DECODE_MS = 520;
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The arrival's faces. On a first visit they are still loading when the page mounts. */
const ARRIVAL_FACES = ['300 1em Newsreader', 'italic 300 1em Newsreader', '400 1em "IBM Plex Mono"'];
/** The longest the type waits for its fonts before rising in whatever is there. */
const FONT_WAIT_MS = 450;
const facesLoaded = () => {
  try { return typeof document === 'undefined' || !document.fonts || ARRIVAL_FACES.every(face => document.fonts.check(face)); } catch { return true; }
};

/** Straight to the facts, for a visitor with ten seconds */
const SHORTCUTS: readonly { section: ArrivalShortcut; label: string }[] = [
  { section: 'introduction', label: 'Profile' },
  { section: 'work', label: 'Work' },
  { section: 'contact', label: 'Contact' }
];

/** A line that resolves out of the site's own scramble glyphs (terminalMotion) whenever it wakes. */
function Decoding({ text, active }: { text: string; active: boolean }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (!active || reducedMotion()) { setShown(text); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = (now - start) / DECODE_MS;
      if (p >= 1) { setShown(text); return; }
      const state = Math.floor(now / 50) % 7;
      setShown(Array.from(text, (ch, i) =>
        !isDecodable(ch) || p > (i / text.length) * 0.75 + 0.2 ? ch : charGlyph(state, i * 13 + text.length)
      ).join(''));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, text]);
  return (
    <span className="journey-decode">
      <span className="journey-decode-source">{text}</span>
      <span className="journey-decode-visual" aria-hidden="true">{shown}</span>
    </span>
  );
}

/**
 * The arrival: three journeys under an ASCII night sky, in front of the site. It owns no part of the
 * site's timeline. Choosing calls enterJourney (journeyEntry.ts), the same for all three; this
 * component only lets go of the page and dissolves.
 */
export function JourneyArrival() {
  const [phase, setPhase] = useState<Phase>(arrival.open ? 'choosing' : 'gone');
  const [chosen, setChosen] = useState<JourneyId | null>(null);
  const [hovered, setHovered] = useState<JourneyId | null>(null);
  const [focused, setFocused] = useState<JourneyId | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  /** The opening gave up mid-handoff: lift the veil the plain way instead */
  const [plainExit, setPlainExit] = useState(false);
  /** The type rises once its faces are in: never in a fallback serif that then swaps and reflows */
  const [typeReady, setTypeReady] = useState(facesLoaded);
  const masthead = useRef<HTMLParagraphElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const field = useRef<ArrivalField | null>(null);
  const buttons = useRef(new Map<JourneyId, HTMLButtonElement>());
  const title = useRef<HTMLHeadingElement>(null);
  const dek = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLOListElement>(null);
  /** Where the page had put focus before the arrival took it: the opening's own controls */
  const returnFocus = useRef<HTMLElement | null>(null);
  /** Set only when leaving by a masthead shortcut (skips the opening and lands on that section). */
  const [jump, setJump] = useState<ArrivalShortcut | null>(null);
  const present = phase !== 'gone';

  useEffect(() => {
    if (typeReady) return;
    let settled = false;
    const settle = () => { if (!settled) { settled = true; setTypeReady(true); } };
    if (facesLoaded()) { settle(); return; }
    Promise.all(ARRIVAL_FACES.map(face => document.fonts.load(face))).then(settle, settle);
    document.fonts?.ready?.then(settle, settle);
    const raf = requestAnimationFrame(() => { if (facesLoaded()) settle(); });
    const cap = window.setTimeout(settle, FONT_WAIT_MS);
    return () => { settled = true; cancelAnimationFrame(raf); window.clearTimeout(cap); };
  }, [typeReady]);

  // Follow the choice, whichever way it was made
  useEffect(() => {
    const sync = () => {
      if (arrival.open) return;
      setChosen(arrival.selected);
      setPhase(p => (p === 'choosing' ? 'leaving' : p));
    };
    arrival.listeners.add(sync);
    return () => { arrival.listeners.delete(sync); };
  }, []);

  // While choosing the page behind is inert and holds still; focus waits on the recommended journey.
  // Leaving hands focus back to where the page had put it (the opening's own controls).
  useLayoutEffect(() => {
    const html = document.documentElement;
    if (phase !== 'choosing') { delete html.dataset.arrival; return; }
    const root = document.getElementById('root');
    const previousFocus = document.activeElement as HTMLElement | null;
    if (previousFocus && !previousFocus.closest('.journey-arrival')) returnFocus.current = previousFocus;
    const previousInert = root?.inert ?? false;
    html.dataset.arrival = 'open';
    if (root) root.inert = true;
    const recommended = buttons.current.get(RECOMMENDED_JOURNEY);
    recommended?.focus({ preventScroll: true });
    // A window without focus fires no focus event, but the journey is still where Enter lands
    if (recommended && document.activeElement === recommended) setFocused(RECOMMENDED_JOURNEY);
    return () => { if (root) root.inert = previousInert; };
  }, [phase]);

  // After the commit, not during it: React puts back the focus a commit started with
  useEffect(() => {
    if (phase !== 'leaving') return;
    const target = returnFocus.current;
    if (target?.isConnected && target !== document.body) target.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }, [phase]);

  // Arrow keys reach the arrival through the gate, never the opening
  useEffect(() => {
    if (phase !== 'choosing') return;
    arrival.onKey = key => {
      const ids = JOURNEYS.map(j => j.id);
      const current = ids.findIndex(id => buttons.current.get(id) === document.activeElement);
      let next = current;
      if (key === 'ArrowDown' || key === 'ArrowRight') next = current < 0 ? 0 : Math.min(ids.length - 1, current + 1);
      else if (key === 'ArrowUp' || key === 'ArrowLeft') next = current < 0 ? ids.length - 1 : Math.max(0, current - 1);
      else if (key === 'Home' || key === 'PageUp') next = 0;
      else if (key === 'End' || key === 'PageDown') next = ids.length - 1;
      else return;
      setKeyboard(true);
      buttons.current.get(ids[next])?.focus();
    };
    return () => { arrival.onKey = null; };
  }, [phase]);

  // The sky (arrivalField / arrivalSky): one 2D canvas, quiet behind the type
  useEffect(() => {
    if (!present || !canvas.current) return;
    const f = mountArrivalField(canvas.current);
    field.current = f;
    const zones = [masthead.current, title.current, dek.current, list.current].filter(Boolean) as Element[];
    f.setQuietZones(zones);
    const observer = new ResizeObserver(() => f.refresh());
    zones.forEach(el => observer.observe(el));
    document.fonts?.ready?.then(() => f.refresh(), () => {});
    return () => { observer.disconnect(); f.destroy(); field.current = null; };
  }, [present]);

  const active = hovered ?? focused;
  /** The chosen journey stays lit while the arrival dissolves */
  const lit = chosen ?? active;
  const figure = chosen ?? hovered ?? (keyboard ? focused : null);
  useEffect(() => { field.current?.setMode(figure); }, [figure]);

  // Leaving into the opening: the handoff (journeyHandoff.ts). Measured before this frame paints, so
  // every letter is taken exactly where the visitor last saw it; the canvas draws it from then on.
  useLayoutEffect(() => {
    if (phase !== 'leaving' || !handoffRunning() || !field.current || !stage.current) return;
    const letters = measureLetters(stage.current, chosen ? buttons.current.get(chosen) ?? null : null, handoff.journey);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      endHandoff();
      // The opening is there, whole, beneath: nothing left to lift. Without one, the page beneath
      // is the site itself, so the veil fades onto it as it always did.
      if (creation.active) {
        setPhase('gone');
        // The choice is the gesture: the journey starts the moment its handoff has finished,
        // at its own fixed pace, with no scroll needed (scrolling up still reverses it)
        triggerCreationGesture(1, 'key');
      } else setPlainExit(true);
    };
    field.current.dissolve(createDissolve(letters), () => root.current?.setAttribute('data-dissolve', ''), finish);
    // Never left waiting on a frame that does not come (a hidden tab); past the handoff's own cap
    const fallback = window.setTimeout(finish, HANDOFF.revealLatest + HANDOFF.reveal + 2500);
    return () => window.clearTimeout(fallback);
  }, [phase]);

  // Leaving without an opening to enter (a shortcut, reduced motion, no WebGL): the sky dissolves and
  // the veil lifts onto the page. A shortcut lands cleanly on its section in ~340–380ms.
  useEffect(() => {
    if (phase !== 'leaving' || handoffRunning()) return;
    field.current?.leave();
    let raf = 0;
    if (jump) {
      const hash = `#${jump}`;
      const land = () => {
        if (location.hash !== hash) {
          location.hash = hash;
        } else {
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
        const el = document.getElementById(jump);
        if (el) {
          const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
          window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
          el.setAttribute('tabindex', '-1');
          el.focus({ preventScroll: true });
        }
      };
      land();
      raf = requestAnimationFrame(land);
    }
    const fallback = window.setTimeout(() => setPhase('gone'), jump ? 380 : 1800);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, [phase, jump]);

  if (!present) return null;
  return createPortal(
    <div
      ref={root}
      className="journey-arrival"
      data-phase={phase}
      data-handoff={phase === 'leaving' && handoffRunning() && !plainExit ? '' : undefined}
      data-chosen={chosen ?? undefined}
      data-jump={jump ?? undefined}
      data-keyboard={keyboard ? '' : undefined}
      data-ready={typeReady ? '' : undefined}
      role="dialog"
      aria-modal={phase === 'choosing' ? 'true' : undefined}
      aria-labelledby="journey-title"
      aria-describedby="journey-dek"
      aria-hidden={phase === 'leaving' ? true : undefined}
      onAnimationEnd={event => { if (event.animationName === 'journey-arrival-out') setPhase('gone'); }}
      onKeyDown={event => { if (event.key === 'Tab') setKeyboard(true); }}
      onScroll={() => field.current?.refresh()}
    >
      <canvas ref={canvas} className="journey-field" aria-hidden="true" />
      <div ref={stage} className="journey-stage">
        <p ref={masthead} className="journey-masthead">
          <span>International Business <span className="journey-masthead-nowrap">· ESSCA</span></span>
          {SHORTCUTS.map(({ section, label }) => (
            <a
              key={section}
              className="journey-masthead-cv hit-44"
              href={`#${section}`}
              onClick={event => {
                event.preventDefault();
                if (phase !== 'choosing') return;
                setJump(section);
                enterSection(section);
              }}
            >
              {label}
            </a>
          ))}
          <a className="journey-masthead-cv hit-44" href={CV_PDF_URL} target="_blank" rel="noopener noreferrer">
            CV <span aria-hidden="true">↗</span>
            <span className="journey-sr"> (PDF, opens in a new tab)</span>
          </a>
        </p>
        <h2 ref={title} id="journey-title" className="journey-title">
          <span className="journey-title-line">Xavier</span>{' '}
          <em className="journey-title-line journey-title-turn">Hery</em>
        </h2>
        <p ref={dek} id="journey-dek" className="journey-dek">Choose a journey through my studies and work across borders.</p>
        <ol ref={list} className="journey-list" aria-label="Journeys" data-any-active={lit ? '' : undefined}>
          {JOURNEYS.map(journey => (
            <li key={journey.id} className="journey-item">
              <button
                ref={el => { if (el) buttons.current.set(journey.id, el); else buttons.current.delete(journey.id); }}
                type="button"
                className="journey"
                data-journey={journey.id}
                data-active={lit === journey.id ? '' : undefined}
                data-recommended={journey.recommended ? '' : undefined}
                onClick={() => { if (phase === 'choosing') enterJourney(journey.id); }}
                onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(journey.id); }}
                onPointerLeave={() => setHovered(h => (h === journey.id ? null : h))}
                onFocus={() => setFocused(journey.id)}
                onBlur={() => setFocused(f => (f === journey.id ? null : f))}
              >
                <span className="journey-index">
                  {journey.index}<span className="journey-slash"> /</span>
                </span>
                <span className="journey-name">{journey.title}</span>
                {journey.recommended && <span className="journey-mark">Recommended</span>}
                <span className="journey-line">
                  <Decoding text={journey.line} active={lit === journey.id} />
                </span>
                <span className="journey-rule" aria-hidden="true">
                  <span className="journey-rule-rest">{RULE_REST}</span>
                  <span className="journey-rule-ink"><span>{RULE_INK}</span></span>
                </span>
                <span className="journey-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body
  );
}
