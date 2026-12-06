import React, { useEffect, useRef } from 'react';
import { AsciiText } from './TerminalEditorial';
import { ProfileItinerary } from './ProfileItinerary';
import { createHeroCurrent } from './heroCurrent';
import { CV_DATA } from './cvData';
import {
  directWhales,
  heroZone,
  mixLane,
  notifyWhalePassage,
  smoothStepRange,
  whaleDirection,
  whalePassage,
  whaleStage,
  type Lane
} from './oceanDirection';
import { WHALE_PASSAGE_STATIC_P, passageBlendWeight, passageStillness } from './whalePassageScene';

// ============================================================================
// PROGRESSIVE OCEAN ENTRY (THE COVER) & THE INTRODUCTION AFTER THE JOURNEY
// ============================================================================

export interface ProgressiveOceanEntryProps {
  onExploreDossier: () => void;
  onDownloadPdf: () => void;
  /** The original CV, opened from the colophon */
  cvUrl: string;
}

export const NAME_WORDS = [
  { text: 'Xavier', offset: 0 },
  { text: 'Hery', offset: 1.5 }
];

/** One span per letter so each can break up on its own; spaces stay plain text. */
export const heroLetters = (text: string) =>
  Array.from(text).map((ch, i) =>
    ch === ' ' ? (
      ' '
    ) : (
      <span key={i} className="hero-letter" data-hero-letter>
        {ch}
      </span>
    )
  );

/** "XAVIER HERY" → "Xavier Hery", for the colophon's quiet voice. */
export const toTitleCase = (text: string) => text.toLowerCase().replace(/(^|[\s/·-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

// Whale lanes (main, companion) for each moment of the cover and introduction, chosen against
// the type: on arrival they frame the headline from above and below, so the scene fills the
// screen from the first frame; at the edges while the fragments own the middle, and beside the
// name. While the finished name holds, the main whale glides beneath it through the empty lower
// band — the one movement between two still compositions — so it never crosses the type. After
// the journey the introduction's statement and facts span line b to the margin, so the whales
// swim the open band beneath them.
export const LANES_SURFACE: Lane[] = [{ x: 0.74, y: 0.82 }, { x: 0.26, y: 0.2 }];
export const LANES_DESCENT: Lane[] = [{ x: 0.83, y: 0.8 }, { x: 0.13, y: 0.86 }];
export const LANES_NAME: Lane[] = [{ x: 0.85, y: 0.68 }, { x: 0.12, y: 0.9 }];
export const LANES_HOLD: Lane[] = [{ x: 0.36, y: 0.86 }, { x: 0.1, y: 0.92 }];
export const LANES_INTRO: Lane[] = [{ x: 0.24, y: 0.9 }, { x: 0.82, y: 0.95 }];
// One reading column on phones leaves no open field: the whales keep to the bottom edge
export const LANES_INTRO_NARROW: Lane[] = [{ x: 0.86, y: 0.95 }, { x: 0.12, y: 0.97 }];

/**
 * The hero current's canvas: fixed between the fluid (below) and the whales (above), so the
 * whales keep priority over the fragments. It redraws only when the scroll position changes.
 * Its frames also conduct where the whales swim. The ocean fills the whole screen from the first
 * frame: there is no surface line, no sky above it, and nothing measures the descent.
 */
export const HeroCurrentLayer: React.FC = React.memo(() => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = document.getElementById('home');
    const stage = section?.querySelector<HTMLElement>('[data-hero-stage]');
    if (!canvas || !section || !stage) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const nameEl = stage.querySelector<HTMLElement>('[data-hero-name]');
    if (!nameEl) return;

    const handle = createHeroCurrent({
      canvas,
      section,
      stage,
      letters: Array.from(stage.querySelectorAll<HTMLElement>('[data-hero-letter]')),
      nameEl,
      nameLines: Array.from(nameEl.querySelectorAll<HTMLElement>('[data-hero-name-line]')),
      horizon: stage.querySelector<HTMLElement>('[data-hero-horizon]'),
      onZones: (rects) => {
        if (rects.length === 0 && heroZone.rects.length === 0) return;
        heroZone.rects = rects;
        heroZone.version++;
      },
      onFrame: ({ t, stageTop, stageHeight }) => {
        // Arrival → descent → name, then the stage scrolls away as the Globe's runway rises and
        // the whales are let go, to swim on from wherever they are
        const toDescent = smoothStepRange(t, 0.04, 0.36);
        const toName = smoothStepRange(t, 0.4, 0.72);
        const toHold = smoothStepRange(t, 0.86, 1);
        const away = smoothStepRange(-stageTop / Math.max(1, stageHeight), 0.35, 0.95);
        const lanes = [0, 1].map((i) => {
          let lane = mixLane(LANES_SURFACE[i], LANES_DESCENT[i], toDescent);
          lane = mixLane(lane, LANES_NAME[i], toName);
          return mixLane(lane, LANES_HOLD[i], toHold);
        });
        directWhales('cover', 1 - away, lanes);
      }
    });
    return () => {
      handle.destroy();
      directWhales('cover', 0, LANES_SURFACE);
    };
  }, []);

  return <canvas ref={canvasRef} data-hero-current aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none w-full h-full" />;
});

