'use client';

import { useAccount } from './AccountProvider';

/**
 * Where to write to object to a moderator's decision: the sentence that ends
 * whatever tells somebody that their account is suspended or that something
 * of theirs was taken down. Nothing when the server names no address.
 */
export function ObjectTo() {
  const { account } = useAccount();
  const address = account.status === 'signedIn' ? account.me?.moderationEmail : null;
  if (!address) return null;
  return (
    <>
      {' '}
      If you think this is wrong, write to <a href={`mailto:${address}`}>{address}</a>.
    </>
  );
}
