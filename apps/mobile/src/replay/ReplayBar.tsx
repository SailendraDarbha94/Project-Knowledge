import type { BranchSummary, NodeSummary } from '@yggdrasil/shared';
import type { Replay, ReplayAction, ReplayDay } from '@yggdrasil/tree';
import { useMemo, useRef, type ComponentRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDay } from '../format';
import { tint } from '../scene/Labels';
import { colors, fonts } from '../theme';

/*
 * The time slider, as on the website (`Replay.tsx` there): a button over the
 * foot of the whole tree, which opens a bar with the day in view, what
 * happened on it, and a slider with one stop for every day on which something
 * on the tree happened. It only says which day to show; the scene does the rest.
 */

/** How many of a day's entries are spelled out. A day seldom has more than one. */
const ENTRIES_SHOWN = 2;

/** The knob's width. A finger needs more, which the strip around the track gives it. */
const KNOB = 22;

/** Opens the replay. It stands just over whatever runs along the foot of the tree. */
export function ReplayButton({ bottom, onPress }: { bottom: number; onPress: () => void }) {
  return (
    <View style={[styles.opener, { bottom }]} pointerEvents="box-none">
      <Pressable
        onPress={onPress}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Replay"
        accessibilityHint="Shows the tree growing, day by day"
        style={styles.open}
      >
        <View style={[styles.triangle, styles.triangleSmall]} />
        <Text style={styles.openText}>Replay</Text>
      </Pressable>
    </View>
  );
}

/**
 * A slider with a stop for each whole number from 0 to `last`. Drawn here
 * because a phone's own slider is a separate thing to install, and this one
 * has to look the same on both kinds of phone and in the browser preview.
 */
function Slider({
  last,
  index,
  text,
  onSeek,
}: {
  last: number;
  index: number;
  /** What the stop in view is called, for a screen reader. */
  text: string;
  onSeek: (index: number) => void;
}) {
  const strip = useRef<ComponentRef<typeof View>>(null);
  /** Where the track is on screen. Touches are reported from the screen's corner. */
  const track = useRef({ left: 0, width: 1 });
  const latest = useRef({ last, onSeek });
  latest.current = { last, onSeek };

  const responder = useMemo(() => {
    const seek = (pageX: number) => {
      const along = (pageX - track.current.left) / track.current.width;
      latest.current.onSeek(Math.round(Math.max(0, Math.min(1, along)) * latest.current.last));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // A drag that strays off the strip is still a drag of the knob, not a turn of the tree behind it.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => seek(event.nativeEvent.pageX),
      onPanResponderMove: (event) => seek(event.nativeEvent.pageX),
    });
  }, []);

  const played = `${(index / last) * 100}%` as const;
  return (
    <View
      ref={strip}
      style={styles.slider}
      onLayout={() =>
        strip.current?.measureInWindow((x, _y, width) => {
          track.current = { left: x + KNOB / 2, width: Math.max(1, width - KNOB) };
        })
      }
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Day"
      accessibilityValue={{ min: 0, max: last, now: index, text }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) =>
        onSeek(index + (event.nativeEvent.actionName === 'increment' ? 1 : -1))
      }
      {...responder.panHandlers}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.played, { width: played }]} />
        <View style={[styles.knob, { left: played }]} />
      </View>
    </View>
  );
}

