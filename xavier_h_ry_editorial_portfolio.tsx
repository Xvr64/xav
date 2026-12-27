
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Download, X, Check } from 'lucide-react';
import { AsciiText, useEditorialScroll } from './TerminalEditorial';
import { mountLanternCursor } from './lanternCursor';
import { mountPlankton } from './plankton';
import { CV_DATA, CV_PDF_URL } from './cvData';
import { ReadingZoneTracker } from './ReadingZoneTracker';
import { SectionIndex } from './SectionIndex';
import { DepthGauge } from './DepthGauge';
import { JourneyGlobe } from './JourneyGlobe';
import { AsciiWhaleBackground } from './AsciiWhaleBackground';
import { AsciiOceanField } from './AsciiOceanField';
import { CreationIntro } from './CreationIntro';
import { CommandConsole } from './CommandConsole';
import { navigateToSection } from './navigateSection';
import {
  WhalesAroundGlobe,
  HeroCurrentLayer,
  LANES_CONTACT,
  LANES_DEEP_NARROW,
  LANES_EDUCATION,
  LANES_EXPERIENCE,
  LANES_EXPERIENCE_NARROW,
  LANES_INTERESTS,
  LANES_LANGUAGES,
  LANES_SKILLS,
  LANES_WORK,
  LANES_INTRO,
  LANES_INTRO_NARROW,
  OceanIntroduction,
  ProgressiveOceanEntry,
  WhalePassageRunway,
  WhaleStretch,
  toTitleCase
} from './OceanEntry';
import { magneticCV } from './magneticCVState';
import { mountMagneticCV } from './magneticCV';
import { mountMoments } from './momentHost';
import { MomentControl } from './MomentControl';
import { moments } from './moments';
import './magneticCV.css';
import { GLOBAL_PORTFOLIO_CSS } from './portfolioStyles';

// ============================================================================
// PAGE COMPOSITION — the layers and sections live in their own modules:
//   cvData.ts (content) · abyssPalette.ts (the descent's colours) · oceanDirection.ts (shared
//   whale lanes and reading zones) · ReadingZoneTracker.tsx · AsciiWhaleBackground.tsx ·
//   JourneyGlobe.tsx · OceanEntry.tsx (cover and introduction) · portfolioStyles.ts
// ============================================================================

interface RevealBlockProps {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
  variant?: 'section' | 'item';
}

// Layout-only wrapper; one shared controller owns all editorial scroll updates.
const RevealBlock: React.FC<RevealBlockProps> = ({ children, className = '' }) => (
  <div className={className}>{children}</div>
);
const BioWords = AsciiText;

interface FloatingSectionHeaderProps {
  title: string;
  /** One of the three header forms on the grid's named lines (terminal.css): "benchmark" sets the
      title from the margin, "indented" sets it in on line b, "monument" spans the measure for
      the last word. */
  layout?: 'benchmark' | 'indented' | 'monument';
}

/** A section opens on its title alone: one word in the display voice, and the water around it. */
const FloatingSectionHeader: React.FC<FloatingSectionHeaderProps> = ({ title, layout = 'benchmark' }) => (
  <header className={`section-head section-head--${layout} ed-grid relative z-10`}>
    <h2 className="ocean-h2 text-[#171717]">
      <BioWords text={title} />
    </h2>
  </header>
);

const Skills = () => (
  <section id="skills" data-editorial-section className="relative">
    <RevealBlock variant="section">
      <FloatingSectionHeader layout="benchmark" title="Skills & tools" />
    </RevealBlock>

    {/* An architectural triptych: three disciplines side by side, each with its display
        heading and ruled tool list. The CV's summaries stay in cvData. */}
    <div className="skill-index">
      {CV_DATA.skills.map((category, idx) => (
        <RevealBlock key={category.id} delayMs={idx * 110} className="skill-row">
          <h3 className="skill-label entry-title">
            <BioWords text={category.title} />
          </h3>
          <ul className="skill-items">
            {category.items.map((skill) => (
              <li key={skill.name} className="skill-item item">
                <span className="skill-item-name">
                  <BioWords text={skill.name} />
                </span>
                <span className="skill-item-tick" aria-hidden="true" data-ascii-preserve />
              </li>
            ))}
          </ul>
        </RevealBlock>
      ))}
    </div>
  </section>
);

