'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AccountDialog } from './AccountDialog';
import { useAccount } from './AccountProvider';

/** Opens the account dialog at its last question, by way of signing in when nobody is. */
export function DeleteAccountButton() {
  const { account } = useAccount();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={account.status === 'loading'}
        onClick={() => setOpen(true)}
      >
        {account.status === 'signedIn' ? 'Delete my account' : 'Sign in to delete your account'}
      </button>
      {/* Out of the notice this button sits in, whose styles would reach into the dialog. */}
      {open &&
        createPortal(
          <AccountDialog startDeleting onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
