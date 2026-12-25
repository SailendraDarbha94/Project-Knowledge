'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A modal for the things a reader does with their own trees. A modal
 * `<dialog>` traps focus, closes on Escape and makes the page behind inert.
 * `children` is handed the way to close it.
 *
 * `held` is for a form with something typed into it: a stray click beside it
 * or a press of Escape then does nothing, and only the × gives it up.
 */
export function Dialog({
  label,
  wide,
  held,
  onClose,
  children,
}: {
  label: string;
  wide?: boolean;
  held?: boolean;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={wide ? 'account account--wide' : 'account'}
      aria-label={label}
      onClose={onClose}
      onCancel={(event) => {
        // A date field or a list inside closes its own pop-up with the same event.
        if (held && event.target === event.currentTarget) event.preventDefault();
      }}
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget && !held) event.currentTarget.close();
      }}
      // The node overlay listens for Escape and the arrow keys on the window.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="account__panel">{children(close)}</div>
      <button type="button" className="overlay__close" aria-label="Close" onClick={close}>
        ×
      </button>
    </dialog>
  );
}