const Education = () => (
  <section id="education" data-editorial-section className="relative">
    <RevealBlock variant="section">
      <FloatingSectionHeader layout="indented" title="Education" />
    </RevealBlock>

    {/* Two tiers: the degree reads first as an entry; the schools before it follow as a
        ruled list. Every row keeps the same lines: date on a, name on b, place on c. */}
    <div className="edu-list">
      {CV_DATA.education.map((edu, idx) => (
        <RevealBlock key={edu.id} delayMs={idx * 80}>
          {idx === 1 && (
            <p className="edu-tier-label meta">
              <BioWords text="Schools" />
            </p>
          )}
          <article className={`edu-entry ed-grid relative ${edu.degree ? 'edu-entry--degree' : 'edu-entry--school'}`}>
            <p className="edu-when meta">
              <BioWords text={edu.date} />
            </p>
            <div className="edu-body">
              <h3 className={edu.degree ? 'entry-title' : 'item'}>
                <BioWords text={edu.institution} />
              </h3>
              {edu.degree && (
                <p className="edu-degree">
                  <BioWords text={edu.degree} />
                </p>
              )}
              {edu.highlights && edu.highlights.length > 0 && (
                <div className="edu-highlights">
                  {edu.highlights.map((h, hIdx) => (
                    <p key={hIdx} className="body-copy text-[#2B353B]">
                      <BioWords text={h} />
                    </p>
                  ))}
                </div>
              )}
            </div>
            <p className="edu-where meta">
              <BioWords text={edu.locationLabel} />
            </p>
          </article>
        </RevealBlock>
      ))}
    </div>
  </section>
);

