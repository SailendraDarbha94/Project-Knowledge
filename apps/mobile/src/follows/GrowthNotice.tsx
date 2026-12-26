import { growthWords } from '@yggdrasil/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PlainButton } from '../forms';
import { colors } from '../theme';
import { useTrees } from '../trees/TreesProvider';
import { grownAmong, useFollows } from './FollowsProvider';

/**
 * Tells the reader, once, that storylines they follow have grown. It goes
 * when they open the storyline, look at the list of what they follow, or
 * close it.
 */
export function GrowthNotice({
  top,
  onOpen,
  onList,
}: {
  /** Where the header ends. */
  top: number;
  /** Opens a storyline. */
  onOpen: (slug: string) => void;
  /** Opens the list of what they follow. */
  onList: () => void;
}) {
  const { follows, markSeen } = useFollows();
  const { shared, invitations } = useTrees();
  const grown = grownAmong(follows);
  // One card at a time, in the same place: a tree somebody shared comes first.
  const sharing = [...invitations, ...(shared ?? [])].some((each) => each.isNew);
  if (grown.length === 0 || sharing) return null;
  const [first] = grown;

  return (
    <View style={[styles.notice, { top: top + 10 }]}>
      {/* The words alone, so that a screen reader reads out the news and not the buttons. */}
      <View accessibilityLiveRegion="polite">
        {grown.length > 1 ? (
          <Text style={styles.text}>
            <Text style={styles.strong}>{grown.length} storylines</Text> you follow have grown.
          </Text>
        ) : (
          <Text style={styles.text}>
            <Text style={styles.strong}>{first.title}</Text> has grown: {growthWords(first)}.
          </Text>
        )}
      </View>
      {grown.length > 1 ? (
        <PlainButton label="See what grew" onPress={onList} style={styles.button} />
      ) : (
        <PlainButton label="Open it" onPress={() => onOpen(first.slug)} style={styles.button} />
      )}
      <Pressable
        onPress={() => markSeen(grown.map((each) => each.slug))}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={styles.close}
      >
        <Text style={styles.closeMark}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    position: 'absolute',
    left: 14,
    right: 14,
    gap: 10,
    padding: 14,
    paddingRight: 44,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.4)',
    borderRadius: 16,
    backgroundColor: 'rgba(9, 12, 25, 0.96)',
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.mute,
  },
  strong: {
    color: colors.ink,
  },
  button: {
    alignSelf: 'flex-start',
  },
  close: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeMark: {
    fontSize: 20,
    color: colors.mute,
  },
});
