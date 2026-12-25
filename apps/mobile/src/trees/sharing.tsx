import {
  handleSchema,
  TREE_LIMITS,
  type PersonalTreeSummary,
  type SharedTree,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { colors } from '../theme';
import { useTrees } from './TreesProvider';
import { storylinesWord } from './words';

/*
 * Sharing, from both ends: who one of the reader's own trees is shared with,
 * and what they may do with a tree that somebody shared with them.
 */

/** Who a tree is shared with, and the way to add somebody by their handle or take them off. */
export function ShareTree({ tree }: { tree: PersonalTreeSummary }) {
  const { account } = useAccount();
  const { readers, share, unshare } = useTrees();
  const [handles, setHandles] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [handle, setHandle] = useState('');
  const task = useTask();

  useEffect(() => {
    let cancelled = false;
    readers(tree.id).then(
      ({ items }) => {
        if (!cancelled) setHandles(items.map((reader) => reader.handle));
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
      // People write a handle with its @, and phones like to capitalise it.
      const wanted = handleSchema.safeParse(handle.trim().replace(/^@/, '').toLowerCase());
      if (!wanted.success) {
        throw new Error('A handle is 3 to 24 lower-case letters, digits or underscores.');
      }
      const { items } = await share(tree.id, wanted.data);
      setHandles(items.map((reader) => reader.handle));
      setHandle('');
    });

  const remove = (who: string) =>
    void task.run(async () => {
      const { items } = await unshare(tree.id, who);
      setHandles(items.map((reader) => reader.handle));
    });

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
            label="Their handle"
            prefix="@"
            value={handle}
            onChangeText={setHandle}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            onSubmitEditing={submit}
            hint="They find it under “My trees”. No message is sent, so tell them yourself."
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
        Shared with{handles ? ` · ${handles.length} of ${TREE_LIMITS.readers}` : ''}
      </GroupLabel>
      {!handles &&
        (failed ? (
          <Note
            message={{ kind: 'error', text: 'The list could not be loaded. Close this and try again.' }}
          />
        ) : (
          <Lead>Loading…</Lead>
        ))}
      {handles?.length === 0 && <Lead>Nobody yet. Only you can see it.</Lead>}
      {handles && handles.length > 0 && (
        <Group>
          {handles.map((who) => (
            <View key={who} style={styles.reader}>
              <Text style={styles.handle}>@{who}</Text>
              <PlainButton
                quiet
                label="Stop sharing"
                accessibilityLabel={`Stop sharing with @${who}`}
                disabled={task.busy}
                onPress={() => remove(who)}
              />
            </View>
          ))}
        </Group>
      )}
    </>
  );
}

/** The trees others share with the reader, as a part of "My trees". */
export function SharedTrees({ onShow }: { onShow: (id: string) => void }) {
  const { shared, reloadShared } = useTrees();
  // Somebody may have shared another one since the app was opened.
  useEffect(reloadShared, [reloadShared]);

  return (
    <>
      <Text style={styles.heading}>Shared with you</Text>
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
                detail={`@${tree.ownerHandle} · ${storylinesWord(tree.storylineCount)}`}
                onPress={() => onShow(tree.id)}
              />
            ))}
          </Group>
        </>
      ) : (
        <Lead>A tree that somebody shares with your handle is listed here.</Lead>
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
  handle: {
    flexShrink: 1,
    fontSize: 15.5,
    color: colors.ink,
  },
});
