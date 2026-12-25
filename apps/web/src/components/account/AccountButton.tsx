'use client';

import { useState } from 'react';
import { AccountDialog } from './AccountDialog';
import { useAccount } from './AccountProvider';

/** The sign-in entry in the header: "Sign in", or the person's handle once they have. */
export function AccountButton() {
  const { account } = useAccount();
  const [open, setOpen] = useState(false);

  // Until the browser knows whether someone is signed in, hold the space
  // without claiming either answer.
  if (account.status === 'loading') {
    return (
      <span className="account-button" data-pending aria-hidden>
        Sign in
      </span>
    );
  }

  const signedIn = account.status === 'signedIn';
  const attention = !signedIn
    ? null
    : account.me?.suspension
      ? 'account suspended'
      : account.emailVerified
        ? null
        : 'email not confirmed';

  return (
    <>
      <button
        type="button"
        className="account-button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {signedIn ? (
          <>
            {attention && <i aria-hidden />}
            {account.me ? `@${account.me.handle}` : 'Account'}
            {attention && <span className="sr-only"> ({attention})</span>}
          </>
        ) : (
          'Sign in'
        )}
      </button>
      {open && <AccountDialog onClose={() => setOpen(false)} />}
    </>
  );
}
