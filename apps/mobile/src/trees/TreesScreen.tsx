import {
  REALMS,
  TREE_LIMITS,
  type BranchStats,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { SignInForm } from '../account/AccountScreen';
import { getBranches } from '../api';
import {
  Actions,
  CheckRow,
  Field,
  Group,
  GroupLabel,
  Lead,
  Note,
  PlainButton,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { describeError } from '../panels/ui';
import { colors } from '../theme';
import { useResource } from '../useResource';
import { useTrees } from './TreesProvider';

export const storylinesWord = (count: number) =>
  `${count} ${count === 1 ? 'storyline' : 'storylines'}`;

/** Names a new tree and makes it. Tells the caller which tree was made. */
export function NewTreeForm({
  label = 'Make a tree',
  onCreated,
}: {
  label?: string;
  onCreated: (tree: PersonalTreeSummary) => void | Promise<void>;
}) {
  const { create } = useTrees();
  const [title, setTitle] = useState('');
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      if (!title.trim()) throw new Error('Give the tree a name first.');
      const created = await create(title);
      setTitle('');
      await onCreated(created);
    });

  return (
    <>
      <Field
        label="Name of the new tree"
        value={title}
        onChangeText={setTitle}
        placeholder="What I follow"
        maxLength={TREE_LIMITS.titleChars}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Note message={task.message} />
      <PrimaryButton label={task.busy ? 'One moment…' : label} onPress={submit} disabled={task.busy} />
    </>
  );
}

/** What stands in for the list while it cannot be shown. Null once there is a list. */
export function TreesPending() {
  const { trees, failed, reload } = useTrees();
  if (trees) return null;
  if (!failed) return <Lead>Loading…</Lead>;
  return (
    <>
      <Note message={{ kind: 'error', text: 'Your trees could not be loaded.' }} />
      <Actions>
        <PlainButton label="Try again" onPress={reload} />
      </Actions>
    </>
  );
}

