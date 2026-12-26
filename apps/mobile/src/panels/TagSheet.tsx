import {
  BRANCH_SORTS,
  REALMS,
  type BranchSort,
  type RealmSlug,
  type TagBranch,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getTagBranches } from '../api';
import { formatDay } from '../format';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';
import { Eyebrow, Pending, Sheet, SheetBar, Stats } from './ui';

const SORT_LABELS: Record<BranchSort, string> = {
  activity: 'Most active',
  entries: 'Most entries',
  watchers: 'Most followed',
};

function StoryCard({ branch, onPress }: { branch: TagBranch; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.card, { borderTopColor: branch.color }]}
    >
      <Eyebrow color={branch.color}>{branch.title}</Eyebrow>
      {branch.realm && (
        <Text style={[styles.realm, { color: REALMS[branch.realm].color }]}>
          {REALMS[branch.realm].name}
        </Text>
      )}
      <Text style={styles.headline} numberOfLines={4}>
        {branch.headNode.headline}
      </Text>
      <View style={styles.dateRow}>
        {branch.status === 'active' && <View style={styles.live} />}
        <Text style={styles.date}>{formatDay(branch.headNode.occurredOn)}</Text>
      </View>
      <Stats
        entries={branch.nodeCount}
        following={branch.watcherCount}
        updates={branch.updates7d}
        style={styles.stats}
      />
    </Pressable>
  );
}

/** Every storyline under one tag, as a strip of cards to swipe through. */
export function TagSheet({
  slug,
  height,
  realm,
  treeName,
  onHome,
  onOpenNode,
}: {
  slug: string;
  height: number;
  /** The realm of the tree behind the panel: its storylines are listed first. */
  realm: RealmSlug | null;
  treeName: string;
  onHome: () => void;
  onOpenNode: (id: string) => void;
}) {
  const [sort, setSort] = useState<BranchSort>('activity');
  const first = useResource(`tag:${slug}:${sort}:${realm ?? ''}`, () =>
    getTagBranches(slug, sort, realm),
  );
  /** Pages asked for with "More storylines", after the first. */
  const [more, setMore] = useState<{ items: TagBranch[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // Another tag or another order starts from its first page.
  useEffect(() => setMore(null), [slug, sort, realm]);

  const result = first.data;
  const items = result ? [...result.items, ...(more?.items ?? [])] : [];
  const next = more ? more.next : (result?.nextCursor ?? null);
  const count = result?.tag.branchCount ?? 0;

  const loadMore = () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    getTagBranches(slug, sort, realm, next)
      .then((page) => {
        if (!page) return;
        setMore((current) => ({
          items: [...(current?.items ?? []), ...page.items],
          next: page.nextCursor,
        }));
      })
      // The card stays, to be pressed again.
      .catch(() => undefined)
      .finally(() => setLoadingMore(false));
  };

  return (
    <Sheet height={height}>
      <SheetBar backLabel={treeName} onBack={onHome} />
      <View style={styles.head}>
        <Text style={styles.title}>#{slug}</Text>
        {result && (
          <Text style={styles.count}>
            {count} {count === 1 ? 'storyline' : 'storylines'} under this tag
            {realm && count > 1 ? `, ${REALMS[realm].name} first` : ''}
          </Text>
        )}
        <View style={styles.sorts}>
          {BRANCH_SORTS.map((option) => (
            <Pressable
              key={option}
              onPress={() => setSort(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: option === sort }}
              style={[styles.sort, option === sort && styles.sortOn]}
            >
              <Text style={[styles.sortText, option === sort && styles.sortTextOn]}>
                {SORT_LABELS[option]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Pending resource={first} missing="Nothing carries this tag." />
      {result && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {items.map((branch) => (
            <StoryCard
              key={branch.id}
              branch={branch}
              onPress={() => onOpenNode(branch.headNode.id)}
            />
          ))}
          {next && (
            <Pressable onPress={loadMore} accessibilityRole="button" style={styles.moreCard}>
              {loadingMore ? (
                <ActivityIndicator color={colors.gold} />
              ) : (
                <Text style={styles.moreText}>More storylines →</Text>
              )}
            </Pressable>
          )}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: {
    paddingHorizontal: 20,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 24,
    color: colors.ink,
  },
  count: {
    marginTop: 3,
    fontSize: 13,
    color: colors.mute,
  },
  sorts: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 12,
    marginBottom: 14,
  },
  sort: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 999,
  },
  sortOn: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(255, 207, 122, 0.1)',
  },
  sortText: {
    fontSize: 12,
    color: colors.mute,
  },
  sortTextOn: {
    color: colors.gold,
  },
  strip: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 12,
  },
  card: {
    width: 252,
    padding: 16,
    borderTopWidth: 2,
    borderRadius: 14,
    backgroundColor: colors.glass,
  },
  realm: {
    marginTop: 3,
    fontSize: 11,
    letterSpacing: 0.4,
  },
  headline: {
    marginTop: 9,
    fontFamily: fonts.serif,
    fontSize: 17,
    lineHeight: 22,
    color: colors.ink,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  live: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#5bd6a0',
  },
  date: {
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  stats: {
    marginTop: 'auto',
    paddingTop: 14,
    gap: 18,
  },
  moreCard: {
    width: 150,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 14,
  },
  moreText: {
    fontSize: 14,
    color: colors.gold,
  },
});
