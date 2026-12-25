import { storylineCount, TREE_LIMITS, type PersonalTreeSummary } from '@yggdrasil/shared';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { SignInForm } from '../account/AccountScreen';
import {
  Actions,
  CheckRow,
  Group,
  Lead,
  Note,
  PlainButton,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { colors } from '../theme';
import { NewTreeForm, TreesPending } from './TreesScreen';
import { useTrees } from './TreesProvider';

function TreeRow({ tree, slug }: { tree: PersonalTreeSummary; slug: string }) {
  const { pin, unpin } = useTrees();
  const task = useTask();
  const pinned = tree.branches.includes(slug);
  const full = !pinned && storylineCount(tree) >= TREE_LIMITS.branches;

  return (
    <>
      <CheckRow
        title={tree.title}
        detail={
          full
            ? `Full: it holds ${TREE_LIMITS.branches} storylines`
            : `${storylineCount(tree)} of ${TREE_LIMITS.branches} storylines`
        }
        checked={pinned}
        disabled={task.busy || full}
        onChange={(next) => void task.run(() => (next ? pin(tree.id, slug) : unpin(tree.id, slug)))}
      />
      {task.message && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 9 }}>
          <Note message={task.message} />
        </View>
      )}
    </>
  );
}

function PinTo({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
  const { trees, pin } = useTrees();
  const [adding, setAdding] = useState(false);

  return (
    <>
      <Lead>
        Choose which of your trees show <Text style={{ color: colors.ink }}>{title}</Text>. It
        stays where it is on the public trees.
      </Lead>
      <TreesPending />
      {trees && trees.length > 0 && (
        <Group>
          {trees.map((tree) => (
            <TreeRow key={tree.id} tree={tree} slug={slug} />
          ))}
        </Group>
      )}
      {/* With no tree yet, making one is the only thing to do; with some, it is an aside. */}
      {trees && trees.length < TREE_LIMITS.trees && (trees.length === 0 || adding) && (
        <NewTreeForm
          label={trees.length === 0 ? 'Make a tree and pin it' : 'Make the tree and pin it'}
          onCreated={async (tree) => {
            await pin(tree.id, slug);
            setAdding(false);
          }}
        />
      )}
      {trees && trees.length > 0 && trees.length < TREE_LIMITS.trees && !adding && (
        <Actions>
          <PlainButton quiet label="Pin to a new tree" onPress={() => setAdding(true)} />
        </Actions>
      )}
      {trees && trees.length > 0 && <PrimaryButton label="Done" onPress={onClose} />}
    </>
  );
}

/**
 * "Pin to a tree" for one storyline: puts it on the reader's own trees or
 * takes it off. Asks them to sign in first when nobody is.
 */
export function PinScreen({
  slug,
  title,
  onClose,
}: {
  slug: string;
  title: string;
  onClose: () => void;
}) {
  const { account } = useAccount();

  return (
    <Screen title="Pin to a tree" onClose={onClose}>
      {account.status === 'signedIn' ? (
        <PinTo slug={slug} title={title} onClose={onClose} />
      ) : account.status === 'loading' ? (
        <Lead>Loading…</Lead>
      ) : account.status === 'unconfigured' ? (
        <Lead>This copy of the app has no sign-in set up, so nobody can keep a tree of their own.</Lead>
      ) : (
        <SignInForm lead={`Sign in to pin ${title} to a tree of your own.`} />
      )}
    </Screen>
  );
}
