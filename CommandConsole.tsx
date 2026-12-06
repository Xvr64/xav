import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CV_DATA } from './cvData';
import { CV_SECTIONS } from './sections';
import { navigateToSection } from './navigateSection';
import {
  decodeSoundEnabled,
  disableDecodeSound,
  disposeDecodeSound,
  enableDecodeSound,
  onDecodeSoundChange,
  syncDecodeSoundVisibility
} from './decodeAudio';

export interface CommandItem {
  id: string;
  group: 'Chapters' | 'Actions';
  label: string;
  hint: string;
  run: () => void;
}

export interface CommandConsoleProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDownloadCv: () => void;
  onCopyEmail: () => void;
  onCopyPhone: () => void;
}

export const CommandConsole: React.FC<CommandConsoleProps> = ({
  open,
  onOpen,
  onClose,
  onDownloadCv,
  onCopyEmail,
  onCopyPhone
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [soundOn, setSoundOn] = useState(decodeSoundEnabled);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const unsubscribe = onDecodeSoundChange(setSoundOn);
    const onVisibility = () => syncDecodeSoundVisibility(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      disposeDecodeSound();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const root = document.documentElement;
        if (root.hasAttribute('data-arrival') || root.hasAttribute('data-creation')) return;
        e.preventDefault();
        if (open) onClose();
        else onOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpen, onClose]);

  useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery('');
      setCursor(0);
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    } else if (returnFocusRef.current?.isConnected) {
      returnFocusRef.current.focus({ preventScroll: true });
      returnFocusRef.current = null;
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const chapters: CommandItem[] = [
      { id: 'home', group: 'Chapters', label: 'Cover / Top', hint: '#home', run: () => navigateToSection('home') },
      ...CV_SECTIONS.map((s) => ({
        id: s.id,
        group: 'Chapters' as const,
        label: s.label,
        hint: `#${s.id}`,
        run: () => navigateToSection(s.id)
      }))
    ];
    const actions: CommandItem[] = [
      { id: 'cv-download', group: 'Actions', label: 'Download CV (PDF)', hint: 'Engl CV Xavier Hery.pdf', run: onDownloadCv },
      { id: 'copy-email', group: 'Actions', label: 'Copy email address', hint: CV_DATA.email, run: onCopyEmail },
      { id: 'copy-phone', group: 'Actions', label: 'Copy phone number', hint: CV_DATA.phone, run: onCopyPhone },
      {
        id: 'linkedin',
        group: 'Actions',
        label: 'Open LinkedIn',
        hint: CV_DATA.linkedinDisplay,
        run: () => window.open(CV_DATA.linkedin, '_blank', 'noopener,noreferrer')
      },
      {
        id: 'sound',
        group: 'Actions',
        label: soundOn ? 'Mute decoding sound' : 'Enable decoding sound',
        hint: soundOn ? 'sound on' : 'sound off',
        run: () => {
          if (decodeSoundEnabled()) disableDecodeSound();
          else void enableDecodeSound();
        }
      }
    ];
    return [...chapters, ...actions];
  }, [soundOn, onDownloadCv, onCopyEmail, onCopyPhone]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) => item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open || typeof document === 'undefined') return null;

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute(filtered[cursor]);
    }
  };

  return createPortal(
    <div
      className="cmd-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Command console"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="cmd-dialog">
        <div className="cmd-head">
          <span className="cmd-prompt" aria-hidden="true">&gt;_</span>
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to chapter or action…"
            aria-label="Filter commands"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="cmd-esc" onClick={onClose}>
            esc
          </button>
        </div>
        <ul className="cmd-list" role="listbox" aria-label="Commands">
          {filtered.length === 0 ? (
            <li className="cmd-empty">No matching command.</li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id} role="option" aria-selected={idx === cursor}>
                <button
                  type="button"
                  className={`cmd-item ${idx === cursor ? 'is-active' : ''}`}
                  onMouseEnter={() => setCursor(idx)}
                  onClick={() => execute(item)}
                >
                  <span className="cmd-item-group">{item.group}</span>
                  <span className="cmd-item-label">{item.label}</span>
                  <span className="cmd-item-hint">{item.hint}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>,
    document.body
  );
};