// Experience: the stations fill the reading measure, so the whales swim the lower band of the
// screen, beneath the eye line, where the next station is only rising into view.
export const LANES_EXPERIENCE: Lane[] = [{ x: 0.17, y: 0.91 }, { x: 0.88, y: 0.96 }];
export const LANES_EXPERIENCE_NARROW: Lane[] = [{ x: 0.86, y: 0.95 }, { x: 0.12, y: 0.97 }];

// The rest of the deep water. Each section leaves one open field and its whales are set there.
// A lane centres a whale's habitat, it never pins the whale, and the companion follows above and
// behind the lead, so lanes were chosen by measuring how often a torso crosses the copy over
// long simulated swims (1440×900): the lead holding the right of the screen keeps the skills
// index, the education list and the interests clearest; the languages' swell leaves the lower
// right open; and at the last screen the lead rests to the right of the email. On phones the
// reading column fills the width, so the whales keep to the bottom edge throughout.
const LANES_RIGHT: Lane[] = [{ x: 0.85, y: 0.6 }, { x: 0.15, y: 0.95 }];
export const LANES_WORK = LANES_RIGHT;
export const LANES_SKILLS: Lane[] = [{ x: 0.78, y: 0.88 }, { x: 0.16, y: 0.95 }];
export const LANES_EDUCATION = LANES_RIGHT;
export const LANES_LANGUAGES: Lane[] = [{ x: 0.83, y: 0.64 }, { x: 0.12, y: 0.95 }];
export const LANES_INTERESTS = LANES_RIGHT;
export const LANES_CONTACT: Lane[] = [{ x: 0.86, y: 0.44 }, { x: 0.5, y: 0.97 }];
export const LANES_DEEP_NARROW: Lane[] = [{ x: 0.86, y: 0.95 }, { x: 0.12, y: 0.97 }];

export const LANES_GLOBE: Lane[] = [
  { x: 0.24, y: 0.82 },
  { x: 0.8, y: 0.84 }
];
export const LANES_GLOBE_NARROW: Lane[] = [
  { x: 0.86, y: 0.95 },
  { x: 0.12, y: 0.97 }
];

/**
 * The ambient whales around the Globe: they remain fully visible and swim gracefully
 * through the deep water, framing the Globe and destination cards throughout the journey.
 */
export const WhalesAroundGlobe: React.FC = () => {
  useEffect(() => {
    const runway = document.querySelector<HTMLElement>('[data-journey-runway]');
    if (!runway || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      const r = runway.getBoundingClientRect();
      const w = Math.min(
        smoothStepRange(vh - r.top, vh * 0.1, vh * 0.5),
        smoothStepRange(r.bottom, vh * 0.1, vh * 0.55)
      );
      whaleDirection.presence = 1;
      directWhales('globe', w, window.innerWidth < 768 ? LANES_GLOBE_NARROW : LANES_GLOBE);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      whaleDirection.presence = 1;
      directWhales('globe', 0, LANES_GLOBE);
    };
  }, []);
  return null;
};

