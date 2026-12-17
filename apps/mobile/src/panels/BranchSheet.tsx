import type { BranchStatus, RealmSlug } from '@yggdrasil/shared';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getBranch } from '../api';
import { formatDay } from '../format';
import { colors, fonts } from '../theme';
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
}) {
  const resource = useResource(`branch:${slug}`, () => getBranch(slug));
  const branch = resource.data;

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
