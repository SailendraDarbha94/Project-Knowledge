'use client';

import { growthWords } from '@yggdrasil/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTrees } from '@/components/trees/TreesProvider';
import { storylineHref } from '@/lib/links';
import { grownAmong, useFollows } from './FollowsProvider';

/**
 * Tells the reader, once, that storylines they follow have grown. It goes
 * when they open the storyline, look at the list of what they follow, or
 * close it.
 */
export function GrowthNotice() {
  const { follows, markSeen, listing } = useFollows();
  const { shared, invitations } = useTrees();
  const path = usePathname();

  // The page of the storyline itself says what grew on it.
  const grown = grownAmong(follows).filter((item) => path !== storylineHref(item));
  // One card at a time, in the same corner: a tree somebody shared comes first.
  const sharing = [...invitations, ...(shared ?? [])].some((tree) => tree.isNew);
  if (grown.length === 0 || listing || sharing) return null;
  const [first] = grown;

  return (
    <aside className="share-notice" aria-label="Storylines you follow">
      {/* The words alone, so that a screen reader reads out the news and not the buttons. */}
      <div role="status">
        {grown.length > 1 ? (
          <p>
            <strong>{grown.length} storylines</strong> you follow have grown.
          </p>
        ) : (
          <p>
            <strong>{first.title}</strong> has grown: {growthWords(first)}.
          </p>
        )}
      </div>
      <div className="share-notice__actions">
        {grown.length > 1 ? (
          <Link href="/following">See what grew</Link>
        ) : (
          <Link href={storylineHref(first)}>Open it</Link>
        )}
      </div>
      <button
        type="button"
        className="share-notice__close"
        aria-label="Close"
        onClick={() => markSeen(grown.map((item) => item.slug))}
      >
        ×
      </button>
    </aside>
  );
}
