import React, { useEffect, useState } from 'react';
import { AsciiText } from './TerminalEditorial';
import { momentScene, onMomentChange } from './momentHost';
import { moments, type Moment } from './moments';

/**
 * A moment's one control: a line of text in the page's own voice, for the keyboard, for a screen
 * reader and for anyone who would rather be asked than discover. The moment itself answers it
 * (momentHost.ts); `fallback` is what it does where the moment cannot run. Off with its switch.
 */
export const MomentControl: React.FC<{
  moment: Moment;
  text: string;
  className?: string;
  /** What it says to a screen reader, where its words alone do not. */
  description?: string;
  /** Only shown when it has the keyboard's focus (`text` is then its whole invitation). */
  hidden?: boolean;
  fallback?: () => void;
}> = ({ moment, text, className = '', description, hidden = false, fallback }) => {
  const [label, setLabel] = useState(text);
  useEffect(() => onMomentChange(() => setLabel(momentScene(moment)?.label?.() ?? text)), [moment, text]);
  if (!moments[moment]) return null;
  return (
    <button
      type="button"
      className={`text-control text-control--bare moment-control ${hidden ? 'moment-control--hidden' : ''} ${className}`}
      data-moment-keys={moment}
      aria-label={description}
      onClick={() => { const scene = momentScene(moment); if (scene?.press) scene.press(); else fallback?.(); }}
      onKeyDown={(e) => { if (momentScene(moment)?.key?.(e.nativeEvent)) { e.preventDefault(); e.stopPropagation(); } }}
    >
      <AsciiText text={label} />
    </button>
  );
};