export function ReplayBar({
  days,
  replay,
  dispatch,
  onOpen,
  onHeight,
}: {
  days: readonly ReplayDay[];
  replay: Replay;
  dispatch: (action: ReplayAction) => void;
  /** The reader tapped one of the day's entries. */
  onOpen: (node: NodeSummary, branch: BranchSummary) => void;
  /** Told how much it covers, so that names on the tree keep out from under it. */
  onHeight: (height: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const last = days.length - 1;
  const { day, entries } = days[replay.index];
  const atEnd = replay.index === last;
  const more = entries.length - ENTRIES_SHOWN;

  return (
    <View
      style={[styles.bar, { bottom: insets.bottom + 10 }]}
      onLayout={(event) => onHeight(Math.round(event.nativeEvent.layout.height))}
    >
      <View style={styles.top}>
        <Pressable
          onPress={() => dispatch({ type: replay.playing ? 'pause' : 'play' })}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={replay.playing ? 'Pause' : atEnd ? 'Play again from the start' : 'Play'}
          style={styles.play}
        >
          {replay.playing ? (
            <View style={styles.pause}>
              <View style={styles.pauseBar} />
              <View style={styles.pauseBar} />
            </View>
          ) : atEnd ? (
            <Text style={styles.again}>↺</Text>
          ) : (
            <View style={styles.triangle} />
          )}
        </Pressable>

        <View style={styles.day}>
          <Text style={styles.date}>{formatDay(day)}</Text>
          {entries.slice(0, ENTRIES_SHOWN).map(({ node, branch }) => (
            <Pressable
              key={node.id}
              onPress={() => onOpen(node, branch)}
              accessibilityRole="link"
              accessibilityLabel={`${branch.title}: ${node.headline}`}
            >
              <Text style={[styles.storyline, { color: tint(branch.color) }]} numberOfLines={1}>
                {branch.title}
              </Text>
              <Text style={styles.headline} numberOfLines={2}>
                {node.headline}
              </Text>
            </Pressable>
          ))}
          {more > 0 && (
            <Text style={styles.more}>
              and {more} more {more === 1 ? 'entry' : 'entries'} that day
            </Text>
          )}
        </View>

        <Pressable
          onPress={() => dispatch({ type: 'close' })}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close the replay"
          style={styles.close}
        >
          <Text style={styles.closeMark}>×</Text>
        </Pressable>
      </View>

      <Slider
        last={last}
        index={replay.index}
        text={formatDay(day)}
        onSeek={(index) => dispatch({ type: 'seek', index })}
      />
      <View style={styles.ends}>
        <Text style={styles.end}>{formatDay(days[0].day)}</Text>
        <Text style={styles.end}>
          Day {replay.index + 1} of {days.length}
        </Text>
        <Text style={styles.end}>{formatDay(days[last].day)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  opener: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  open: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 13,
    paddingRight: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
    backgroundColor: 'rgba(2, 3, 10, 0.6)',
  },
  openText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.gold,
  },
  bar: {
    position: 'absolute',
    left: 10,
    right: 10,
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.28)',
    borderRadius: 18,
    backgroundColor: colors.panel,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  play: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.6)',
    borderRadius: 21,
    backgroundColor: 'rgba(255, 207, 122, 0.12)',
  },
  // A triangle made of one corner of a box with no size.
  triangle: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 12,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.gold,
  },
  triangleSmall: {
    marginLeft: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderLeftWidth: 8,
  },
  pause: {
    flexDirection: 'row',
    gap: 4,
  },
  pauseBar: {
    width: 4,
    height: 14,
    borderRadius: 1,
    backgroundColor: colors.gold,
  },
  again: {
    marginTop: -2,
    fontSize: 22,
    color: colors.gold,
  },
  // Two lines of headline hold the bar's height steady from day to day.
  day: {
    flex: 1,
    minHeight: 76,
    gap: 3,
  },
  date: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: colors.gold,
  },
  storyline: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  headline: {
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 21,
    color: colors.ink,
  },
  more: {
    fontSize: 12,
    color: colors.mute,
  },
  close: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeMark: {
    fontSize: 24,
    lineHeight: 26,
    color: colors.mute,
  },
  slider: {
    height: 36,
    justifyContent: 'center',
    paddingHorizontal: KNOB / 2,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  played: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gold,
  },
  knob: {
    position: 'absolute',
    top: (4 - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    marginLeft: -KNOB / 2,
    borderRadius: KNOB / 2,
    backgroundColor: '#ffe7b8',
  },
  ends: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  end: {
    fontSize: 11,
    color: colors.mute,
  },
});
