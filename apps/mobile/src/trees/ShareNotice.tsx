import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PlainButton } from '../forms';
import { colors } from '../theme';
import { acceptingShows, AnswerInvitation } from './sharing';
import { useTrees } from './TreesProvider';

/**
 * Tells the reader, once, that somebody shared a tree with them or invited
 * them to one. It goes when they open the tree, look at the list of shared
 * trees, answer, or close it.
 */
export function ShareNotice({
  top,
  onShow,
  onList,
}: {
  /** Where the header ends. */
  top: number;
  /** Puts a tree on screen. */
  onShow: (id: string) => void;
  /** Opens the list of shared trees. */
  onList: () => void;
}) {
  const { shared, invitations, markSeen } = useTrees();
  const trees = (shared ?? []).filter((each) => each.isNew);
  const invited = invitations.filter((each) => each.isNew);
  const news = [...invited, ...trees];
  if (news.length === 0) return null;
  const [invitation] = invited;
  const [tree] = trees;

  return (
    <View style={[styles.notice, { top: top + 10 }]}>
      {/* The words alone, so that a screen reader reads out the news and not the buttons. */}
      <View accessibilityLiveRegion="polite" style={styles.words}>
        {news.length > 1 ? (
          <Text style={styles.text}>
            <Text style={styles.strong}>{news.length} trees</Text> were shared with you.
          </Text>
        ) : invitation ? (
          <>
            <Text style={styles.text}>
              <Text style={styles.strong}>@{invitation.ownerHandle}</Text> invites you to read{' '}
              <Text style={styles.strong}>{invitation.title}</Text>.
            </Text>
            <Text style={styles.text}>{acceptingShows(invitation)}</Text>
          </>
        ) : (
          <Text style={styles.text}>
            <Text style={styles.strong}>@{tree.ownerHandle}</Text> shared{' '}
            <Text style={styles.strong}>{tree.title}</Text> with you.
          </Text>
        )}
      </View>
      {news.length > 1 ? (
        <PlainButton label="See them" onPress={onList} style={styles.button} />
      ) : invitation ? (
        <AnswerInvitation invitation={invitation} onAccepted={() => onShow(invitation.id)} />
      ) : (
        <PlainButton label="Open it" onPress={() => onShow(tree.id)} style={styles.button} />
      )}
      <Pressable
        onPress={() => markSeen(news.map((each) => each.id))}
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
  words: {
    gap: 4,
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