function TreeList({
  onShow,
  onEdit,
}: {
  onShow: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  const { trees } = useTrees();

  return (
    <>
      <Lead>
        A tree of your own holds the storylines you choose to follow, up to{' '}
        {TREE_LIMITS.branches} on each. Only you can see it.
      </Lead>
      <TreesPending />
      {trees && trees.length > 0 && (
        <Group>
          {trees.map((tree) => (
            <View key={tree.id} style={styles.treeRow}>
              <Pressable
                onPress={() => onShow(tree.id)}
                accessibilityRole="button"
                accessibilityLabel={`Show ${tree.title}`}
                style={styles.treeText}
              >
                <Text style={styles.treeTitle}>{tree.title}</Text>
                <Text style={styles.treeCount}>{storylinesWord(tree.branches.length)}</Text>
              </Pressable>
              <PlainButton quiet label="Edit" onPress={() => onEdit(tree.id)} />
            </View>
          ))}
        </Group>
      )}
      {trees &&
        (trees.length < TREE_LIMITS.trees ? (
          // A new tree has nothing on it, so the next thing is choosing what goes there.
          <NewTreeForm onCreated={(tree) => onEdit(tree.id)} />
        ) : (
          <Lead>
            You have {TREE_LIMITS.trees} trees, which is the most an account can keep. Delete one
            to make another.
          </Lead>
        ))}
    </>
  );
}

/** One storyline in the list to choose from: ticked when it is on the tree. */
function BranchRow({ tree, branch }: { tree: PersonalTreeSummary; branch: BranchStats }) {
  const { pin, unpin } = useTrees();
  const task = useTask();
  const pinned = tree.branches.includes(branch.slug);
  const full = !pinned && tree.branches.length >= TREE_LIMITS.branches;

  return (
    <>
      <CheckRow
        title={branch.title}
        detail={`${branch.nodeCount} entries${branch.status === 'concluded' ? ' · concluded' : ''}`}
        color={branch.color}
        checked={pinned}
        disabled={task.busy || full}
        onChange={(next) =>
          void task.run(() => (next ? pin(tree.id, branch.slug) : unpin(tree.id, branch.slug)))
        }
      />
      {task.message && (
        <View style={styles.rowNote}>
          <Note message={task.message} />
        </View>
      )}
    </>
  );
}

function EditTree({
  tree,
  onBack,
  onShow,
  onDeleted,
}: {
  tree: PersonalTreeSummary;
  onBack: () => void;
  onShow: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { rename, remove } = useTrees();
  const [title, setTitle] = useState(tree.title);
  const [confirming, setConfirming] = useState(false);
  const naming = useTask();
  const deleting = useTask();
  const branches = useResource('branches', getBranches);

  // The list arrives realm by realm; each realm gets a heading.
  const groups = new Map<string, BranchStats[]>();
  for (const branch of branches.data ?? []) {
    const name = branch.realm ? REALMS[branch.realm].name : 'Other';
    groups.set(name, [...(groups.get(name) ?? []), branch]);
  }

  const saveName = () =>
    void naming.run(async () => {
      if (!title.trim()) throw new Error('A tree needs a name.');
      await rename(tree.id, title);
    }, 'Renamed.');

  return (
    <>
      <Actions>
        <PlainButton quiet label="← My trees" onPress={onBack} />
      </Actions>
      <Field
        label="Name"
        value={title}
        onChangeText={setTitle}
        maxLength={TREE_LIMITS.titleChars}
        returnKeyType="done"
        onSubmitEditing={saveName}
      />
      {title.trim() !== tree.title && (
        <Actions>
          <PlainButton label="Rename" onPress={saveName} disabled={naming.busy} />
        </Actions>
      )}
      <Note message={naming.message} />

      <Text style={styles.heading}>
        Storylines{'  '}
        <Text style={styles.headingCount}>
          {tree.branches.length} of {TREE_LIMITS.branches} pinned
        </Text>
      </Text>
      <Lead>Tick the storylines this tree should show. You can also pin one from its own panel.</Lead>
      {!branches.data &&
        (branches.error ? (
          <>
            <Note message={{ kind: 'error', text: describeError(branches.error) }} />
            <Actions>
              <PlainButton label="Try again" onPress={branches.retry} />
            </Actions>
          </>
        ) : (
          <Lead>Loading…</Lead>
        ))}
      {[...groups].map(([realm, list]) => (
        <View key={realm} style={styles.realm}>
          <GroupLabel>{realm}</GroupLabel>
          <Group>
            {list.map((branch) => (
              <BranchRow key={branch.slug} tree={tree} branch={branch} />
            ))}
          </Group>
        </View>
      ))}

      <PrimaryButton label="Show this tree" onPress={() => onShow(tree.id)} />

      <Note message={deleting.message} />
      {confirming ? (
        <View style={styles.realm}>
          <Text style={styles.ask}>Delete “{tree.title}”? This cannot be undone.</Text>
          <Actions>
            <PlainButton
              danger
              label="Delete it"
              disabled={deleting.busy}
              onPress={() =>
                void deleting.run(async () => {
                  await remove(tree.id);
                  onDeleted(tree.id);
                })
              }
            />
            <PlainButton label="Keep it" disabled={deleting.busy} onPress={() => setConfirming(false)} />
          </Actions>
        </View>
      ) : (
        <Actions>
          <PlainButton quiet danger label="Delete this tree" onPress={() => setConfirming(true)} />
        </Actions>
      )}
    </>
  );
}

/**
 * The reader's own trees: choose one to show, make one, or change what is on
 * one. Asks them to sign in first when nobody is.
 */
export function TreesScreen({
  edit = null,
  onShow,
  onDeleted,
  onClose,
}: {
  /** A tree to open for editing straight away. */
  edit?: string | null;
  /** Puts a tree on screen. */
  onShow: (id: string) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const { trees } = useTrees();
  const [editing, setEditing] = useState<string | null>(edit);

  if (account.status !== 'signedIn') {
    return (
      <Screen title="My trees" onClose={onClose}>
        {account.status === 'loading' ? (
          <Lead>Loading…</Lead>
        ) : account.status === 'unconfigured' ? (
          <Lead>
            This copy of the app has no sign-in set up, so nobody can keep a tree of their own.
            The README explains how to connect one: “Sign-in in the mobile app”.
          </Lead>
        ) : (
          <SignInForm lead="Sign in to keep trees of your own: the storylines you choose, on a tree only you can see." />
        )}
      </Screen>
    );
  }

  const show = (id: string) => {
    onShow(id);
    onClose();
  };
  const tree = editing ? trees?.find((candidate) => candidate.id === editing) : undefined;

  return (
    <Screen title={tree ? 'Edit tree' : 'My trees'} onClose={onClose}>
      {tree ? (
        // Keyed by tree, so the name field starts from this tree's own name.
        <EditTree
          key={tree.id}
          tree={tree}
          onBack={() => setEditing(null)}
          onShow={show}
          onDeleted={(id) => {
            setEditing(null);
            onDeleted(id);
          }}
        />
      ) : (
        <TreeList onShow={show} onEdit={setEditing} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  treeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  treeText: {
    flex: 1,
    paddingVertical: 10,
  },
  treeTitle: {
    fontSize: 16,
    color: colors.ink,
  },
  treeCount: {
    marginTop: 2,
    fontSize: 12.5,
    color: colors.mute,
  },
  heading: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  headingCount: {
    fontSize: 12.5,
    fontWeight: '400',
    color: colors.mute,
  },
  realm: {
    gap: 8,
  },
  rowNote: {
    paddingHorizontal: 14,
    paddingBottom: 9,
  },
  ask: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
  },
});
