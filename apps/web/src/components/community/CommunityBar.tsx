'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { Dialog } from '@/components/trees/Dialog';
import { usePersonalTree } from '@/components/trees/PersonalTreeScope';
import { ReportForm } from '@/components/trees/ReportForm';
import { BlockPerson } from '@/components/trees/SharedTrees';
import { fetchLike, reportToModerators, setLike } from '@/lib/community/api';
import { formatCount, formatDay } from '@/lib/format';
import { communityHref, storylineHref } from '@/lib/links';
import { Confirmed, useSigned } from './account';
import { CommentsDialog } from './Comments';
import { useCommunityTree } from './CommunityTreeScope';

const dayOf = (time: string) => formatDay(time.slice(0, 10));

/** Likes the tree as soon as it is on screen: the reader asked for that before signing in. */
function LikeOnceReady({ like, close }: { like: () => void; close: () => void }) {
  useEffect(() => {
    like();
    close();
    // Only once, when the last thing that was missing is there.
  }, []);
  return null;
}

/**
 * Along the foot of a published tree: what it is, who made it, and what a
 * reader may do with it.
 */
export function CommunityBar() {
  const { at, scene } = usePersonalTree();
  const { card, count } = useCommunityTree();
  const { account } = useAccount();
  const signed = useSigned();
  const router = useRouter();
  const task = useTask();
  const [liked, setLiked] = useState(false);
  const [open, setOpen] = useState<'like' | 'comments' | 'report' | 'block' | null>(null);
  const close = () => setOpen(null);

  // Next keeps recently visited routes mounted but hidden, state included.
  useLayoutEffect(() => () => setOpen(null), []);

  const who = account.status === 'signedIn' ? account.email : null;
  useEffect(() => {
    setLiked(false);
    if (who === null) return;
    let cancelled = false;
    signed((token) => fetchLike(token, at.id)).then(
      (like) => {
        if (!cancelled) setLiked(like.liked);
      },
      // The button then offers to like it, and liking twice counts once.
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [who, at.id, signed]);

  const like = (wanted: boolean) =>
    void task.run(async () => {
      const now = await signed((token) => setLike(token, at.id, wanted));
      setLiked(now.liked);
      count(() => ({ likeCount: now.likeCount }));
    });
  const confirmed = account.status === 'signedIn' && account.emailVerified;
  // On a copy of the site that has no sign-in, a tree can only be read.
  const canTakePart = account.status !== 'unconfigured';
  const own = account.status === 'signedIn' && account.me?.handle === card.authorHandle;

  return (
    <>
      <div className="tree-bar tree-bar--published">
        <span>
          <strong>{card.title}</strong> · {own ? 'published by you' : `by @${card.authorHandle}`},
          not reviewed · {dayOf(card.publishedAt)}
          {dayOf(card.updatedAt) !== dayOf(card.publishedAt)
            ? `, changed ${dayOf(card.updatedAt)}`
            : ''}
        </span>
        {card.about && <p className="tree-bar__about">{card.about}</p>}
        <span className="tree-bar__actions">
          {canTakePart ? (
            <button
              type="button"
              aria-pressed={liked}
              disabled={task.busy}
              onClick={() => (confirmed ? like(!liked) : setOpen('like'))}
            >
              <span aria-hidden>{liked ? '♥' : '♡'} </span>
              {liked ? 'Liked' : 'Like'} · {formatCount(card.likeCount)}
            </button>
          ) : (
            <span>
              {formatCount(card.likeCount)} {card.likeCount === 1 ? 'like' : 'likes'}
            </span>
          )}
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen('comments')}>
            Comments · {formatCount(card.commentCount)}
          </button>
          {canTakePart && !own && (
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen('report')}>
              Report
            </button>
          )}
          {account.status === 'signedIn' && !own && (
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen('block')}>
              Block @{card.authorHandle}
            </button>
          )}
        </span>
        <Note message={task.message} />
      </div>
      <nav className="sr-only" aria-label="Storylines on this tree">
        <h1>{card.title}</h1>
        <ul>
          {scene.branches
            .filter((branch) => branch.attachToNodeId === null)
            .map((branch) => (
              <li key={branch.id}>
                <Link href={storylineHref(branch, at)}>{branch.title}</Link>
              </li>
            ))}
        </ul>
      </nav>

      {open === 'like' && (
        <Dialog label="Like this tree" onClose={close}>
          {(done) => (
            <Confirmed
              lead={
                <>
                  Sign in to like <strong>{card.title}</strong>.
                </>
              }
            >
              <LikeOnceReady like={() => like(true)} close={done} />
            </Confirmed>
          )}
        </Dialog>
      )}
      {open === 'comments' && <CommentsDialog onClose={close} />}
      {open === 'report' && (
        <Dialog label="Report this tree" onClose={close}>
          {(done) => (
            <Confirmed lead="Sign in to report this tree.">
              <ReportForm
                title="Report this tree"
                lead={
                  <>
                    For something that should not be public: abuse, private information about
                    somebody, or anything unlawful. @{card.authorHandle} is not told.
                  </>
                }
                sent="Thank you. The people who run this site will read it and decide."
                send={(reason) =>
                  signed((token) => reportToModerators(token, at.id, null, reason))
                }
                close={done}
              />
            </Confirmed>
          )}
        </Dialog>
      )}
      {open === 'block' && (
        <Dialog label={`Block @${card.authorHandle}`} onClose={close}>
          {(done) => (
            <BlockPerson
              handle={card.authorHandle}
              onBlocked={() => {
                done();
                router.push(communityHref());
              }}
              close={done}
            />
          )}
        </Dialog>
      )}
    </>
  );
}