export default function App() {
  React.useLayoutEffect(() => magneticCV ? mountMagneticCV() : undefined, []);
  useEditorialScroll();
  useEffect(() => mountLanternCursor(), []);
  useEffect(() => mountPlankton(), []);
  useEffect(() => mountMoments(), []);

  const [cvModalOpen, setCvModalOpen] = useState<boolean>(false);
  const [consoleOpen, setConsoleOpen] = useState<boolean>(false);
  const [expandedExp, setExpandedExp] = useState<Record<string, boolean>>({});
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);
  const [copiedPhone, setCopiedPhone] = useState<boolean>(false);
  const [downloadToast, setDownloadToast] = useState<boolean>(false);

  useEffect(() => {
    document.title = 'Xavier Hery | International Business, Technology, Strategy';
  }, []);

  const scrollToSection = useCallback((id: string) => {
    navigateToSection(id);
  }, []);

  const handleExploreDossier = useCallback(() => {
    scrollToSection('experience');
  }, [scrollToSection]);

  const ORIGINAL_CV_PDF_URL = CV_PDF_URL;
  const ORIGINAL_CV_FILENAME = 'Engl CV Xavier Hery.pdf';

  const handleDownloadOriginalCv = useCallback(() => {
    const link = document.createElement('a');
    link.href = ORIGINAL_CV_PDF_URL;
    link.download = ORIGINAL_CV_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloadToast(true);
    setTimeout(() => setDownloadToast(false), 3500);
  }, []);

  // CV preview dialog: focus moves to its close control on open, stays inside while it is open
  // (Tab wraps, Escape closes) and returns to the control that opened it.
  const cvDialogRef = useRef<HTMLDivElement | null>(null);
  const cvCloseRef = useRef<HTMLButtonElement | null>(null);
  const cvReturnFocusRef = useRef<HTMLElement | null>(null);
  const closeCvModal = useCallback(() => setCvModalOpen(false), []);

  useEffect(() => {
    if (!cvModalOpen) return;
    cvReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cvCloseRef.current?.focus();
    return () => {
      cvReturnFocusRef.current?.focus();
    };
  }, [cvModalOpen]);

  const handleCvDialogKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setCvModalOpen(false);
      return;
    }
    if (e.key !== 'Tab' || !cvDialogRef.current) return;
    const focusable = Array.from(
      cvDialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), iframe')
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }, []);

  const handleCopyEmail = useCallback(() => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(CV_DATA.email).catch(() => undefined);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    }
  }, []);

  const handleCopyPhone = useCallback(() => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(CV_DATA.phone).catch(() => undefined);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    }
  }, []);

  const handlePreviewCv = useCallback(() => {
    const isMobilePdf =
      typeof window !== 'undefined' &&
      (window.matchMedia('(hover: none) and (pointer: coarse)').matches || window.innerWidth < 768);
    if (isMobilePdf) {
      window.open(ORIGINAL_CV_PDF_URL, '_blank', 'noopener,noreferrer');
      return;
    }
    setCvModalOpen(true);
  }, []);

  const toggleExpDetails = useCallback((id: string) => {
    setExpandedExp((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  return (
    <div className={`terminal-portfolio ${magneticCV ? 'magnetic-cv' : ''} min-h-screen w-full max-w-full bg-[var(--ocean-background)] text-[#171717] antialiased selection:bg-neutral-700 selection:text-[#EDEDED]`}>
      <style>{GLOBAL_PORTFOLIO_CSS}</style>
      <CreationIntro />

      <ReadingZoneTracker />
      {/* The ASCII water every other layer sits in; first, so it stacks beneath the hero current */}
      <AsciiOceanField />
      <HeroCurrentLayer />
      <WhaleStretch sectionId="introduction" lanes={LANES_INTRO} narrowLanes={LANES_INTRO_NARROW} />
      <WhaleStretch sectionId="experience" lanes={LANES_EXPERIENCE} narrowLanes={LANES_EXPERIENCE_NARROW} />
      <WhaleStretch sectionId="work" lanes={LANES_WORK} narrowLanes={LANES_DEEP_NARROW} />
      <WhaleStretch sectionId="skills" lanes={LANES_SKILLS} narrowLanes={LANES_DEEP_NARROW} />
      <WhaleStretch sectionId="education" lanes={LANES_EDUCATION} narrowLanes={LANES_DEEP_NARROW} />
      <WhaleStretch sectionId="languages" lanes={LANES_LANGUAGES} narrowLanes={LANES_DEEP_NARROW} />
      <WhaleStretch sectionId="interests" lanes={LANES_INTERESTS} narrowLanes={LANES_DEEP_NARROW} />
      <WhaleStretch sectionId="contact" lanes={LANES_CONTACT} narrowLanes={LANES_DEEP_NARROW} />
      <WhalesAroundGlobe />
      <AsciiWhaleBackground mode="ambient" />
      <SectionIndex cvUrl={ORIGINAL_CV_PDF_URL} onOpenConsole={() => setConsoleOpen(true)} />
      <DepthGauge />

      {downloadToast && (
        <div aria-hidden="true" className="fixed top-20 right-6 z-50 bg-[#171717]/90 backdrop-blur-md text-[#F5F3EE] border border-[#B6C5B0] px-4 py-3 shadow-lg flex items-center gap-3 font-mono text-xs">
          <Check className="w-4 h-4 text-[#B6C5B0]" />
          <span>Downloading {ORIGINAL_CV_FILENAME}</span>
        </div>
      )}
      {/* One polite live region announces what the copy and download controls just did */}
      <p className="sr-only" role="status" aria-live="polite">
        {copiedEmail
          ? 'Email address copied to clipboard.'
          : copiedPhone
            ? 'Phone number copied to clipboard.'
            : downloadToast
              ? `Downloading ${ORIGINAL_CV_FILENAME}.`
              : ''}
      </p>

      <main className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 ocean-legible overflow-x-clip">
        {/* SECTION 01: PROGRESSIVE OCEAN ENTRY (Hero Preserved) */}
        <ProgressiveOceanEntry
          onExploreDossier={handleExploreDossier}
          onDownloadPdf={handleDownloadOriginalCv}
          cvUrl={ORIGINAL_CV_PDF_URL}
        />

        {/* THE DESCENT: straight from the cover into the Globe's pinned runway. The whales give way
            as it rises; the city journey takes the runway, and the water darkens with it, reaching
            the deep ocean as the last city's dwell ends. The scroll position IS the timeline. */}
        <section id="journey" aria-label={`Journey through ${CV_DATA.locations.length} cities`} className="relative">
          <div
            data-journey-runway
            data-ascii-preserve
            className="journey-runway relative w-full max-w-full"
          >
            <div className="sticky top-0 h-[100svh] w-full max-w-full overflow-hidden">
              <JourneyGlobe locations={CV_DATA.locations} />
            </div>
          </div>
        </section>

        {/* SECTION 02: INTRODUCTION — in the deep water, once the journey has ended */}
        <OceanIntroduction />

        {!magneticCV && <WhalePassageRunway />}

        <div className="cv-arch">
          {/* SECTION 03: EXPERIENCE (De-boxed, Floating Editorial Timeline) */}
          {/* A sounding log: each internship is a station sitting on its own datum line, like the
              cover's headline on the horizon, with its record hanging below in the water. */}
          <section id="experience" data-editorial-section className="relative">
            <RevealBlock variant="section">
              <FloatingSectionHeader layout="benchmark" title="Experience" />
            </RevealBlock>

            <div className="entry-list entry-list--wide station-list">
              {CV_DATA.experiences.map((exp, idx) => {
                const isOpen = !!expandedExp[exp.id];
                return (
                  <RevealBlock key={exp.id} delayMs={idx * 100}>
                    <article className="exp-entry station ed-grid relative">
                      <p className="exp-when meta">
                        <BioWords text={exp.date} />
                      </p>
                      <div className="exp-who">
                        <h3 className="exp-company entry-title">
                          <BioWords text={toTitleCase(exp.company)} />
                        </h3>
                        <p className="exp-role">
                          <BioWords text={exp.role} />
                        </p>
                        {exp.verbatimPoints.length > 0 && (
                          <button
                            type="button"
                            className="exp-toggle text-control text-control--bare"
                            aria-expanded={isOpen}
                            aria-controls={`exp-details-${exp.id}`}
                            data-ascii-preserve
                            onClick={() => toggleExpDetails(exp.id)}
                          >
                            {isOpen ? 'close −' : 'details +'}
                          </button>
                        )}
                      </div>
                      {/* What the internship covered, as three plain entries on the annotation line.
                          The CV's full wording stays in cvData (verbatimPoints) and is revealed on demand. */}
                      {exp.domainTag && (
                        <ul className="exp-scope" aria-label="Scope">
                          {exp.domainTag.split(/\s+\/\s+/).map((tag) => (
                            <li key={tag} className="item">
                              <BioWords text={tag} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {isOpen && exp.verbatimPoints.length > 0 && (
                        <ul id={`exp-details-${exp.id}`} className="exp-details" data-ascii-preserve>
                          {exp.verbatimPoints.map((pt, pIdx) => (
                            <li key={pIdx} className="body-copy text-[#2B353B]">
                              {pt}
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  </RevealBlock>
                );
              })}
            </div>
          </section>

          {/* SECTION 04: SELECTED WORK (Compact Creative & AI-Built Dossiers) */}
          <section id="work" data-editorial-section className="relative">
            <RevealBlock variant="section">
              <FloatingSectionHeader layout="indented" title="Selected work" />
            </RevealBlock>

            <div className="work-list">
              {CV_DATA.work.map((item, idx) => (
                <RevealBlock key={item.id} delayMs={idx * 90}>
                  <article className="work-entry ed-grid relative">
                    <p className="work-when meta">
                      <BioWords text={item.date} />
                    </p>
                    <div className="work-body">
                      <div className="work-head">
                        <h3 className="entry-title">
                          <BioWords text={item.title} />
                        </h3>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="work-link hit-44"
                          >
                            <BioWords text={item.urlLabel ?? item.url} /> <span aria-hidden="true" data-ascii-preserve>↗</span>
                          </a>
                        )}
                      </div>
                      <p className="work-summary body-copy">
                        <BioWords text={item.summary} />
                      </p>
                    </div>
                    <ul className="work-tools" aria-label="Tools">
                      {item.tools.map((tool) => (
                        <li key={tool} className="meta">
                          <BioWords text={tool} />
                        </li>
                      ))}
                    </ul>
                  </article>
                </RevealBlock>
              ))}
            </div>
            <MomentControl moment="skin" text="look under the skin" hidden />
          </section>

          {magneticCV ? <><Education /><Skills /></> : <><Skills /><Education /></>}

          {/* SECTION 06: LANGUAGES (Open Typographic Matrix) */}
          <section id="languages" data-editorial-section className="relative">
            <RevealBlock variant="section">
              <FloatingSectionHeader layout="benchmark" title="Languages" />
            </RevealBlock>

            <div className="lang-list">
              {CV_DATA.languages.map((lang, idx) => (
                <RevealBlock key={lang.id} delayMs={idx * 60} className="lang-row ed-grid">
                  <h3 className="lang-name display" data-native={lang.native?.text} data-native-lang={lang.native?.lang}>
                    <BioWords text={lang.language} />
                  </h3>
                  <p className="lang-level meta">
                    {lang.levelCode && (
                      <>
                        <BioWords text={lang.levelCode} />
                        <span aria-hidden="true"> <AsciiText text="·" /> </span>
                      </>
                    )}
                    <BioWords text={lang.levelWord} />
                    {lang.certification && (
                      <>
                        <span aria-hidden="true"> <AsciiText text="·" /> </span>
                        <BioWords text={lang.certification} />
                      </>
                    )}
                  </p>
                </RevealBlock>
              ))}
            </div>
          </section>

          {/* SECTION 07: PERSONAL INTERESTS (Open Vignettes) */}
          <section id="interests" data-editorial-section className="relative">
            <RevealBlock variant="section">
              <FloatingSectionHeader layout="benchmark" title="Interests" />
            </RevealBlock>

            <div className="interest-list">
              {CV_DATA.interests.map((interest, idx) => (
                <RevealBlock key={interest.id} delayMs={idx * 80} className="interest ed-grid">
                  <h3 className="interest-label meta">
                    <BioWords text={toTitleCase(interest.title)} />
                  </h3>
                  <ul>
                    {interest.bullets.map((b, bIdx) => (
                      <li key={bIdx}>
                        <BioWords text={b} />
                      </li>
                    ))}
                  </ul>
                </RevealBlock>
              ))}
            </div>
            {moments.instrument && (
              <div className="interest-sound ed-grid">
                <MomentControl moment="instrument" text="hear it" />
              </div>
            )}
          </section>

          {/* SECTION 08: CONTACT & DOSSIER (Direct Correspondence Suite) */}
          {/* Kept within one screen on desktop so the final, resting view holds the whole section */}
          <section id="contact" data-editorial-section className="relative">
            <RevealBlock variant="section">
              <FloatingSectionHeader layout="monument" title="Contact" />
            </RevealBlock>

            {/* The address is the last large statement of the descent, its label hanging on line a */}
            <div className="contact-mail ed-grid">
              <p className="contact-label meta">
                <AsciiText text="Email" />
              </p>
              <div className="contact-mail-body">
                <a href={CV_DATA.emailHref} className="contact-address text-[#171717]">
                  <AsciiText text={CV_DATA.email} />
                </a>
                <div className="contact-actions">
                  <button type="button" onClick={handleCopyEmail} className="text-control text-control--bare">
                    <AsciiText text={copiedEmail ? 'copied to clipboard' : 'copy address'} />
                  </button>
                </div>
              </div>
            </div>

            {/* The closing row, ruled like a colophon: the CV on line b, LinkedIn on line c */}
            <footer className="contact-foot ed-grid">
              <p className="contact-label meta">
                <AsciiText text="CV" />
              </p>
              <div className="contact-cv">
                <h3 className="item">
                  <BioWords text="Curriculum vitae" />
                </h3>
                <p className="meta">
                  <BioWords text="English · PDF" />
                </p>
                <div className="contact-actions">
                  <button type="button" onClick={handlePreviewCv} className="text-control text-control--bare" aria-haspopup="dialog">
                    <AsciiText text="preview" />
                  </button>
                  <button type="button" onClick={handleDownloadOriginalCv} className="text-control text-control--bare">
                    <AsciiText text="download" />
                  </button>
                </div>
              </div>
              <div className="contact-elsewhere">
                <ul>
                  <li className="item">
                    <a href={CV_DATA.linkedin} target="_blank" rel="noopener noreferrer"><AsciiText text="LinkedIn" /></a>
                  </li>
                  <li className="item">
                    <a href={CV_DATA.phoneHref}><AsciiText text={CV_DATA.phone} /></a>
                  </li>
                  <li>
                    <button type="button" onClick={handleCopyPhone} className="text-control text-control--bare">
                      <AsciiText text={copiedPhone ? 'copied phone' : 'copy phone'} />
                    </button>
                  </li>
                </ul>
                <p className="meta contact-sign">
                  <AsciiText text={`© ${new Date().getFullYear()} ${toTitleCase(CV_DATA.name)}`} />
                </p>
              </div>
              <MomentControl moment="breach" text="return to the surface" className="contact-surface" fallback={() => { (document.activeElement as HTMLElement | null)?.blur(); navigateToSection('home'); }} />
            </footer>
          </section>
        </div>
      </main>

      <CommandConsole
        open={consoleOpen}
        onOpen={() => setConsoleOpen(true)}
        onClose={() => setConsoleOpen(false)}
        onDownloadCv={handleDownloadOriginalCv}
        onCopyEmail={handleCopyEmail}
        onCopyPhone={handleCopyPhone}
      />

      {/* CV Modal Preview — Embeds the exact original Engl CV Xavier Hery.pdf */}
      {cvModalOpen && (
        <div
          onClick={closeCvModal}
          className="fixed inset-0 z-50 bg-[#171717]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
        >
          <div
            ref={cvDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cv-preview-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleCvDialogKeyDown}
            className="bg-[#F5F3EE] border border-[#171717] w-full max-w-4xl h-[88vh] max-h-full flex flex-col shadow-2xl"
          >
            <div className="px-4 sm:px-6 py-3.5 bg-[#171717] text-[#F5F3EE] flex justify-between items-center gap-3">
              <span id="cv-preview-title" className="font-mono text-xs truncate">{ORIGINAL_CV_FILENAME}</span>
              <div className="flex items-center gap-2.5">
                <a
                  href={ORIGINAL_CV_PDF_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hit-44 px-3 py-1.5 bg-[#F5F3EE]/10 hover:bg-[#F5F3EE]/20 transition-colors text-[#F5F3EE] font-mono text-[13px]"
                >
                  Open Tab
                </a>
                <button
                  type="button"
                  onClick={handleDownloadOriginalCv}
                  className="hit-44 px-3 py-1.5 bg-[#B6C5B0] hover:bg-[#9BB4B5] transition-colors text-[#171717] font-mono text-[13px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
                <button
                  ref={cvCloseRef}
                  type="button"
                  onClick={closeCvModal}
                  aria-label="Close CV preview"
                  className="hit-44 p-1 text-[#F5F3EE] hover:text-[#9BB4B5] transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#EFECE6] overflow-hidden">
              <iframe
                src={ORIGINAL_CV_PDF_URL}
                title={ORIGINAL_CV_FILENAME}
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

