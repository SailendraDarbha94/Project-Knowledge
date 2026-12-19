'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A modal for the things a reader does with their own trees. A modal
 * `<dialog>` traps focus, closes on Escape and makes the page behind inert.
 * `children` is handed the way to close it.
 */
export function Dialog({
  label,
  wide,
  onClose,
  children,
}: {
  label: string;
  wide?: boolean;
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
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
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
