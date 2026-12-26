'use client';

import Link from 'next/link';
import { useAccount } from '@/components/account/AccountProvider';
import { grownAmong, useFollows } from './FollowsProvider';

/** "Following" in the header, once the reader follows a storyline, with how many of them grew. */
export function FollowingLink() {
  const { account } = useAccount();
  const { follows, listing } = useFollows();
  if (account.status !== 'signedIn') return null;
  if (!listing && !follows?.items.length) return null;
  const grown = grownAmong(follows).length;

  return (
    <Link href="/following" aria-current={listing ? 'true' : undefined}>
      Following
      {grown > 0 && (
        <span className="realm-nav__count">
          {grown}
          <span className="sr-only"> grew</span>
        </span>
      )}
    </Link>
  );
}
