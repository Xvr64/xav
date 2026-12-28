import { useEffect, useRef } from 'react';
import { CV_PDF_FILENAME, CV_PDF_URL } from './cvData';
import { holdRootScroll } from './rootScrollLock';

/**
 * The CV, read in place. A native modal dialog: the page behind it is inert, so Tab cannot leave
 * through the PDF's frame and Escape works from inside it. Focus returns to the control that
 * opened it, and the page holds still meanwhile.
 */
export function CvDialog({ onClose, onDownload }: { onClose: () => void; onDownload: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const hold = holdRootScroll(document.documentElement.style);
    dialog.showModal();
    return () => {
      dialog.close();
      hold.release();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    // aria-modal is implied by showModal; the scroll controllers look for the attribute
    <dialog
      ref={ref}
      className="cv-dialog"
      aria-modal="true"
      aria-labelledby="cv-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cv-dialog-panel">
        <div className="cv-dialog-bar">
          <h2 id="cv-dialog-title">{CV_PDF_FILENAME}</h2>
          <a href={CV_PDF_URL} target="_blank" rel="noopener noreferrer">
            Open tab <span aria-hidden="true">↗</span>
          </a>
          <button type="button" onClick={onDownload}>Download</button>
          <button type="button" onClick={onClose} aria-label="Close the CV preview" autoFocus>✕</button>
        </div>
        <iframe src={CV_PDF_URL} title={CV_PDF_FILENAME} />
      </div>
    </dialog>
  );
}
