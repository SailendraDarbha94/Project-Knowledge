import {
  REALMS,
  SEARCH_LIMITS,
  markTerms,
  searchTerms,
  type BranchRef,
  type SearchResults,
} from '@yggdrasil/shared';
import type { Focus } from '@yggdrasil/tree';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { search } from '../api';
import { formatDay } from '../format';
import { Group, GroupLabel, Lead, PlainButton, Screen } from '../forms';
import { describeError } from '../panels/ui';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';

/**
 * In the browser preview a field that is typed in gets the browser's own ring,
 * square inside the rounded box. A phone draws none, and does not know the style.
 */
const WEB_ONLY = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

/** How long typing has to pause before the API is asked. Longer than on the website: a thumb is slower than ten fingers. */
const PAUSE_MS = 220;

/**
 * Something that was found, as the app opens it. `branch` is the storyline it
 * is, or is in: the tree that shows it has to be the one on screen.
 */
export interface Found {
  focus: Focus;
  branch: Pick<BranchRef, 'slug' | 'realm'> | null;
}

/** A text with the words that were looked for set apart. */
function Marked({ text, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {markTerms(text, terms).map((part, i) => (
        <Text key={i} style={part.hit && styles.mark}>
          {part.text}
        </Text>
      ))}
    </>
  );
}

/** One thing that was found. Read out whole, and pressed anywhere. */
function Row({
  label,
  mark,
  onPress,
  children,
}: {
  /** What a screen reader says of it. */
  label: string;
  /** What stands before it: a dot in the storyline's colour, or the sign of a tag. */
  mark: ReactNode;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowMark}>{mark}</View>
      <View style={styles.rowText}>{children}</View>
    </Pressable>
  );
}

const Dot = ({ color }: { color: string }) => (
  <View style={[styles.dot, { backgroundColor: color }]} />
);

const STATUS_WORDS = { active: null, concluded: 'concluded', merged: 'merged thread' } as const;

