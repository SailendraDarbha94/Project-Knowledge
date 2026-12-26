'use client';

import { growthWords, hasGrown } from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Note, SignInForm, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { Dialog } from '@/components/trees/Dialog';
import { useFollows } from './FollowsProvider';

/**
 * "Follow" on a storyline: from then on the reader is told when it grows.
 * Pressed again, it stops. Asks them to sign in first when nobody is, and
 * follows once they have.
 *
 * Whoever opens a storyline that grew has seen what grew: the line under the
 * button says how much, and the card under the header need not say it again.
 */
export function FollowButton({ slug, title }: { slug: string; title: string }) {
  const { account } = useAccount();
  const { follows, failed, follow, unfollow, markSeen } = useFollows();
  const task = useTask();
  const [asking, setAsking] = useState(false);
  /** What had grown when the reader came. It stays on screen after it is remembered as seen. */
  const [news, setNews] = useState<string | null>(null);
  const [justFollowed, setJustFollowed] = useState(false);
  const signedIn = account.status === 'signedIn';
  const item = follows?.items.find((each) => each.slug === slug);
  const grown = item && hasGrown(item) ? growthWords(item) : null;

  useEffect(() => {
    if (!grown) return;
    setNews(grown);
    markSeen([slug]);
  }, [grown, slug, markSeen]);

  // Signing in from the dialog was for this: follow, and close it.
  useEffect(() => {
    if (!asking || !signedIn) return;
    setAsking(false);
    void task.run(async () => {
      await follow(slug);
      setJustFollowed(true);
    });
    // Only the moment of signing in matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking, signedIn]);

  // A copy of the site with no sign-in has nobody to tell.
  if (account.status === 'unconfigured') return null;

  const toggle = () => {
    if (!signedIn) {
      setAsking(true);
      return;
    }
    void task.run(async () => {
      if (item) await unfollow(slug);
      else await follow(slug);
      setJustFollowed(!item);
      setNews(null);
    });
  };

  return (
    <>
      <button
        type="button"
        className="pin-button"
        aria-pressed={Boolean(item)}
        aria-haspopup={signedIn ? undefined : 'dialog'}
        data-pinned={item ? true : undefined}
        title={item ? 'Stop following this storyline' : 'Be told when this storyline grows'}
        // Until the list has arrived, nobody knows which of the two this button is.
        disabled={task.busy || account.status === 'loading' || (signedIn && !follows && !failed)}
        onClick={toggle}
      >
        {item ? 'Following' : 'Follow'}
      </button>
      {news ? (
        <p className="follow-note" role="status">
          <strong>New since you last looked:</strong> {news}.
        </p>
      ) : (
        justFollowed &&
        item && (
          <p className="follow-note" role="status">
            You will be told here when it grows. For an email as well, see{' '}
            <Link href="/following">Following</Link>.
          </p>
        )
      )}
      {task.message && (
        <div className="follow-note">
          <Note message={task.message} />
        </div>
      )}
      {asking && (
        <Dialog label="Follow this storyline" onClose={() => setAsking(false)}>
          {() =>
            account.status === 'loading' ? (
              <p className="account__lead">Loading…</p>
            ) : (
              <>
                <p className="account__lead">
                  Sign in to follow <strong>{title}</strong> and be told when it grows.
                </p>
                <SignInForm />
              </>
            )
          }
        </Dialog>
      )}
    </>
  );
}
