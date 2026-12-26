import {
  sourceNames,
  type BranchRecap,
  type BranchStatus,
  type RecapStatement,
} from '@yggdrasil/shared';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { apiUrl } from '../api';
import { formatDay } from '../format';
import { openLink } from '../panels/entry';
import { SheetButton } from '../panels/ui';
import { colors, fonts } from '../theme';
import { RecapError, catchUp } from './catchUp';

/**
 * The recaps a reader has open, by storyline. Opening an entry from a recap
 * puts the entry's panel in place of the storyline's; coming back, the recap
 * is still there.
 */
const open = new Map<string, BranchRecap>();

type State =
  | { status: 'closed' }
  | { status: 'writing' }
  | { status: 'ready'; recap: BranchRecap }
  | { status: 'failed'; message: string };

/** One or two sentences, and under them the entries they rest on and where those say it comes from. */
function Statement({
  statement,
  color,
  onOpenNode,
}: {
  statement: RecapStatement;
  color: string;
  onOpenNode: (id: string) => void;
}) {
  const names = sourceNames(statement.sources);
  return (
    <View>
      <Text style={styles.text}>{statement.text}</Text>
      <View style={styles.backing}>
        {statement.entries.map((entry) => (
          <Pressable
            key={entry.id}
            onPress={() => onOpenNode(entry.id)}
            hitSlop={6}
            accessibilityRole="link"
            accessibilityLabel={`Entry of ${formatDay(entry.occurredOn)}: ${entry.headline}`}
          >
            <Text style={[styles.entry, { color }]}>{formatDay(entry.occurredOn)}</Text>
          </Pressable>
        ))}
        {statement.sources.map((url, index) => (
          <Pressable
            key={url}
            onPress={() => openLink(url)}
            hitSlop={6}
            accessibilityRole="link"
            accessibilityLabel={`Source: ${names[index]}`}
          >
            <Text style={styles.source}>{names[index]} ↗</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/**
 * "Catch me up" on a storyline's panel: one tap for a short recap of the
 * whole storyline, each statement with its entries and sources. Renders the
 * button and, once asked for, the recap across the panel under it.
 */
export function CatchMeUp({
  slug,
  status,
  entries,
  color,
  onOpenNode,
}: {
  slug: string;
  status: BranchStatus;
  /** How many entries the storyline has, for saying what is being read. */
  entries: number;
  /** The storyline's colour. */
  color: string;
  onOpenNode: (id: string) => void;
}) {
  const kept = open.get(slug);
  const [state, setState] = useState<State>(
    kept ? { status: 'ready', recap: kept } : { status: 'closed' },
  );
  /** Set when the reader closes the recap or leaves, so that an answer still on its way is dropped. */
  const asking = useRef<{ stopped: boolean } | null>(null);

  useEffect(
    () => () => {
      if (asking.current) asking.current.stopped = true;
    },
    [],
  );

  const ask = async () => {
    const request = { stopped: false };
    asking.current = request;
    setState({ status: 'writing' });
    try {
      const recap = await catchUp(apiUrl(), slug, () => request.stopped);
      if (recap === null) return;
      open.set(slug, recap);
      setState({ status: 'ready', recap });
    } catch (error) {
      if (request.stopped) return;
      setState({
        status: 'failed',
        message: error instanceof RecapError ? error.message : 'Something went wrong. Try again.',
      });
    }
  };

  const close = () => {
    if (asking.current) asking.current.stopped = true;
    open.delete(slug);
    setState({ status: 'closed' });
  };

  const recap = state.status === 'ready' ? state.recap : null;

  return (
    <>
      <SheetButton
        label={state.status === 'closed' ? '✦ Catch me up' : 'Hide the recap'}
        on={state.status !== 'closed'}
        onPress={() => (state.status === 'closed' ? void ask() : close())}
      />
      {state.status !== 'closed' && (
        <View
          style={[styles.recap, { borderLeftColor: color }]}
          accessibilityLabel="Catch me up"
          accessibilityLiveRegion="polite"
        >
          {state.status === 'writing' && (
            <View style={styles.writing}>
              <ActivityIndicator color={color} />
              <Text style={styles.note}>
                Reading {entries} entries and writing a recap. The first time, this takes a little
                while.
              </Text>
            </View>
          )}
          {state.status === 'failed' && (
            <>
              <Text style={[styles.note, styles.failed]}>{state.message}</Text>
              <Pressable onPress={() => void ask()} hitSlop={8} accessibilityRole="button">
                <Text style={styles.again}>Try again</Text>
              </Pressable>
            </>
          )}
          {recap && (
            <>
              <Text style={[styles.heading, { color }]}>
                {status === 'active' ? 'Where things stand' : 'How it ended'}
              </Text>
              <Statement statement={recap.now} color={color} onOpenNode={onOpenNode} />
              <Text style={[styles.heading, styles.headingNext, { color }]}>How it got here</Text>
              <View style={styles.story}>
                {recap.story.map((statement, index) => (
                  <Statement
                    key={index}
                    statement={statement}
                    color={color}
                    onOpenNode={onOpenNode}
                  />
                ))}
              </View>
              <Text style={[styles.note, styles.about]}>
                Written by AI from{' '}
                {recap.entriesRead < recap.entriesTotal
                  ? `the newest ${recap.entriesRead} of this storyline’s ${recap.entriesTotal} entries`
                  : `this storyline’s ${recap.entriesRead} entries`}
                , up to {formatDay(recap.through)}. It can get things wrong: each date opens the
                entry a statement rests on, and each name the source behind it.
              </Text>
            </>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  recap: {
    // Across the panel, under the row of buttons it sits in.
    width: '100%',
    marginTop: 4,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderLeftWidth: 2,
    borderRadius: 10,
    backgroundColor: colors.glass,
  },
  heading: {
    marginBottom: 5,
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  headingNext: {
    marginTop: 16,
  },
  story: {
    gap: 13,
  },
  text: {
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 22.5,
    color: colors.ink,
  },
  backing: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 6,
    marginTop: 6,
  },
  entry: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  source: {
    fontSize: 12.5,
    color: colors.mute,
    textDecorationLine: 'underline',
  },
  writing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  note: {
    flexShrink: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.mute,
  },
  failed: {
    color: colors.danger,
  },
  again: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.gold,
  },
  about: {
    marginTop: 16,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
});
