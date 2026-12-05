'use client';

import { NODE_LIMITS, type NewInfoPoint } from '@yggdrasil/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { ConfirmEmail, SignInForm } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { ProposalApiError } from '@/lib/proposals/api';

/*
 * What the proposal forms ("Add new info", "Suggest edit") share: the dialog
 * that signs a person in first, the fields of one sourced point, and the
 * thank-you once it is sent.
 */

/** Today in the reader's own time zone, as `YYYY-MM-DD`. */
export const today = () => new Date().toLocaleDateString('en-CA');

export const emptyPoint = (): NewInfoPoint => ({ date: today(), text: '', sourceUrl: '' });

/** Turns a refusal from the server into a sentence a person can act on. */
export function explain(error: unknown): Error {
  if (error instanceof ProposalApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) {
      return new Error('Something in the form was not accepted. Check each date, text and source.');
    }
    if (error.status >= 500) return new Error('The server could not take it just now. Try again in a moment.');
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}

export function PointFields({
  legend,
  point,
  onChange,
  onRemove,
  removeLabel = 'Remove this point',
}: {
  legend: string;
  removeLabel?: string;
  point: NewInfoPoint;
  onChange: (point: NewInfoPoint) => void;
  onRemove: (() => void) | null;
}) {
  return (
    <fieldset className="new-info__point">
      <legend>{legend}</legend>
      <label className="new-info__date">
        Date
        <input
          type="date"
          required
          max={today()}
          value={point.date}
          onChange={(event) => onChange({ ...point, date: event.target.value })}
        />
      </label>
      <label>
        What happened
        <textarea
          required
          rows={3}
          maxLength={NODE_LIMITS.pointChars}
          value={point.text}
          onChange={(event) => onChange({ ...point, text: event.target.value })}
        />
        <small>
          {point.text.length} / {NODE_LIMITS.pointChars}
        </small>
      </label>
      <label>
        Source
        <input
          type="url"
          required
          inputMode="url"
          placeholder="https://"
          value={point.sourceUrl}
          onChange={(event) => onChange({ ...point, sourceUrl: event.target.value })}
        />
        <small>A page that says this. A news report or an official statement is best.</small>
      </label>
      {onRemove && (
        <div className="account__links">
          <button type="button" onClick={onRemove}>
            {removeLabel}
          </button>
        </div>
      )}
    </fieldset>
  );
}

export function SentForReview({ onDone }: { onDone: () => void }) {
  return (
    <>
      <h2>Sent for review</h2>
      <p className="account__lead">
        Thank you. Your proposal is waiting for review and will appear on the storyline once
        it is accepted. Nothing on the page changes until then.
      </p>
      <button type="button" className="account__primary" onClick={onDone}>
        Done
      </button>
    </>
  );
}

/**
 * A modal for one proposal form. Asks the person to sign in, or to confirm
 * their email address, before the form itself is shown.
 */
export function ProposalDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const { account } = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  let body: ReactNode;
  if (account.status === 'signedIn') {
    body = account.emailVerified ? (
      children(close)
    ) : (
      <>
        <h2>{title}</h2>
        <p className="account__lead">
          Confirm your email address first. Then you can propose changes.
        </p>
        <ConfirmEmail email={account.email} />
      </>
    );
  } else if (account.status === 'loading') {
    body = <p className="account__lead">Loading…</p>;
  } else {
    body = (
      <>
        <p className="account__lead">Sign in to propose changes.</p>
        <SignInForm />
      </>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="account account--wide"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      // Keeps Escape and the arrow keys from reaching the overlay underneath.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="account__panel">{body}</div>
      <button type="button" className="overlay__close" aria-label="Close" onClick={close}>
        ×
      </button>
    </dialog>
  );
}
