import {
  emailAddressSchema,
  handleSchema,
  inviteMailto,
  TREE_LIMITS,
  type PersonalTreeSummary,
  type SentInvite,
  type SharedTree,
  type TreeInvitation,
  type TreeReaders,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { ConfirmEmail } from '../account/AccountScreen';
import {
  Actions,
  Field,
  Group,
  GroupLabel,
  Lead,
  Note,
  PickRow,
  PlainButton,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { formatDay } from '../format';
import { colors } from '../theme';
import { useTrees } from './TreesProvider';
import { storylinesWord } from './words';

/*
 * Sharing, from both ends: who one of the reader's own trees is shared with,
 * and what they may do with a tree that somebody shared with them.
 */

/**
 * Who a tree is shared with, and the way to add somebody, by their handle or
 * their email address, or take them off.
 */
export function ShareTree({ tree }: { tree: PersonalTreeSummary }) {
  const { account } = useAccount();
  const { readers, share, unshare, invite, uninvite } = useTrees();
  const [sharedWith, setSharedWith] = useState<TreeReaders | null>(null);
  const [failed, setFailed] = useState(false);
  const [whom, setWhom] = useState('');
  const task = useTask();

  useEffect(() => {
    let cancelled = false;
    readers(tree.id).then(
      (list) => {
        if (!cancelled) setSharedWith(list);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [readers, tree.id]);

  const submit = () =>
    void task.run(async () => {
      const email = emailAddressSchema.safeParse(whom);
      if (email.success) {
        const { emailed, ...list } = await invite(tree.id, email.data);
        setSharedWith(list);
        setWhom('');
        return emailed
          ? `An invitation is on its way to ${email.data}.`
          : `${email.data} is invited, but no email was sent. Use “Write to them” below to tell them.`;
      }
      // People write a handle with its @, and phones like to capitalise it.
      const handle = handleSchema.safeParse(whom.trim().replace(/^@/, '').toLowerCase());
      if (!handle.success) {
        throw new Error(
          'That is neither an email address nor a handle, which is 3 to 24 letters, digits or underscores.',
        );
      }
      setSharedWith(await share(tree.id, handle.data));
      setWhom('');
      return `Shared with @${handle.data}.`;
    });

  const stop = (work: () => Promise<TreeReaders>) =>
    void task.run(async () => setSharedWith(await work()));

  /** Opens an invitation in the owner's own words, or nearly, in their mail app. */
  const write = ({ email, expiresAt }: SentInvite) =>
    void task.run(async () => {
      const until = formatDay(expiresAt);
      const address = sharedWith?.address ?? null;
      try {
        await Linking.openURL(inviteMailto({ email, title: tree.title, address, until }));
      } catch {
        throw new Error('No mail app could be opened on this phone.');
      }
    });
  const count = sharedWith && sharedWith.items.length + sharedWith.invited.length;

  return (
    <>
      {tree.takenDown ? (
        <Lead>
          <Text style={styles.strong}>{tree.title}</Text> was taken down, so it cannot be shared.
          The people below cannot see it either.
        </Lead>
      ) : (
        <Lead>
          The people you add can read everything on <Text style={styles.strong}>{tree.title}</Text>,
          also what you write on it later. They cannot change it.
        </Lead>
      )}
      {tree.takenDown ? null : account.status === 'signedIn' && !account.emailVerified ? (
        <>
          <Lead>Confirm your email address first. Then you can share trees.</Lead>
          <ConfirmEmail email={account.email} />
        </>
      ) : (
        <>
          <Field
            label="Their handle or email address"
            placeholder="@handle or name@example.com"
            value={whom}
            onChangeText={setWhom}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            onSubmitEditing={submit}
            hint={
              'By handle, they are told the next time they open Yggdrasil. An email address gets ' +
              `an invitation, open for ${TREE_LIMITS.inviteDays} days.`
            }
          />
          <PrimaryButton
            label={task.busy ? 'One moment…' : 'Share'}
            onPress={submit}
            disabled={task.busy}
          />
        </>
      )}
      <Note message={task.message} />
      <GroupLabel>
        Shared with{sharedWith ? ` · ${count} of ${TREE_LIMITS.readers}` : ''}
      </GroupLabel>
      {!sharedWith &&
        (failed ? (
          <Note
            message={{ kind: 'error', text: 'The list could not be loaded. Close this and try again.' }}
          />
        ) : (
          <Lead>Loading…</Lead>
        ))}
      {count === 0 && <Lead>Nobody yet. Only you can see it.</Lead>}
      {sharedWith && count !== 0 && (
        <Group>
          {sharedWith.items.map(({ handle }) => (
            <View key={handle} style={styles.reader}>
              <Text style={styles.handle}>@{handle}</Text>
              <PlainButton
                quiet
                label="Stop sharing"
                accessibilityLabel={`Stop sharing with @${handle}`}
                disabled={task.busy}
                onPress={() => stop(() => unshare(tree.id, handle))}
              />
            </View>
          ))}
          {sharedWith.invited.map((sent) => (
            <View key={sent.id} style={styles.invitation}>
              <Text style={styles.handle}>{sent.email}</Text>
              <Text style={styles.detail}>Invited · open until {formatDay(sent.expiresAt)}</Text>
              <View style={styles.answers}>
                <PlainButton
                  quiet
                  label="Write to them"
                  accessibilityLabel={`Write to ${sent.email}`}
                  disabled={task.busy}
                  onPress={() => write(sent)}
                />
                <PlainButton
                  quiet
                  label="Take back"
                  accessibilityLabel={`Take back the invitation to ${sent.email}`}
                  disabled={task.busy}
                  onPress={() => stop(() => uninvite(tree.id, sent.id))}
                />
              </View>
            </View>
          ))}
        </Group>
      )}
    </>
  );
}

/** What accepting an invitation gives away. Said wherever one can be accepted. */
export const acceptingShows = (invitation: TreeInvitation) =>
  `If you accept, @${invitation.ownerHandle} sees your handle.`;

/** The two answers to an invitation. */
export function AnswerInvitation({
  invitation,
  onAccepted,
}: {
  invitation: TreeInvitation;
  onAccepted: () => void;
}) {
  const { accept, leave } = useTrees();
  const task = useTask();

  return (
    <>
      <View style={styles.answers}>
        <PlainButton
          label="Accept"
          accessibilityLabel={`Accept the invitation to ${invitation.title}`}
          disabled={task.busy}
          onPress={() =>
            void task.run(async () => {
              await accept(invitation.id);
              onAccepted();
            })
          }
        />
        {/* Whoever sent it is not told. */}
        <PlainButton
          quiet
          label="No thanks"
          accessibilityLabel={`Turn down the invitation to ${invitation.title}`}
          disabled={task.busy}
          onPress={() => void task.run(() => leave(invitation.id))}
        />
      </View>
      <Note message={task.message} />
    </>
  );
}

/** The trees others share with the reader or invite them to, as a part of "My trees". */
export function SharedTrees({ onShow }: { onShow: (id: string) => void }) {
  const { shared, invitations, reloadShared, markSeen } = useTrees();
  /** What was new when it came up here. It stays marked until this is closed. */
  const [news, setNews] = useState<readonly string[]>([]);
  // Somebody may have shared another one since the app was opened.
  useEffect(reloadShared, [reloadShared]);
  useEffect(() => {
    const unseen = [...invitations, ...(shared ?? [])].filter((tree) => tree.isNew);
    if (unseen.length === 0) return;
    const ids = unseen.map((tree) => tree.id);
    setNews((before) => [...before, ...ids]);
    markSeen(ids);
  }, [shared, invitations, markSeen]);
  const mark = (id: string) => (news.includes(id) ? 'New · ' : '');

  return (
    <>
      <Text style={styles.heading}>Shared with you</Text>
      {invitations.length > 0 && (
        <>
          <GroupLabel>Invitations</GroupLabel>
          <Group>
            {invitations.map((invitation) => (
              <View key={invitation.id} style={styles.invitation}>
                <Text style={styles.handle}>{invitation.title}</Text>
                <Text style={styles.detail}>
                  {mark(invitation.id)}@{invitation.ownerHandle} · open until{' '}
                  {formatDay(invitation.expiresAt)}
                </Text>
                <AnswerInvitation
                  invitation={invitation}
                  onAccepted={() => onShow(invitation.id)}
                />
              </View>
            ))}
          </Group>
          <Lead>
            If you accept, the person who invited you sees your handle. If you do not, they are not
            told.
          </Lead>
        </>
      )}
      {shared && shared.length > 0 ? (
        <>
          <Lead>
            Trees other people put together. Nobody has reviewed what they wrote on them.
          </Lead>
          <Group>
            {shared.map((tree) => (
              <PickRow
                key={tree.id}
                title={tree.title}
                detail={`${mark(tree.id)}@${tree.ownerHandle} · ${storylinesWord(tree.storylineCount)}`}
                onPress={() => onShow(tree.id)}
              />
            ))}
          </Group>
        </>
      ) : (
        invitations.length === 0 && (
          <Lead>A tree that somebody shares with your handle or email address is listed here.</Lead>
        )
      )}
    </>
  );
}

/** Tells what is wrong with a tree that somebody shared. */
export function ReportTreeScreen({
  tree,
  onClose,
}: {
  tree: Pick<SharedTree, 'id' | 'title'>;
  onClose: () => void;
}) {
  const { report } = useTrees();
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      if (!reason.trim()) throw new Error('Say briefly what is wrong.');
      await report(tree.id, reason);
      setSent(true);
    });

  if (sent) {
    return (
      <Screen title="Report sent" onClose={onClose}>
        <Lead>
          Thank you. The people who run Yggdrasil will look at it. The tree stays on your list
          until you remove it.
        </Lead>
        <PrimaryButton label="Done" onPress={onClose} />
      </Screen>
    );
  }

  return (
    <Screen title="Report this tree" onClose={onClose}>
      <Lead>
        For something that should not be here: abuse, private information about somebody, or
        anything unlawful. Whoever shared <Text style={styles.strong}>{tree.title}</Text> is not
        told.
      </Lead>
      <Field
        label="What is wrong"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={TREE_LIMITS.reportChars}
        hint={`${reason.length} / ${TREE_LIMITS.reportChars}`}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Sending…' : 'Send report'}
        onPress={submit}
        disabled={task.busy}
      />
    </Screen>
  );
}

/** Keeps the person who shared a tree away from the reader, and the tree with them. */
export function BlockOwnerScreen({
  handle,
  onBlocked,
  onClose,
}: {
  handle: string;
  onBlocked: () => void;
  onClose: () => void;
}) {
  const { block } = useTrees();
  const task = useTask();

  return (
    <Screen title={`Block @${handle}`} onClose={onClose}>
      <Lead>
        You and <Text style={styles.strong}>@{handle}</Text> will no longer be able to share trees
        with each other. What you share with each other now stops being shared, this tree included.
        They are not told. You can unblock them in your account.
      </Lead>
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : 'Block'}
        disabled={task.busy}
        onPress={() =>
          void task.run(async () => {
            await block(handle);
            onBlocked();
          })
        }
      />
      <Actions>
        <PlainButton quiet label="Cancel" disabled={task.busy} onPress={onClose} />
      </Actions>
    </Screen>
  );
}

/** Takes a tree that somebody shared off the reader's list. */
export function LeaveTreeScreen({
  tree,
  onLeft,
  onClose,
}: {
  tree: Pick<SharedTree, 'id' | 'title' | 'ownerHandle'>;
  onLeft: () => void;
  onClose: () => void;
}) {
  const { leave } = useTrees();
  const task = useTask();

  return (
    <Screen title="Remove from my list" onClose={onClose}>
      <Lead>
        You will no longer see <Text style={styles.strong}>{tree.title}</Text>. Only @
        {tree.ownerHandle} can share it with you again.
      </Lead>
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : 'Remove it'}
        disabled={task.busy}
        onPress={() =>
          void task.run(async () => {
            await leave(tree.id);
            onLeft();
          })
        }
      />
      <Actions>
        <PlainButton quiet label="Keep it" disabled={task.busy} onPress={onClose} />
      </Actions>
    </Screen>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
  heading: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  reader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  invitation: {
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  detail: {
    fontSize: 12.5,
    color: colors.mute,
  },
  answers: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 18,
    marginTop: 4,
  },
  handle: {
    flexShrink: 1,
    fontSize: 15.5,
    color: colors.ink,
  },
});
