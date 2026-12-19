import type { BranchStatus, RealmSlug } from '@yggdrasil/shared';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { getBranch } from '../api';
import { formatDay } from '../format';
import { colors, fonts } from '../theme';
import { useTrees } from '../trees/TreesProvider';
import { useResource } from '../useResource';
import { Chip, Chips, Eyebrow, Pending, Sheet, SheetBar, SheetBody, Stats } from './ui';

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
          {/* A merged thread comes along with the storyline it flowed into; it is not pinned by itself. */}
          {branch.status !== 'merged' && account.status !== 'unconfigured' && (
            <Pressable
              onPress={() => onPin(branch.slug, branch.title)}
              accessibilityRole="button"
              hitSlop={6}
              style={[styles.pin, pinnedTo > 0 && styles.pinOn]}
            >
              <Text style={styles.pinText}>
                {pinnedTo > 0
                  ? `✓ Pinned to ${pinnedTo === 1 ? 'your tree' : `${pinnedTo} of your trees`}`
                  : 'Pin to a tree'}
              </Text>
            </Pressable>
          )}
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
          <View style={styles.timeline}>
            {branch.nodes.map((node, index) => {
              const isNow = branch.status === 'active' && node.id === branch.headNodeId;
              return (
                <Pressable
                  key={node.id}
                  onPress={() => onOpenNode(node.id)}
                  accessibilityRole="button"
                  style={styles.entry}
                >
                  {/* The line down the side joins the entries, as the thread joins its nodes. */}
                  <View style={styles.rail}>
                    <View
                      style={[
                        styles.dot,
                        { borderColor: branch.color },
                        isNow && { backgroundColor: branch.color },
                      ]}
                    />
                    {index < branch.nodes.length - 1 && <View style={styles.line} />}
                  </View>
                  <View style={styles.entryText}>
                    <Text style={[styles.date, { color: branch.color }]}>
                      {isNow ? 'Now · ' : ''}
                      {formatDay(node.occurredOn)}
                    </Text>
                    <Text style={styles.headline}>{node.headline}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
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
  pin: {
    alignSelf: 'flex-start',
    minHeight: 32,
    justifyContent: 'center',
    marginTop: 12,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
  },
  pinOn: {
    backgroundColor: 'rgba(255, 207, 122, 0.14)',
  },
  pinText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.gold,
  },
  stats: {
    marginTop: 14,
    marginBottom: 14,
  },
  timeline: {
    marginTop: 18,
  },
  entry: {
    flexDirection: 'row',
    gap: 12,
  },
  rail: {
    width: 11,
    alignItems: 'center',
  },
  dot: {
    width: 11,
    height: 11,
    marginTop: 3,
    borderWidth: 2,
    borderRadius: 6,
    backgroundColor: colors.void,
  },
  line: {
    flex: 1,
    width: 1,
    backgroundColor: colors.line,
  },
  entryText: {
    flex: 1,
    paddingBottom: 18,
  },
  date: {
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  headline: {
    marginTop: 3,
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 21,
    color: colors.ink,
  },
});
