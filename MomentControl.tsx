import React, { useEffect, useState } from 'react';
import { AsciiText } from './TerminalEditorial';
import { momentPlays, momentScene, onMomentChange } from './momentHost';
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
  const [plays, setPlays] = useState(() => momentPlays(moment));
  useEffect(() => onMomentChange(() => {
    setLabel(momentScene(moment)?.label?.() ?? text);
    setPlays(momentPlays(moment));
  }), [moment, text]);
  // Never a control that does nothing
  if (!moments[moment] || !(plays || fallback)) return null;
  return (
    <button
      type="button"
      className={`text-control text-control--bare moment-control ${hidden ? 'moment-control--hidden' : ''} ${className}`}
      data-moment-keys={moment}
      aria-label={description}
      onClick={() => { const scene = momentScene(moment); if (scene?.press) scene.press(); else fallback?.(); }}
    >
      <AsciiText text={label} />
    </button>
  );
};
