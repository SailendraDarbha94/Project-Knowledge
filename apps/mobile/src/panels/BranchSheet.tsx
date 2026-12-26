import type { BranchStatus, RealmSlug } from '@yggdrasil/shared';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { getBranch } from '../api';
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
}) {
  const resource = useResource(`branch:${slug}`, () => getBranch(slug));
  const branch = resource.data;
  const { account } = useAccount();
  const { trees } = useTrees();
  /** How many of the reader's own trees show this storyline. */
  const pinnedTo = trees?.filter((tree) => tree.branches.includes(slug)).length ?? 0;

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
            {/* A merged thread comes along with the storyline it flowed into; it is not pinned by itself. */}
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
          <Stats
            entries={branch.nodeCount}
            watching={branch.watcherCount}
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
  stats: {
    marginTop: 14,
    marginBottom: 14,
  },
});
