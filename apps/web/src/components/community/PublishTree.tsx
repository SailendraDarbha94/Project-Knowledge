'use client';

import {
  COMMUNITY_LIMITS,
  REALMS,
  realmSlugSchema,
  storylineCount,
  type PersonalTreeSummary,
  type Publication,
  type RealmSlug,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { ObjectTo } from '@/components/account/ObjectTo';
import { fetchPublication, publishTree, withdrawTree } from '@/lib/community/api';
import { formatDay } from '@/lib/format';
import { personalTreeHref } from '@/lib/links';
import { Confirmed, useSigned } from './account';

const dayOf = (time: string) => formatDay(time.slice(0, 10));

/** What the owner says about the tree, and the button that makes it public. */
function PublishForm({
  tree,
  publication,
  onPublished,
}: {
  tree: PersonalTreeSummary;
  publication: Publication;
  onPublished: (publication: Publication) => void;
}) {
  const signed = useSigned();
  const { card } = publication;
  const [about, setAbout] = useState(card?.about ?? '');
  const [realm, setRealm] = useState<RealmSlug | null>(card?.realm ?? null);
  const task = useTask();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(
      async () =>
        onPublished(
          await signed(
            (token) => publishTree(token, tree.id, { about, realm }),
            `What you say about it can be up to ${COMMUNITY_LIMITS.aboutChars} characters long.`,
          ),
        ),
      card ? 'The public copy is now the same as your tree.' : undefined,
    );
  };

  return (
    <form className="account__form" onSubmit={submit} noValidate>
      <label>
        What it is about, if you like
        <textarea
          rows={3}
          maxLength={COMMUNITY_LIMITS.aboutChars}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
        />
        <small>
          {about.length} / {COMMUNITY_LIMITS.aboutChars}
        </small>
      </label>
      <label>
        Listed under
        <select
          value={realm ?? ''}
          onChange={(event) => setRealm(realmSlugSchema.safeParse(event.target.value).data ?? null)}
        >
          <option value="">No realm in particular</option>
          {realmSlugSchema.options.map((slug) => (
            <option key={slug} value={slug}>
              {REALMS[slug].name}
            </option>
          ))}
        </select>
      </label>
      <Note message={task.message} />
      <button type="submit" className="account__primary" disabled={task.busy}>
        {card ? 'Publish it again as it is now' : 'Publish'}
      </button>
    </form>
  );
}

/** The public copy that is there now: where it is, and the way to take it back. */
function Published({
  tree,
  card,
  onWithdrawn,
  close,
}: {
  tree: PersonalTreeSummary;
  card: NonNullable<Publication['card']>;
  onWithdrawn: () => void;
  close: () => void;
}) {
  const signed = useSigned();
  const [confirming, setConfirming] = useState(false);
  const task = useTask();

  return (
    <>
      <p className="account__lead">
        A copy of <strong>{tree.title}</strong> has been public since {dayOf(card.publishedAt)}
        {card.updatedAt < tree.updatedAt
          ? '. You have changed the tree since you last published it, and nobody else sees that until you publish it again.'
          : ', and it is up to date.'}
      </p>
      <div className="account__links">
        <Link href={personalTreeHref({ id: card.id, published: true })} onClick={close}>
          See the public copy
        </Link>
        {confirming ? (
          <>
            <span className="tree-edit__ask">
              Take it back? Its likes and comments are deleted for good. Your own tree stays.
            </span>
            <button
              type="button"
              disabled={task.busy}
              onClick={() =>
                void task.run(async () => {
                  await signed((token) => withdrawTree(token, tree.id));
                  onWithdrawn();
                })
              }
            >
              Take it back
            </button>
            <button type="button" disabled={task.busy} onClick={() => setConfirming(false)}>
              Leave it public
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)}>
            Take it back
          </button>
        )}
      </div>
      <Note message={task.message} />
    </>
  );
}

function Publishing({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
  const { account } = useAccount();
  const signed = useSigned();
  const [publication, setPublication] = useState<Publication | null>(null);
  const [failed, setFailed] = useState(false);
  const me = account.status === 'signedIn' ? account.me?.handle : undefined;

  useEffect(() => {
    let cancelled = false;
    signed((token) => fetchPublication(token, tree.id)).then(
      (found) => {
        if (!cancelled) setPublication(found);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [signed, tree.id]);

  if (!publication) {
    return (
      <p className="account__lead" role={failed ? 'alert' : undefined}>
        {failed ? 'This could not be loaded. Close it and try again.' : 'Loading…'}
      </p>
    );
  }
  const takenDown = publication.takenDown ?? tree.takenDown;
  if (takenDown) {
    return (
      <p className="account__lead">
        A moderator took this tree down on {dayOf(takenDown.since)}. The reason given: “
        {takenDown.reason}” You can still see it, and it cannot be published.
        <ObjectTo />
      </p>
    );
  }
  const { card } = publication;

  return (
    <>
      {card ? (
        <Published
          tree={tree}
          card={card}
          onWithdrawn={() => setPublication({ card: null, takenDown: null })}
          close={close}
        />
      ) : (
        <p className="account__lead">
          Anybody can then read a copy of <strong>{tree.title}</strong> in the community tab,
          like it and comment on it. It shows everything you wrote on the tree, and that it is by
          {me ? ` @${me}` : ' you'}. What you change later stays with you until you publish again.
          Leave out private information about other people.
        </p>
      )}
      {storylineCount(tree) === 0 ? (
        <p className="account__lead">
          There is nothing on this tree yet. Put a storyline on it before you publish it.
        </p>
      ) : (
        <Confirmed lead="Sign in to publish this tree.">
          <PublishForm
            // Starts afresh once there is a public copy, or none any more.
            key={card?.id ?? 'none'}
            tree={tree}
            publication={publication}
            onPublished={setPublication}
          />
        </Confirmed>
      )}
    </>
  );
}

/** Makes a copy of one's own tree public, replaces it, or takes it back. */
export function PublishTree(props: { tree: PersonalTreeSummary; close: () => void }) {
  return (
    <>
      <h2>Publish this tree</h2>
      <Publishing {...props} />
    </>
  );
}
