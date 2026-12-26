import {
  COMMUNITY_LIMITS,
  REALMS,
  realmSlugSchema,
  storylineCount,
  type PersonalTreeSummary,
  type Publication,
  type RealmSlug,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { ObjectTo } from '../account/ObjectTo';
import {
  Actions,
  Field,
  GroupLabel,
  Lead,
  Note,
  Pills,
  PlainButton,
  PrimaryButton,
  useTask,
} from '../forms';
import { formatDay } from '../format';
import { colors } from '../theme';
import { Confirmed, useSigned } from './account';
import { fetchPublication, publishTree, withdrawTree } from './api';

const REALM_OPTIONS: { value: RealmSlug | null; label: string }[] = [
  { value: null, label: 'No realm in particular' },
  ...realmSlugSchema.options.map((value) => ({ value, label: REALMS[value].name })),
];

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

  const submit = () =>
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

  return (
    <>
      <Field
        label="What it is about, if you like"
        value={about}
        onChangeText={setAbout}
        multiline
        maxLength={COMMUNITY_LIMITS.aboutChars}
        hint={`${about.length} / ${COMMUNITY_LIMITS.aboutChars}`}
      />
      <GroupLabel>Listed under</GroupLabel>
      <Pills options={REALM_OPTIONS} value={realm} onChange={setRealm} />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : card ? 'Publish it again as it is now' : 'Publish'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
  );
}

/** The public copy that is there now: where it is, and the way to take it back. */
function Published({
  tree,
  card,
  onShow,
  onWithdrawn,
}: {
  tree: PersonalTreeSummary;
  card: NonNullable<Publication['card']>;
  onShow: (id: string) => void;
  onWithdrawn: () => void;
}) {
  const signed = useSigned();
  const [confirming, setConfirming] = useState(false);
  const task = useTask();

  return (
    <>
      <Lead>
        A copy of <Text style={styles.strong}>{tree.title}</Text> has been public since{' '}
        {formatDay(card.publishedAt)}
        {card.updatedAt < tree.updatedAt
          ? '. You have changed the tree since you last published it, and nobody else sees that until you publish it again.'
          : ', and it is up to date.'}
      </Lead>
      {confirming ? (
        <>
          <Text style={styles.ask}>
            Take it back? Its likes and comments are deleted for good. Your own tree stays.
          </Text>
          <Actions>
            <PlainButton
              danger
              label="Take it back"
              disabled={task.busy}
              onPress={() =>
                void task.run(async () => {
                  await signed((token) => withdrawTree(token, tree.id));
                  onWithdrawn();
                })
              }
            />
            <PlainButton
              label="Leave it public"
              disabled={task.busy}
              onPress={() => setConfirming(false)}
            />
          </Actions>
        </>
      ) : (
        <Actions>
          <PlainButton label="See the public copy" onPress={() => onShow(card.id)} />
          <PlainButton quiet danger label="Take it back" onPress={() => setConfirming(true)} />
        </Actions>
      )}
      <Note message={task.message} />
    </>
  );
}

/** Makes a copy of one's own tree public, replaces it, or takes it back. */
export function PublishTree({
  tree,
  onShow,
}: {
  tree: PersonalTreeSummary;
  /** Puts the public copy on screen. */
  onShow: (id: string) => void;
}) {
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
    return failed ? (
      <Note
        message={{ kind: 'error', text: 'This could not be loaded. Close it and try again.' }}
      />
    ) : (
      <Lead>Loading…</Lead>
    );
  }
  const takenDown = publication.takenDown ?? tree.takenDown;
  if (takenDown) {
    return (
      <Lead>
        A moderator took this tree down on {formatDay(takenDown.since)}. The reason given: “
        {takenDown.reason}” You can still see it, and it cannot be published.
        <ObjectTo />
      </Lead>
    );
  }
  const { card } = publication;

  return (
    <>
      {card ? (
        <Published
          tree={tree}
          card={card}
          onShow={onShow}
          onWithdrawn={() => setPublication({ card: null, takenDown: null })}
        />
      ) : (
        <Lead>
          Anybody can then read a copy of <Text style={styles.strong}>{tree.title}</Text> in the
          community tab, like it and comment on it. It shows everything you wrote on the tree, and
          that it is by {me ? `@${me}` : 'you'}. What you change later stays with you until you
          publish again. Leave out private information about other people.
        </Lead>
      )}
      {storylineCount(tree) === 0 ? (
        <Lead>
          There is nothing on this tree yet. Put a storyline on it before you publish it.
        </Lead>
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

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
  ask: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
  },
});
