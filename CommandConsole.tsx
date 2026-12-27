import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CV_DATA } from './cvData';
import { GAUGE_SECTIONS } from './DepthGauge';
import { navigateToSection } from './navigateSection';
import {
  decodeSoundEnabled,
  disableDecodeSound,
  disposeDecodeSound,
  enableDecodeSound,
  onDecodeSoundChange,
  syncDecodeSoundVisibility
} from './decodeAudio';

/**
 * The ⌘K console, set as a PowerShell session: a prompt, two listings (the chapters as a
 * directory, the actions as commands), a block cursor and inline completion. Typing filters
 * the listings; ↑↓ select a row, Tab completes it, Enter runs it.
 *
 * Running a row plays it as a session would: the command types itself at the prompt, Enter
 * commits the line, the shell answers underneath, a fresh prompt appears, then the action
 * happens. Whatever the browser only allows inside the click itself (the clipboard, audio)
 * runs at the click; the rest runs once the answer is printed, well inside a second.
 */
export interface CommandItem {
  id: string;
  group: 'Chapters' | 'Actions';
  /** What the row would type at the prompt (`cd 02-experience`, `Copy-Email`). */
  command: string;
  /** First column: the item's mode (`d----`) or command type (`Cmdlet`). */
  mode: string;
  /** Second column: the directory or command name. */
  name: string;
  /** Last column: what it is or does, in plain words. */
  label: string;
  /** The shell's answer, printed under the committed command. */
  response: string;
  /** 'click': must run inside the user's gesture (clipboard, audio); 'after': once answered. */
  timing: 'click' | 'after';
  /** Moves the page: the console closes first so the reader sees it travel. */
  navigates?: boolean;
  /** Draws a filling progress bar under the answer before the action runs (a download). */
  progress?: boolean;
  /** Printed instead of `response` when `run` resolves to false. */
  failure?: string;
  run: () => void | Promise<boolean>;
}

interface HistoryEntry {
  command: string;
  response: string;
  /** 0–100 while a progress bar fills under the answer. */
  progress?: number;
}

export interface CommandConsoleProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDownloadCv: () => void;
  /** Resolve to whether the clipboard took the text. */
  onCopyEmail: () => Promise<boolean>;
  onCopyPhone: () => Promise<boolean>;
}

/** The whole typed command takes at most this long, whatever its length. */
const TYPE_TOTAL_MS = 300;
const TYPE_CHAR_MS = 26;
/** Between the last keystroke and Enter. */
const ENTER_MS = 120;
/** The answer stays readable this long before the action runs (navigation, download, tab). */
const ANSWER_MS = 380;
/** A move needs no gesture, so its answer can stay a little longer before the page travels. */
const NAV_ANSWER_MS = 600;
/** A progress bar fills in this many steps over this long. */
const PROGRESS_STEPS = 12;
const PROGRESS_MS = 620;
const BAR_WIDTH = 28;
/** After an action that leaves the page where it is, the console lingers this long. */
const LINGER_MS = 650;
const PROMPT = 'PS C:\\cv>';
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The chapter the depth gauge marks as current, or the cover when it marks none. */
function currentChapterId(): string {
  const href = document.querySelector('.depth-gauge a[aria-current]')?.getAttribute('href');
  return href?.startsWith('#') ? href.slice(1) : 'home';
}

