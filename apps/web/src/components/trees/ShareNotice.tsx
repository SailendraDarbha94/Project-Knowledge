'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { personalTreeHref } from '@/lib/links';
import { acceptingShows, AnswerInvitation } from './Invitation';
import { SharedTreesDialog } from './SharedTrees';
import { useTrees } from './TreesProvider';

/**
 * Tells the reader, once, that somebody shared a tree with them or invited
 * them to one. It goes when they open the tree, look at the list of shared
 * trees, answer, or close it.
 */
export function ShareNotice() {
  const { shared, invitations, markSeen } = useTrees();
  const router = useRouter();
  const path = usePathname();
  const [listing, setListing] = useState(false);

  // The page of the tree itself has the invitation on it.
  const isNews = (tree: { id: string; isNew: boolean }) =>
    tree.isNew && !path.startsWith(personalTreeHref(tree.id));
  const trees = (shared ?? []).filter(isNews);
  const invited = invitations.filter(isNews);
  const news = [...invited, ...trees];
  const [invitation] = invited;
  const [tree] = trees;

  return (
    <>
      {news.length > 0 && !listing && (
        <aside className="share-notice" aria-label="Shared with you">
          {/* The words alone, so that a screen reader reads out the news and not the buttons. */}
          <div role="status">
            {news.length > 1 ? (
              <p>
                <strong>{news.length} trees</strong> were shared with you.
              </p>
            ) : invitation ? (
              <>
                <p>
                  <strong>@{invitation.ownerHandle}</strong> invites you to read{' '}
                  <strong>{invitation.title}</strong>.
                </p>
                <p>{acceptingShows(invitation)}</p>
              </>
            ) : (
              <p>
                <strong>@{tree.ownerHandle}</strong> shared <strong>{tree.title}</strong> with you.
              </p>
            )}
          </div>
          <div className="share-notice__actions">
            {news.length > 1 ? (
              <button type="button" aria-haspopup="dialog" onClick={() => setListing(true)}>
                See them
              </button>
            ) : invitation ? (
              <AnswerInvitation
                invitation={invitation}
                onAccepted={() => router.push(personalTreeHref(invitation.id))}
              />
            ) : (
              <Link href={personalTreeHref(tree.id)}>Open it</Link>
            )}
          </div>
          <button
            type="button"
            className="share-notice__close"
            aria-label="Close"
            onClick={() => markSeen(news.map((each) => each.id))}
          >
            ×
          </button>
        </aside>
      )}
      {listing && <SharedTreesDialog onClose={() => setListing(false)} />}
    </>
  );
}
