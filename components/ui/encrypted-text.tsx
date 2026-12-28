import React, { useEffect } from 'react';

/** The shared editorial controller animates the visual duplicate; source text reserves layout. */
export function EncryptedText({ text }: { text: string }) {
  useEffect(() => {
    window.dispatchEvent(new Event('terminal-content-change'));
  }, [text]);
  if (!text) return null;
  return (
    <span className="ascii-text" data-ascii-text>
      {text.split(/(\s+)/).map((word, index) =>
        /^\s+$/.test(word) ? (
          <React.Fragment key={index}>{word}</React.Fragment>
        ) : (
          <span className="ascii-word" key={index}>
            <span className="ascii-source">{word}</span>
            <span className="ascii-visual" aria-hidden="true" data-word={word}>{word}</span>
          </span>
        )
      )}
    </span>
  );
}
