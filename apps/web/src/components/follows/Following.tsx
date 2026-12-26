'use client';

import {
  DIGEST_FREQUENCIES,
  DIGEST_HOUR,
  FOLLOW_LIMITS,
  hasGrown,
  type DigestFrequency,
  type FollowedStoryline,
  type FollowList,
  type Growth,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AccountDialog, Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { formatDay, formatMoment } from '@/lib/format';
import { entryHref, storylineHref } from '@/lib/links';
import { grownAmong, useFollows } from './FollowsProvider';

const FREQUENCY_WORDS: Record<DigestFrequency, string> = {
  off: 'Off',
  daily: 'Daily',
  weekly: 'Weekly',
};

// By the reader's own clock, unlike the dates of entries: this is about their morning.
const dueFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

const pointsWord = (count: number) => `${count} new ${count === 1 ? 'point' : 'points'}`;

/** One followed storyline, with what was added to it since the reader last looked. */
function Followed({
  item,
  growth,
  busy,
  onUnfollow,
}: {
  item: FollowedStoryline;
  growth: Growth | null;
  busy: boolean;
  onUnfollow: () => void;
}) {
  return (
    <li style={{ '--branch': item.color } as CSSProperties}>
      <div className="follow-list__head">
        <Link href={storylineHref(item)}>
          <strong>
            {item.title}
            {growth && <em>New</em>}
          </strong>
        </Link>
        <button type="button" disabled={busy} onClick={onUnfollow}>
          Unfollow<span className="sr-only"> {item.title}</span>
        </button>
      </div>
      {growth ? (
        <ul className="follow-list__grew">
          {growth.newEntries.map((node) => (
            <li key={node.id}>
              <Link href={entryHref(node.id, item)}>{node.headline}</Link>
              <small>New entry · {formatDay(node.occurredOn)}</small>
            </li>
          ))}
          {growth.grownEntries.map(({ node, newPoints }) => (
            <li key={node.id}>
              <Link href={entryHref(node.id, item)}>{node.headline}</Link>
              <small>
                {pointsWord(newPoints)} · {formatDay(node.occurredOn)}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <small>
          Latest: {item.headNode.headline} · {formatDay(item.headNode.occurredOn)}
        </small>
      )}
      <small>
        {item.nodeCount} {item.nodeCount === 1 ? 'entry' : 'entries'} · followed since{' '}
        {formatMoment(item.followedAt)}
      </small>
    </li>
  );
}

/** How often what grew is emailed, and what stands in the way of it arriving. */
function Digest({ follows }: { follows: FollowList }) {
  const { account } = useAccount();
  const { chooseDigest } = useFollows();
  const task = useTask();
  const { frequency, timeZone, nextAt } = follows.digest;
  const confirmed = account.status === 'signedIn' && account.emailVerified;
  const due = nextAt ? new Date(nextAt) : null;
  // Chosen on a device that keeps another clock: its morning is not this one's. Told by
  // the hour and not by the zone's name, of which one place can have two.
  const elsewhere = due !== null && (due.getHours() !== DIGEST_HOUR || due.getMinutes() !== 0);

  return (
    <>
      <h2 id="digest-title">Email digest</h2>
      <p className="desk__lead">
        What grew on these storylines, in one email at {DIGEST_HOUR}:00 in the morning by this
        device’s clock: every day, or on Mondays for the week before. Nothing is sent when nothing
        grew.
      </p>
      <div className="desk__tabs" role="group" aria-labelledby="digest-title">
        {DIGEST_FREQUENCIES.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={frequency === each}
            disabled={task.busy}
            onClick={() => {
              if (each !== frequency) void task.run(() => chooseDigest(each));
            }}
          >
            {FREQUENCY_WORDS[each]}
          </button>
        ))}
      </div>
      <Note message={task.message} />
      {frequency !== 'off' && !follows.mail && (
        <p className="account__note" role="status">
          This copy of Yggdrasil has no mail server set up yet, so nothing is sent. Your choice is
          kept for when it has one.
        </p>
      )}
      {frequency !== 'off' && follows.mail && !confirmed && (
        <p className="account__note" role="status">
          Digests go only to a confirmed address. Open your account, at the top right, to have the
          confirmation email sent again.
        </p>
      )}
      {frequency !== 'off' && follows.mail && confirmed && due && (
        <p className="desk__lead" role="status">
          The next one is due on {dueFormat.format(due)}, if something has grown by then.
        </p>
      )}
      {elsewhere && (
        <p className="account__note" role="status">
          It was chosen on a device that keeps another clock, so it goes by the morning in{' '}
          {timeZone}.{' '}
          <button
            type="button"
            disabled={task.busy}
            onClick={() => void task.run(() => chooseDigest(frequency))}
          >
            Go by this device’s clock
          </button>
        </p>
      )}
    </>
  );
}

function List({ follows }: { follows: FollowList }) {
  const { unfollow, markSeen } = useFollows();
  const task = useTask();
  /**
   * What had grown when the reader came. Looking at this page is being told,
   * so it is remembered as seen at once, and stays marked here for the visit.
   */
  const [grew, setGrew] = useState<Record<string, Growth>>({});
  useEffect(() => {
    const grown = grownAmong(follows);
    if (grown.length === 0) return;
    setGrew((shown) => ({
      ...shown,
      ...Object.fromEntries(
        grown.map(({ slug, newEntries, grownEntries }) => [slug, { newEntries, grownEntries }]),
      ),
    }));
    markSeen(grown.map((item) => item.slug));
  }, [follows, markSeen]);
  const growthOf = (item: FollowedStoryline) => (hasGrown(item) ? item : (grew[item.slug] ?? null));

  if (follows.items.length === 0) {
    return (
      <p className="desk__lead">
        You follow no storyline yet. Open one on the tree and press <strong>Follow</strong>: it is
        listed here, and you are told when it grows.
      </p>
    );
  }
  return (
    <>
      <p className="desk__lead">
        {follows.items.length} of the {FOLLOW_LIMITS.storylines} storylines an account can follow.
        The ones that grew since you last looked come first.
      </p>
      <Note message={task.message} />
      <ul className="desk__list follow-list">
        {follows.items.map((item) => (
          <Followed
            key={item.slug}
            item={item}
            growth={growthOf(item)}
            busy={task.busy}
            onUnfollow={() => void task.run(() => unfollow(item.slug))}
          />
        ))}
      </ul>
      <Digest follows={follows} />
    </>
  );
}

/**
 * The storylines the signed-in reader follows, what grew on each, and the
 * choice of an email about it. The page is the same HTML for everybody: the
 * list is fetched in the browser.
 */
export function Following() {
  const { account } = useAccount();
  const { follows, failed, reload, setListing } = useFollows();
  const [signingIn, setSigningIn] = useState(false);
  useEffect(() => {
    setListing(true);
    return () => setListing(false);
  }, [setListing]);

  return (
    <section className="desk" aria-labelledby="following-title">
      <h1 id="following-title">Following</h1>
      {account.status === 'unconfigured' ? (
        <p className="desk__lead">This copy of Yggdrasil has no sign-in, so nothing can be followed here.</p>
      ) : account.status === 'signedOut' ? (
        <>
          <p className="desk__lead">
            Follow a storyline and you are told when it grows: here, and by email if you like. Sign
            in to see the ones you follow.
          </p>
          <button type="button" className="desk__more" aria-haspopup="dialog" onClick={() => setSigningIn(true)}>
            Sign in
          </button>
        </>
      ) : follows ? (
        <List follows={follows} />
      ) : failed ? (
        <p className="account__note" data-kind="error" role="alert">
          What you follow could not be fetched.{' '}
          <button type="button" onClick={reload}>
            Try again
          </button>
        </p>
      ) : (
        <p className="desk__lead">Loading…</p>
      )}
      <Link href="/" className="desk__back">
        Back to the world tree
      </Link>
      {/* Out of the panel, whose styles would reach into the dialog. */}
      {signingIn &&
        account.status === 'signedOut' &&
        createPortal(<AccountDialog onClose={() => setSigningIn(false)} />, document.body)}
    </section>
  );
}