/**
 * Holds the whales in composed lanes while a section is on screen: the hold builds as the
 * section rises into view and lets go as its end rises past mid-screen.
 */
export const WhaleStretch: React.FC<{ sectionId: string; lanes: readonly Lane[]; narrowLanes?: readonly Lane[] }> = ({
  sectionId,
  lanes,
  narrowLanes = lanes
}) => {
  useEffect(() => {
    const section = document.getElementById(sectionId);
    if (!section) return;
    let top = 0;
    let bottom = 0;
    const measure = () => {
      const r = section.getBoundingClientRect();
      top = r.top + window.scrollY;
      bottom = r.bottom + window.scrollY;
      update();
    };
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      const sy = window.scrollY;
      const weight = Math.min(
        smoothStepRange(sy + vh - top, vh * 0.1, vh * 0.5),
        smoothStepRange(bottom - sy, vh * 0.05, vh * 0.55)
      );
      directWhales(sectionId, weight, window.innerWidth < 768 ? narrowLanes : lanes);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      directWhales(sectionId, 0, lanes);
    };
  }, [sectionId, lanes, narrowLanes]);
  return null;
};

export const ProgressiveOceanEntry: React.FC<ProgressiveOceanEntryProps> = React.memo(() => {
  return (
    <>
      {/* Cover: a scroll runway with a pinned stage. The headline's real letters break into the
          current drawn by HeroCurrentLayer, which gathers them into the name; the stage is kept
          out of the word-reveal system because it does not move while pinned. */}
      <section id="home" data-editorial-section className="hero-runway relative">
        <div className="hero-stage" data-hero-stage data-ascii-preserve>
          <div className="minimal-hero ed-grid">
            {/* The cover's line is the page's epigraph; the name below is its one h1 */}
            <p className="display cover-title">
              <span className="sr-only">A journey without horizons</span>
              <span className="cover-line" aria-hidden="true">
                {heroLetters('A journey without')}
                {/* An invisible datum under the first line: it times the letters' break-up, never drawn */}
                <span className="hero-horizon" data-hero-horizon />
              </span>
              <span className="cover-line cover-line--drift" aria-hidden="true">
                {heroLetters('horizons')}
              </span>
            </p>
          </div>
          <div className="hero-scroll-cue" data-hero-chrome aria-hidden="true">
            <span className="hero-scroll-cue-text">Scroll</span>
            <div className="hero-scroll-cue-line" />
          </div>
          {/* The type the ASCII name resolves into; the semantic heading follows the stage */}
          <p className="hero-name ed-grid" data-hero-name aria-hidden="true">
            <span className="hero-name-first" data-hero-name-line>Xavier</span>
            <span className="hero-name-last" data-hero-name-line>Hery</span>
          </p>
        </div>
        {/* The page's one h1. With motion the name resolved on the stage carries it visually, so it
            is clipped (and kept out of the word system); without motion it is set as type here. */}
        <h1 className="intro-name intro-name--carried" data-ascii-preserve>
          <span className="intro-name-first"><AsciiText text="Xavier" /></span>{' '}
          <span className="intro-name-last"><AsciiText text="Hery" /></span>
        </h1>
      </section>
    </>
  );
});

/**
 * The introduction: the personal statement, met in the deep water after the city journey.
 * It uses the shared ASCII word reveal like every other
 * section; the whales keep to its open left field while it reads.
 */
const essca = CV_DATA.education[0];
const shanghai = CV_DATA.locations.find((l) => l.id === 'shanghai');

