import {
  REALMS,
  storylineCount,
  TREE_LIMITS,
  type BranchStats,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { SignInForm } from '../account/AccountScreen';
import { getBranches } from '../api';
import {
  Actions,
  CheckRow,
  Delete,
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
import { describeError } from '../panels/ui';
import { colors } from '../theme';
import { PublishTree } from '../community/PublishTree';
import { useResource } from '../useResource';
import { SharedTrees, ShareTree } from './sharing';
import { useTrees } from './TreesProvider';
import { entriesWord, storylinesWord } from './words';
import { WriteStoryline } from './writing';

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
  const { trees, shared, invitations } = useTrees();
  // What is new comes first. Decided once, so that nothing moves under the reader's finger.
  const [sharedFirst] = useState(
    () => invitations.length > 0 || Boolean(shared?.some((tree) => tree.isNew)),
  );

  return (
    <>
      {sharedFirst && (
        <>
          <SharedTrees onShow={onShow} />
          <Text style={styles.heading}>Your own trees</Text>
        </>
      )}
      <Lead>
        A tree of your own holds the public storylines you choose to follow and the ones you write
        yourself, up to {TREE_LIMITS.branches} on each. Only you can see it, and the people you
        share it with, unless you publish it in the community tab.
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
                <Text style={styles.treeCount}>
                  {storylinesWord(storylineCount(tree))}
                  {tree.takenDown ? ' · taken down' : tree.readerCount ? ' · shared' : ''}
                </Text>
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
      {!sharedFirst && <SharedTrees onShow={onShow} />}
    </>
  );
}

/** One storyline in the list to choose from: ticked when it is on the tree. */
function BranchRow({ tree, branch }: { tree: PersonalTreeSummary; branch: BranchStats }) {
  const { pin, unpin } = useTrees();
  const task = useTask();
  const pinned = tree.branches.includes(branch.slug);
  const full = !pinned && storylineCount(tree) >= TREE_LIMITS.branches;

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
  onView,
  onOpenStoryline,
  onDeleted,
}: {
  tree: PersonalTreeSummary;
  onBack: () => void;
  onShow: (id: string) => void;
  onView: (view: 'write' | 'share' | 'publish') => void;
  onOpenStoryline: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { rename, remove } = useTrees();
  const [title, setTitle] = useState(tree.title);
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
      <Actions>
        <PlainButton label="Write a storyline" onPress={() => onView('write')} />
        <PlainButton label="Share" onPress={() => onView('share')} />
        <PlainButton label="Publish" onPress={() => onView('publish')} />
      </Actions>

      <Text style={styles.heading}>
        Storylines{'  '}
        <Text style={styles.headingCount}>
          {storylineCount(tree)} of {TREE_LIMITS.branches}
        </Text>
      </Text>
      {tree.written.length > 0 && (
        <View style={styles.realm}>
          <GroupLabel>Written by you</GroupLabel>
          <Group>
            {tree.written.map((storyline) => (
              <PickRow
                key={storyline.id}
                title={storyline.title}
                detail={entriesWord(storyline.nodeCount)}
                color={storyline.color}
                onPress={() => onOpenStoryline(storyline.id)}
              />
            ))}
          </Group>
        </View>
      )}
      <Lead>
        Tick the public storylines this tree should show. You can also pin one from its own panel.
      </Lead>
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
      <Delete
        label="Delete this tree"
        question={
          `Delete “${tree.title}”` +
          (tree.written.length > 0
            ? ` and the ${storylinesWord(tree.written.length)} you wrote on it`
            : '') +
          `${tree.readerCount ? ', also for the people you share it with' : ''}? ` +
          'If you published it, it leaves the community tab with its likes and comments.'
        }
        busy={deleting.busy}
        onDelete={() =>
          void deleting.run(async () => {
            await remove(tree.id);
            onDeleted(tree.id);
          })
        }
      />
    </>
  );
}

/** What the screen shows: the list, or something about one of the reader's own trees. */
export type TreesView = { view: 'list' } | { view: 'edit' | 'write' | 'share' | 'publish'; id: string };

const TITLES = {
  list: 'My trees',
  edit: 'Edit tree',
  write: 'Write a storyline',
  share: 'Share this tree',
  publish: 'Publish this tree',
} as const;

/**
 * The reader's own trees and the ones shared with them: choose one to show,
 * make one, change what is on one, write on it, share it, or publish it. All one screen
 * that changes what it shows, because an iPhone drops a screen that opens
 * while another is closing. Asks them to sign in first when nobody is.
 */
export function TreesScreen({
  open,
  onShow,
  onOpenStoryline,
  onDeleted,
  onClose,
}: {
  /** What to start with. */
  open: TreesView;
  /** Puts a tree on screen, or the public copy of one. */
  onShow: (at: TreeRef) => void;
  /** Puts a tree on screen with one of its written storylines open. */
  onOpenStoryline: (treeId: string, storylineId: string) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const { trees } = useTrees();
  const [current, setCurrent] = useState<TreesView>(open);
  const [unsaved, setUnsaved] = useState(false);

  if (account.status !== 'signedIn') {
    return (
      <Screen title={TITLES.list} onClose={onClose}>
        {account.status === 'loading' ? (
          <Lead>Loading…</Lead>
        ) : account.status === 'unconfigured' ? (
          <Lead>
            This copy of the app has no sign-in set up, so nobody can keep a tree of their own.
            The README explains how to connect one: “Sign-in in the mobile app”.
          </Lead>
        ) : (
          <SignInForm lead="Sign in to keep trees of your own, with the storylines you choose and the ones you write, and to see the trees others share with you." />
        )}
      </Screen>
    );
  }

  const show = (at: TreeRef) => {
    onShow(at);
    onClose();
  };
  const openStoryline = (treeId: string, storylineId: string) => {
    onOpenStoryline(treeId, storylineId);
    onClose();
  };
  const tree =
    current.view === 'list' ? undefined : trees?.find((candidate) => candidate.id === current.id);
  const view = tree ? current.view : 'list';

  return (
    <Screen title={TITLES[view]} unsaved={view === 'write' && unsaved} onClose={onClose}>
      {!tree && <TreeList onShow={(id) => show({ id })} onEdit={(id) => setCurrent({ view: 'edit', id })} />}
      {tree && view === 'edit' && (
        // Keyed by tree, so the name field starts from this tree's own name.
        <EditTree
          key={tree.id}
          tree={tree}
          onBack={() => setCurrent({ view: 'list' })}
          onShow={(id) => show({ id })}
          onView={(next) => setCurrent({ view: next, id: tree.id })}
          onOpenStoryline={(id) => openStoryline(tree.id, id)}
          onDeleted={(id) => {
            setCurrent({ view: 'list' });
            onDeleted(id);
          }}
        />
      )}
      {tree && view === 'write' && (
        <WriteStoryline
          tree={tree}
          onTouched={() => setUnsaved(true)}
          onWritten={(id) => openStoryline(tree.id, id)}
        />
      )}
      {tree && view === 'share' && <ShareTree tree={tree} />}
      {tree && view === 'publish' && (
        <PublishTree tree={tree} onShow={(id) => show({ id, published: true })} />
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
});
