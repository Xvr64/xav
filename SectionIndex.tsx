import React, { useEffect, useRef } from 'react';
import { publishFixedCopy } from './oceanDirection';

/**
 * The page's fixed corner: strictly the quiet Menu trigger (it opens the
 * command console, also on Ctrl+K / ⌘K), persistent across desktop and mobile.
 * Publishes its bounding box so the whales thin behind it (whaleVeil.ts).
 */
export const SectionIndex: React.FC<{ cvUrl?: string; onOpenConsole?: () => void }> = ({ onOpenConsole }) => {
  const root = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const publish = () => {
      const rects = Array.from(el.children, (child) => child.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ left: r.left, top: r.top, width: r.width, height: r.height }));
      publishFixedCopy('controls', rects);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    window.addEventListener('resize', publish);
    document.fonts?.ready.then(publish, () => undefined);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', publish);
      publishFixedCopy('controls', []);
    };
  }, []);

  if (!onOpenConsole) return null;

  return (
    <aside ref={root} className="fixed-top-controls" aria-label="Site actions">
      <button
        type="button"
        className="desktop-console-trigger meta"
        aria-label="Menu: chapters, CV and contact"
        aria-keyshortcuts="Control+K Meta+K"
        title="Chapters, CV and contact (Ctrl+K)"
        onClick={onOpenConsole}
      >
        Menu
      </button>
    </aside>
  );
};