function Results({
  results,
  onOpen,
}: {
  results: SearchResults;
  onOpen: (found: Found) => void;
}) {
  const { terms } = results;
  return (
    <>
      {results.branches.length > 0 && (
        <View style={styles.section}>
          <GroupLabel>Storylines</GroupLabel>
          <Group>
            {results.branches.map((branch) => {
              const detail = [
                branch.realm ? REALMS[branch.realm].name : null,
                `${branch.nodeCount} ${branch.nodeCount === 1 ? 'entry' : 'entries'}`,
                STATUS_WORDS[branch.status],
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <Row
                  key={branch.id}
                  label={`${branch.title}, storyline, ${detail}`}
                  mark={<Dot color={branch.color} />}
                  onPress={() => onOpen({ focus: { kind: 'branch', slug: branch.slug }, branch })}
                >
                  <Text style={styles.title}>
                    <Marked text={branch.title} terms={terms} />
                  </Text>
                  <Text style={styles.detail}>{detail}</Text>
                </Row>
              );
            })}
          </Group>
        </View>
      )}
      {results.tags.length > 0 && (
        <View style={styles.section}>
          <GroupLabel>Roots</GroupLabel>
          <Group>
            {results.tags.map((tag) => {
              const detail = `A tag on ${tag.branchCount} ${tag.branchCount === 1 ? 'storyline' : 'storylines'}`;
              return (
                <Row
                  key={tag.slug}
                  label={`${tag.name}. ${detail}`}
                  mark={<Text style={styles.hash}>#</Text>}
                  onPress={() => onOpen({ focus: { kind: 'tag', slug: tag.slug }, branch: null })}
                >
                  <Text style={styles.title}>
                    <Marked text={tag.name} terms={terms} />
                  </Text>
                  <Text style={styles.detail}>{detail}</Text>
                </Row>
              );
            })}
          </Group>
        </View>
      )}
      {results.nodes.length > 0 && (
        <View style={styles.section}>
          <GroupLabel>Entries</GroupLabel>
          <Group>
            {results.nodes.map((node) => {
              const detail = `${node.branch.title} · ${formatDay(node.occurredOn)}`;
              return (
                <Row
                  key={node.id}
                  label={`${node.headline}. ${detail}`}
                  mark={<Dot color={node.branch.color} />}
                  onPress={() =>
                    onOpen({
                      // With its storyline: the tree draws only each storyline's newest
                      // entries, and an older one is looked at as its thread.
                      focus: { kind: 'node', id: node.id, slug: node.branch.slug },
                      branch: node.branch,
                    })
                  }
                >
                  <Text style={styles.title}>
                    <Marked text={node.headline} terms={terms} />
                  </Text>
                  {node.excerpt && (
                    <Text style={styles.quote} numberOfLines={3}>
                      <Marked text={node.excerpt} terms={terms} />
                    </Text>
                  )}
                  <Text style={styles.detail}>{detail}</Text>
                </Row>
              );
            })}
          </Group>
          {results.nodeCount > results.nodes.length && (
            <Text style={styles.detail}>
              The best {results.nodes.length} of {results.nodeCount} entries. Add a word to narrow
              it down.
            </Text>
          )}
        </View>
      )}
    </>
  );
}

/**
 * Search: a field, and under it the storylines, tags and entries that say
 * what was typed. Picking one closes the screen and opens it on the tree,
 * which is what sends the camera there.
 */
export function SearchScreen({
  query,
  onQuery,
  onOpen,
  onClose,
}: {
  /** What was typed. Kept by whoever opens the screen, so it is still there the next time. */
  query: string;
  onQuery: (query: string) => void;
  onOpen: (found: Found) => void;
  onClose: () => void;
}) {
  const typed =
    query.trim().length >= SEARCH_LIMITS.queryMin && searchTerms(query).length > 0
      ? query.trim().toLowerCase()
      : null;
  // What is asked for follows what is typed once the typing pauses. What was
  // typed when the screen opened is asked for at once.
  const [asking, setAsking] = useState(typed);
  useEffect(() => {
    if (typed === null) return setAsking(null);
    const timer = setTimeout(() => setAsking(typed), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const resource = useResource(asking && `search:${asking}`, () => search(asking!));
  // The last answer stays while the next one is on its way, so the list does not blink at every letter.
  const last = useRef<SearchResults | null>(null);
  if (resource.data) last.current = resource.data;
  if (typed === null) last.current = null;
  const results = typed === null ? null : (resource.data ?? last.current);
  const waiting = typed !== null && (typed !== asking || resource.loading);
  const count = results
    ? results.branches.length + results.tags.length + results.nodes.length
    : 0;

  return (
    <Screen title="Search" onClose={onClose}>
      <View style={styles.field}>
        <TextInput
          accessibilityLabel="Search storylines, tags and entries"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          maxLength={SEARCH_LIMITS.queryChars}
          placeholder="A person, a place, a topic…"
          placeholderTextColor={colors.mute}
          selectionColor={colors.gold}
          // What was looked for last time is replaced by typing.
          selectTextOnFocus
          value={query}
          onChangeText={onQuery}
          style={[styles.input, WEB_ONLY]}
        />
        {waiting ? (
          <ActivityIndicator color={colors.gold} style={styles.busy} />
        ) : (
          query !== '' && (
            <Pressable
              onPress={() => onQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear"
              style={styles.clear}
            >
              <Text style={styles.clearMark}>×</Text>
            </Pressable>
          )
        )}
      </View>

      {typed === null ? (
        <Lead>
          Looks through every public storyline, its tags and its entries. Pick a result and the
          tree turns to it.
        </Lead>
      ) : resource.error && !waiting ? (
        <View style={styles.section} accessibilityRole="alert">
          <Lead>{describeError(resource.error)}</Lead>
          <View style={styles.again}>
            <PlainButton label="Try again" onPress={resource.retry} />
          </View>
        </View>
      ) : results && count === 0 && !waiting ? (
        <Lead>Nothing found for “{query.trim()}”. Try fewer words, or another spelling.</Lead>
      ) : (
        results && (
          <View style={[styles.results, waiting && styles.resultsWaiting]}>
            <Results results={results} onOpen={onOpen} />
          </View>
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.glass,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    // Smaller than 16 and an iPhone's browser zooms the page when the field is touched.
    fontSize: 17,
    color: colors.ink,
  },
  busy: {
    marginRight: 14,
  },
  clear: {
    width: 28,
    height: 28,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.glass,
  },
  clearMark: {
    fontSize: 19,
    lineHeight: 21,
    color: colors.mute,
  },
  results: {
    gap: 18,
  },
  // The answer on screen is to what was typed a moment ago.
  resultsWaiting: {
    opacity: 0.55,
  },
  section: {
    gap: 8,
  },
  again: {
    flexDirection: 'row',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  // As tall as the first line of the title, so the dot sits beside it.
  rowMark: {
    width: 10,
    height: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 3,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  hash: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.gold,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 16.5,
    lineHeight: 21,
    color: colors.ink,
  },
  quote: {
    fontSize: 13.5,
    lineHeight: 19,
    color: '#c3cadb',
  },
  detail: {
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.mute,
  },
  mark: {
    backgroundColor: 'rgba(255, 207, 122, 0.2)',
    color: '#ffe7b8',
  },
});