/** The facts a recruiter scans for, read straight from the CV data. */
const INTRO_FACTS = [
  { label: 'Studying', value: `${essca.degree}, ${essca.institution}, ${essca.date}` },
  ...(shanghai ? [{ label: 'Exchange', value: `${shanghai.city}, ${shanghai.period}` }] : []),
  { label: 'Experience', value: CV_DATA.experiences.map((e) => toTitleCase(e.company)).join(' · ') },
  { label: 'Languages', value: CV_DATA.languages.slice(0, 3).map((l) => l.language).join(' · ') }
];

export const OceanIntroduction: React.FC = React.memo(() => (
  <section id="introduction" tabIndex={-1} aria-labelledby="profile-title" data-editorial-section className="terminal-overview relative">
    <div className="profile-spread">
      <header className="profile-heading">
        <h2 id="profile-title" className="intro-kicker meta">
          <AsciiText text="Profile" />
        </h2>
        <p className="lead" data-text-rank="2"><AsciiText text={CV_DATA.heroIntroConcise} /></p>
      </header>
      <ProfileItinerary />
    </div>
    <aside className="profile-aside" aria-label="Professional summary">
      <p className="intro-support" data-text-rank="3"><AsciiText text={CV_DATA.heroIntroSecondary} /></p>
      <dl className="intro-facts">
        {INTRO_FACTS.map((fact) => (
          <div key={fact.label}>
            <dt className="meta"><AsciiText text={fact.label} /></dt>
            <dd className="item"><AsciiText text={fact.value} /></dd>
          </div>
        ))}
      </dl>
    </aside>
  </section>
));

/**
 * Fallback continuous-scroll runway (?magneticCV=0): zero-text open deep water between
 * #introduction and #experience driving whalePassage progress p ∈ [0, 1] directly from scroll.
 * Under prefers-reduced-motion: reduce, collapses to 100svh and holds the calm p = 0.54 tableau.
 */
export const WhalePassageRunway: React.FC = React.memo(() => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let top = 0;
    let height = 0;
    let frame = 0;

    const update = () => {
      frame = 0;
      const vh = Math.max(1, window.innerHeight);
      const sy = window.scrollY;
      const reduced = motion.matches;
      let nextActive = false;
      let nextProgress = 0;
      let nextBlend = 0;
      let nextStillness = 0;

      if (reduced) {
        const mid = sy + vh * 0.5;
        if (height > 1 && mid >= top && mid <= top + height) {
          nextActive = true;
          nextProgress = WHALE_PASSAGE_STATIC_P;
          nextBlend = 1;
          nextStillness = passageStillness(WHALE_PASSAGE_STATIC_P);
        }
      } else if (height > 1) {
        const start = top - vh * 0.25;
        const end = top + height - vh * 0.75;
        if (end > start && sy > start && sy < end) {
          nextActive = true;
          nextProgress = Math.max(0, Math.min(1, (sy - start) / (end - start)));
          nextBlend = passageBlendWeight(nextProgress, 'scroll');
          nextStillness = passageStillness(nextProgress);
        }
      }

      const changed =
        whalePassage.active !== nextActive ||
        whalePassage.reduced !== reduced ||
        Math.abs(whalePassage.progress - nextProgress) > 1e-4;
      whalePassage.active = nextActive;
      whalePassage.mode = 'scroll';
      whalePassage.reduced = reduced;
      whalePassage.progress = nextProgress;
      whalePassage.blend = nextBlend;
      whalePassage.stillness = nextStillness;
      if (changed) notifyWhalePassage();
    };

    const measure = () => {
      const r = el.getBoundingClientRect();
      top = r.top + window.scrollY;
      height = r.height;
      update();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    motion.addEventListener('change', measure);
    measure();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      motion.removeEventListener('change', measure);
      whalePassage.active = false;
      whalePassage.progress = 0;
      whalePassage.blend = 0;
      whalePassage.stillness = 0;
      whalePassage.reduced = false;
      notifyWhalePassage();
    };
  }, []);

  return <div ref={ref} data-whale-passage aria-hidden="true" className="whale-passage-runway" />;
});