const Prompt: React.FC = () => <span className="cmd-tok-prompt">{PROMPT}</span>;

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
  const [here, setHere] = useState('home');
  /** While a row plays itself: the text shown at the prompt in place of the query. */
  const [autoTyped, setAutoTyped] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const windowRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const promptRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const skipFocusReturnRef = useRef(false);
  /** The console has been open: only then is there focus to hand back when it closes. */
  const wasOpenRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => {
    const unsubscribe = onDecodeSoundChange(setSoundOn);
    const onVisibility = () => syncDecodeSoundVisibility(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      disposeDecodeSound();
      clearTimers();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const root = document.documentElement;
        if (root.hasAttribute('data-arrival') || root.hasAttribute('data-creation')) return;
        e.preventDefault();
        if (open) onClose();
        // One modal at a time: not over the CV preview or an open photograph
        else if (!document.querySelector('[aria-modal="true"]')) onOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpen, onClose]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery('');
      setCursor(0);
      setAutoTyped(null);
      setHistory([]);
      setHere(currentChapterId());
      // On touch the listing is used by tapping: focusing the field would raise Android's keyboard
      // over it (iOS refuses a focus outside the tap anyway), so the window takes focus there and
      // a tap on the screen still brings the keyboard up to type
      const touch = window.matchMedia('(pointer: coarse)').matches;
      requestAnimationFrame(() => (touch ? windowRef.current : inputRef.current)?.focus({ preventScroll: true }));
    } else {
      // On the first render (closed) there is nothing to give back: focusing the ⌘K trigger
      // then would take the page's focus at load (Space would open the console, not scroll)
      if (!wasOpenRef.current) return;
      wasOpenRef.current = false;
      clearTimers();
      const back = returnFocusRef.current;
      returnFocusRef.current = null;
      // A chapter move hands focus to its destination itself.
      if (skipFocusReturnRef.current) {
        skipFocusReturnRef.current = false;
        return;
      }
      // Focus landing inside a CV section makes the Magnetic CV follow it there (and cut short
      // any transition): give it back to the ⌘K trigger instead.
      const target = back?.isConnected && !back.closest('[data-editorial-section]')
        ? back
        : document.querySelector<HTMLElement>('.desktop-console-trigger');
      target?.focus({ preventScroll: true });
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const chapter = (id: string, label: string, i: number): CommandItem => {
      const name = `${String(i).padStart(2, '0')}-${slug(label)}`;
      return {
        id,
        group: 'Chapters',
        mode: 'd----',
        name,
        command: `cd ${name}`,
        label,
        response: `Navigating to C:\\cv\\${name} (${label})...`,
        timing: 'after',
        navigates: true,
        run: () => navigateToSection(id, { travel: true })
      };
    };
    const chapters = [chapter('home', 'Cover', 0), ...GAUGE_SECTIONS.map((s, i) => chapter(s.id, s.label, i + 1))];
    const action = (
      id: string,
      name: string,
      label: string,
      response: string,
      timing: CommandItem['timing'],
      run: CommandItem['run']
    ): CommandItem => ({ id, group: 'Actions', mode: 'Cmdlet', name, command: name, label, response, timing, run });
    const actions = [
      {
        ...action('cv-download', 'Get-CV', 'Download the CV (PDF)', 'Downloading Engl CV Xavier Hery.pdf', 'after', onDownloadCv),
        progress: true
      },
      {
        ...action('copy-email', 'Copy-Email', CV_DATA.email, `Copied ${CV_DATA.email} to the clipboard.`, 'click', onCopyEmail),
        failure: `Clipboard access was refused. The address is ${CV_DATA.email}`
      },
      {
        ...action('copy-phone', 'Copy-Phone', CV_DATA.phone, `Copied ${CV_DATA.phone} to the clipboard.`, 'click', onCopyPhone),
        failure: `Clipboard access was refused. The number is ${CV_DATA.phone}`
      },
      action('linkedin', 'Start-LinkedIn', CV_DATA.linkedinDisplay, `Opening ${CV_DATA.linkedinDisplay} in a new tab...`, 'after', () => {
        window.open(CV_DATA.linkedin, '_blank', 'noopener,noreferrer');
      }),
      action(
        'sound',
        soundOn ? 'Set-Sound -Off' : 'Set-Sound -On',
        `Decoding sound (now ${soundOn ? 'on' : 'off'})`,
        `Decoding sound is now ${soundOn ? 'off' : 'on'}.`,
        'click',
        () => {
          if (decodeSoundEnabled()) disableDecodeSound();
          else void enableDecodeSound();
        }
      )
    ];
    return [...chapters, ...actions];
  }, [soundOn, onDownloadCv, onCopyEmail, onCopyPhone]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^cd\s+(\.[\\/])?/, '');
    if (!q) return items;
    return items.filter((item) => [item.command, item.name, item.label].some((f) => f.toLowerCase().includes(q)));
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    if (open) itemRefs.current[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  // The answer and the fresh prompt are the newest lines: keep them in view.
  useEffect(() => {
    if (open && history.length) promptRef.current?.scrollIntoView({ block: 'nearest' });
  }, [history, open]);

  if (!open || typeof document === 'undefined') return null;

  const busy = autoTyped !== null;
  const execute = (item: CommandItem | undefined) => {
    if (!item || busy) return;
    const outcome = item.timing === 'click' ? item.run() : undefined;

    // Type the command, carrying on from what the reader already typed when it is a prefix.
    const command = item.command;
    const start = command.toLowerCase().startsWith(query.toLowerCase()) ? query.length : 0;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const step = reduce ? 0 : Math.min(TYPE_CHAR_MS, TYPE_TOTAL_MS / Math.max(1, command.length - start));
    setAutoTyped(command.slice(0, start));
    for (let k = start + 1; k <= command.length; k++) later(() => setAutoTyped(command.slice(0, k)), (k - start) * step);
    const typedAt = (command.length - start) * step;

    // Enter: the line is committed, the shell answers, a fresh prompt waits.
    const answeredAt = typedAt + (reduce ? 0 : ENTER_MS);
    later(() => {
      const answer = (response: string) =>
        setHistory((h) => [...h, { command, response, progress: item.progress ? 0 : undefined }]);
      if (outcome) void outcome.then((ok) => answer(ok ? item.response : item.failure ?? item.response));
      else answer(item.response);
      setAutoTyped('');
    }, answeredAt);

    // A download fills its bar before the file is asked for.
    let filledAt = answeredAt;
    if (item.progress) {
      const steps = reduce ? 1 : PROGRESS_STEPS;
      for (let k = 1; k <= steps; k++) {
        const pct = Math.round((k / steps) * 100);
        later(
          () => setHistory((h) => h.map((entry, i) => (i === h.length - 1 ? { ...entry, progress: pct } : entry))),
          answeredAt + (reduce ? 0 : (k / steps) * PROGRESS_MS)
        );
      }
      filledAt = answeredAt + (reduce ? 0 : PROGRESS_MS);
    }

    const actAt = filledAt + (item.navigates ? NAV_ANSWER_MS : ANSWER_MS);
    if (item.navigates) {
      later(() => {
        skipFocusReturnRef.current = true;
        onClose();
        item.run();
      }, actAt);
    } else {
      if (item.timing === 'after') later(() => item.run(), actAt);
      later(onClose, actAt + LINGER_MS);
    }
  };

  const selected = filtered[cursor];
  const typed = autoTyped ?? query;
  const ghost =
    selected && typed && !busy && selected.command.toLowerCase().startsWith(typed.toLowerCase())
      ? selected.command.slice(typed.length)
      : '';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const count = filtered.length;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (busy) {
      e.preventDefault();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (count) setCursor((c) => (c + (e.key === 'ArrowDown' ? 1 : -1) + count) % count);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (selected) setQuery(selected.command);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const word = query.trim().toLowerCase();
      if (word === 'exit' || word === 'quit') onClose();
      else if (word === 'cls' || word === 'clear') {
        setQuery('');
        setHistory([]);
      } else execute(selected);
    }
  };

  itemRefs.current.length = filtered.length;
  const optionId = (id: string) => `cmd-option-${id}`;

  const listing = (group: CommandItem['group']) => {
    const rows = filtered.map((item, idx) => ({ item, idx })).filter(({ item }) => item.group === group);
    if (!rows.length) return null;
    const chapters = group === 'Chapters';
    return (
      <div className="cmd-block" role="group" aria-label={group}>
        <p className="cmd-line" aria-hidden="true">
          <Prompt /> <span className="cmd-tok-cmd">{chapters ? 'Get-ChildItem' : 'Get-Command'}</span>
          {!chapters && <span className="cmd-tok-param"> -Module</span>}
          {!chapters && <span className="cmd-tok-str"> cv</span>}
        </p>
        {chapters && (
          <p className="cmd-line cmd-dirline" aria-hidden="true">
            {'    Directory: C:\\cv'}
          </p>
        )}
        <div className={`cmd-table cmd-table--${group.toLowerCase()}`}>
          <div className="cmd-row cmd-row--head" aria-hidden="true">
            <span className="cmd-col-mode">{chapters ? 'Mode' : 'CommandType'}</span>
            <span className="cmd-col-name">Name</span>
            <span className="cmd-col-label">{chapters ? 'Chapter' : 'Definition'}</span>
          </div>
          <div className="cmd-row cmd-row--rule" aria-hidden="true">
            <span className="cmd-col-mode">{chapters ? '----' : '-----------'}</span>
            <span className="cmd-col-name">----</span>
            <span className="cmd-col-label">{chapters ? '-------' : '----------'}</span>
          </div>
          {rows.map(({ item, idx }) => {
            const active = idx === cursor;
            const isHere = chapters && item.id === here;
            return (
              <button
                key={item.id}
                id={optionId(item.id)}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={active}
                aria-label={`${item.command}: ${item.label}`}
                tabIndex={-1}
                className={`cmd-row cmd-item${active ? ' is-active' : ''}`}
                onMouseMove={() => {
                  if (!active && !busy) setCursor(idx);
                }}
                onClick={() => execute(item)}
              >
                <span className="cmd-col-mode">{item.mode}</span>
                <span className="cmd-col-name">{item.name}</span>
                <span className="cmd-col-label">
                  {item.label}
                  {isHere && <span className="cmd-tok-comment">{'  # you are here'}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return createPortal(
    <div
      className="cmd-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div ref={windowRef} tabIndex={-1} className="cmd-window" role="dialog" aria-modal="true" aria-label="Command console">
        <div className="cmd-titlebar">
          <span className="cmd-title">
            <span className="cmd-title-icon" aria-hidden="true">&gt;_</span>
            PowerShell — C:\cv
          </span>
          <span className="cmd-winctl" aria-hidden="true">
            <span>─</span>
            <span>☐</span>
          </span>
          <button type="button" className="cmd-close hit-44" onClick={onClose} aria-label="Close the console">
            ✕
          </button>
        </div>

        <div
          className="cmd-screen"
          onClick={(e) => {
            // A tapped row runs and closes the console: raising the phone keyboard for it would
            // only flash it over the listing while the command types itself
            if ((e.target as Element).closest('.cmd-item')) return;
            inputRef.current?.focus({ preventScroll: true });
          }}
        >
          <p className="cmd-line cmd-banner" aria-hidden="true">
            Xavier Hery · CV shell
            <br />
            <span className="cmd-tok-dim">Type to filter · ↑↓ select · Tab complete · Enter run · Esc exit</span>
          </p>

          <div id="cmd-listbox" role="listbox" aria-label="Commands">
            {listing('Chapters')}
            {listing('Actions')}
          </div>

          {filtered.length === 0 && (
            <p className="cmd-line cmd-tok-error" role="status">
              {query.trim()}: The term '{query.trim()}' is not recognized as a name of a chapter or command.
            </p>
          )}

          {history.map((entry, i) => (
            <div key={i} className="cmd-entry">
              <p className="cmd-line">
                <Prompt /> <span className="cmd-typed">{entry.command}</span>
              </p>
              <p className="cmd-line cmd-output" role="status">
                {entry.response}
              </p>
              {entry.progress !== undefined && (
                <p className="cmd-line cmd-progress" aria-hidden="true">
                  [<span className="cmd-progress-fill">{'#'.repeat(Math.round((entry.progress / 100) * BAR_WIDTH))}</span>
                  {'.'.repeat(BAR_WIDTH - Math.round((entry.progress / 100) * BAR_WIDTH))}]{' '}
                  {String(entry.progress).padStart(3, ' ')}%
                  {entry.progress === 100 && <span className="cmd-tok-comment"> done.</span>}
                </p>
              )}
            </div>
          ))}

          <div ref={promptRef} className={`cmd-line cmd-promptline${history.length ? ' is-after-output' : ''}`}>
            <Prompt />{' '}
            <span className="cmd-typed">{typed}</span>
            <span className={`cmd-cursor${busy ? ' is-typing' : ''}`} aria-hidden="true" />
            <span className="cmd-ghost" aria-hidden="true">
              {ghost}
            </span>
            <input
              ref={inputRef}
              type="text"
              className="cmd-input"
              value={query}
              onChange={(e) => {
                if (!busy) setQuery(e.target.value);
              }}
              role="combobox"
              aria-expanded="true"
              aria-controls="cmd-listbox"
              aria-activedescendant={selected ? optionId(selected.id) : undefined}
              aria-label="Type a command or filter the chapters and actions"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
