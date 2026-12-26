import { growthWords, hasGrown, type BranchStatus, type RealmSlug } from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { getBranch } from '../api';
import { useFollows } from '../follows/FollowsProvider';
import { Note, useTask } from '../forms';
import { CatchMeUp } from '../recap/CatchMeUp';
import { colors, fonts } from '../theme';
import { useTrees } from '../trees/TreesProvider';
import { useResource } from '../useResource';
import { Timeline } from './Timeline';
import {
  Chip,
  Chips,
  Eyebrow,
  Pending,
  Sheet,
  SheetBar,
  SheetBody,
  SheetButton,
  Stats,
} from './ui';

const STATUS_LABELS: Record<BranchStatus, string> = {
  active: 'Storyline',
  concluded: 'Concluded storyline',
  merged: 'Merged thread',
};

/** One storyline: what it is, its tags, and its entries from the newest back. */
export function BranchSheet({
  slug,
  height,
  treeName,
  onHome,
  onOpenNode,
  onOpenTag,
  onShown,
  onPin,
  onFollow,
}: {
  slug: string;
  height: number;
  /** The tree behind the panel, which "back" returns to. */
  treeName: string;
  onHome: () => void;
  onOpenNode: (id: string) => void;
  onOpenTag: (slug: string) => void;
  /** Told which storyline is on show, so the tree behind can be the one that has it. */
  onShown: (branchSlug: string, realm: RealmSlug | null) => void;
  /** Opens "Pin to a tree" for this storyline. */
  onPin: (slug: string, title: string) => void;
  /** Somebody who is not signed in pressed "Follow": opens the way to sign in. */
  onFollow: (slug: string, title: string) => void;
}) {
  const resource = useResource(`branch:${slug}`, () => getBranch(slug));
  const branch = resource.data;
  const { account } = useAccount();
  const { trees } = useTrees();
  /** How many of the reader's own trees show this storyline. */
  const pinnedTo = trees?.filter((tree) => tree.branches.includes(slug)).length ?? 0;

  const { follows, failed, follow, unfollow, markSeen } = useFollows();
  const task = useTask();
  const signedIn = account.status === 'signedIn';
  const followed = follows?.items.find((each) => each.slug === slug);
  const grown = followed && hasGrown(followed) ? growthWords(followed) : null;
  /** What had grown when the reader came. It stays on screen after it is remembered as seen. */
  const [news, setNews] = useState<string | null>(null);
  // Whoever opens a storyline that grew has seen what grew.
  useEffect(() => {
    if (!grown) return;
    setNews(grown);
    markSeen([slug]);
  }, [grown, slug, markSeen]);
  const toggleFollow = (title: string) => {
    if (!signedIn) return onFollow(slug, title);
    // Until the list has arrived, nobody knows which of the two this button is.
    if (task.busy || (!follows && !failed)) return;
    setNews(null);
    void task.run(() => (followed ? unfollow(slug) : follow(slug)));
  };

  useEffect(() => {
    if (branch) onShown(branch.slug, branch.realm);
  }, [branch, onShown]);

  return (
    <Sheet height={height} accent={branch?.color}>
      <SheetBar backLabel={treeName} onBack={onHome} />
      <Pending resource={resource} missing="This storyline could not be found." />
      {branch && (
        <SheetBody>
          <Eyebrow color={branch.color}>{STATUS_LABELS[branch.status]}</Eyebrow>
          <Text style={styles.title}>{branch.title}</Text>
          <View style={styles.actions}>
            {/* A merged thread comes along with the storyline it flowed into; it is not pinned or followed by itself. */}
            {branch.status !== 'merged' && account.status !== 'unconfigured' && (
              <SheetButton
                label={followed ? '✓ Following' : 'Follow'}
                on={Boolean(followed)}
                onPress={() => toggleFollow(branch.title)}
              />
            )}
            {branch.status !== 'merged' && account.status !== 'unconfigured' && (
              <SheetButton
                label={
                  pinnedTo > 0
                    ? `✓ Pinned to ${pinnedTo === 1 ? 'your tree' : `${pinnedTo} of your trees`}`
                    : 'Pin to a tree'
                }
                on={pinnedTo > 0}
                onPress={() => onPin(branch.slug, branch.title)}
              />
            )}
            {/* Offered when the API can have recaps written. The recap opens under the buttons. */}
            {branch.recap && (
              <CatchMeUp
                slug={branch.slug}
                status={branch.status}
                entries={branch.nodeCount}
                color={branch.color}
                onOpenNode={onOpenNode}
              />
            )}
          </View>
          {news && (
            <Text style={styles.news} accessibilityLiveRegion="polite">
              <Text style={styles.newsStrong}>New since you last looked:</Text> {news}.
            </Text>
          )}
          {task.message && (
            <View style={styles.note}>
              <Note message={task.message} />
            </View>
          )}
          <Stats
            entries={branch.nodeCount}
            following={branch.watcherCount}
            updates={branch.updates7d}
            style={styles.stats}
          />
          <Chips>
            {branch.tags.map((tag) => (
              <Chip key={tag} label={`#${tag}`} onPress={() => onOpenTag(tag)} />
            ))}
          </Chips>
          <Timeline branch={branch} onOpenNode={onOpenNode} />
        </SheetBody>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: {
    marginTop: 6,
    fontFamily: fonts.serif,
    fontSize: 23,
    lineHeight: 28,
    color: colors.ink,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  news: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mute,
  },
  newsStrong: {
    color: colors.ink,
  },
  note: {
    marginTop: 10,
  },
  stats: {
    marginTop: 14,
    marginBottom: 14,
  },
});
