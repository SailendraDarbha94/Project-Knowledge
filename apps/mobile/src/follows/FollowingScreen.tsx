import {
  DIGEST_FREQUENCIES,
  DIGEST_HOUR,
  FOLLOW_LIMITS,
  hasGrown,
  type DigestFrequency,
  type FollowedStoryline,
  type FollowList,
  type Growth,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { SignInForm } from '../account/AccountScreen';
import { formatDay } from '../format';
import { Actions, Choice, Group, Lead, Note, PlainButton, Screen, useTask } from '../forms';
import { colors } from '../theme';
import { grownAmong, useFollows } from './FollowsProvider';
import { entriesWord, formatDue, pointsWord } from './words';

const FREQUENCIES: readonly { value: DigestFrequency; label: string }[] = DIGEST_FREQUENCIES.map(
  (value) => ({ value, label: { off: 'Off', daily: 'Daily', weekly: 'Weekly' }[value] }),
);

/** One followed storyline, with what was added to it since the reader last looked. */
function Followed({
  item,
  growth,
  busy,
  onOpen,
  onOpenNode,
  onUnfollow,
}: {
  item: FollowedStoryline;
  growth: Growth | null;
  busy: boolean;
  onOpen: () => void;
  onOpenNode: (id: string) => void;
  onUnfollow: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.head}>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title}${growth ? ', new' : ''}`}
          style={styles.name}
        >
          <View style={[styles.dot, { backgroundColor: item.color }]} />
          <Text style={styles.title}>
            {item.title}
            {growth && <Text style={styles.fresh}>{'  '}New</Text>}
          </Text>
        </Pressable>
        <PlainButton
          quiet
          label="Unfollow"
          accessibilityLabel={`Unfollow ${item.title}`}
          disabled={busy}
          onPress={onUnfollow}
        />
      </View>
      {growth ? (
        <View style={styles.grew}>
          {growth.newEntries.map((node) => (
            <Pressable key={node.id} onPress={() => onOpenNode(node.id)} accessibilityRole="button">
              <Text style={styles.entry}>{node.headline}</Text>
              <Text style={styles.detail}>New entry · {formatDay(node.occurredOn)}</Text>
            </Pressable>
          ))}
          {growth.grownEntries.map(({ node, newPoints }) => (
            <Pressable key={node.id} onPress={() => onOpenNode(node.id)} accessibilityRole="button">
              <Text style={styles.entry}>{node.headline}</Text>
              <Text style={styles.detail}>
                {pointsWord(newPoints)} · {formatDay(node.occurredOn)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={styles.detail}>
          Latest: {item.headNode.headline} · {formatDay(item.headNode.occurredOn)}
        </Text>
      )}
      <Text style={styles.detail}>
        {entriesWord(item.nodeCount)} · followed since {formatDay(item.followedAt)}
      </Text>
    </View>
  );
}

/** How often what grew is emailed, and what stands in the way of it arriving. */
function Digest({ follows }: { follows: FollowList }) {
  const { account } = useAccount();
  const { chooseDigest } = useFollows();
  const task = useTask();
  const { frequency, timeZone, nextAt } = follows.digest;
  const confirmed = account.status === 'signedIn' && account.emailVerified;
  const due = nextAt ? new Date(nextAt) : null;
  // Chosen on a device that keeps another clock: its morning is not this one's. Told by
  // the hour and not by the zone's name, of which one place can have two.
  const elsewhere = due !== null && (due.getHours() !== DIGEST_HOUR || due.getMinutes() !== 0);

  return (
    <>
      <Text style={styles.heading} accessibilityRole="header">
        Email digest
      </Text>
      <Lead>
        What grew on these storylines, in one email at {DIGEST_HOUR}:00 in the morning by this
        phone’s clock: every day, or on Mondays for the week before. Nothing is sent when nothing
        grew.
      </Lead>
      <Choice
        options={FREQUENCIES}
        value={frequency}
        disabled={task.busy}
        onChange={(next) => {
          if (next !== frequency) void task.run(() => chooseDigest(next));
        }}
      />
      <Note message={task.message} />
      {frequency !== 'off' && !follows.mail && (
        <Lead>
          This copy of Yggdrasil has no mail server set up yet, so nothing is sent. Your choice is
          kept for when it has one.
        </Lead>
      )}
      {frequency !== 'off' && follows.mail && !confirmed && (
        <Lead>
          Digests go only to a confirmed address. Open your account to have the confirmation email
          sent again.
        </Lead>
      )}
      {frequency !== 'off' && follows.mail && confirmed && due && (
        <Lead>The next one is due on {formatDue(due)}, if something has grown by then.</Lead>
      )}
      {elsewhere && (
        <>
          <Lead>
            It was chosen on a device that keeps another clock, so it goes by the morning in{' '}
            {timeZone}.
          </Lead>
          <Actions>
            <PlainButton
              quiet
              label="Go by this phone’s clock"
              disabled={task.busy}
              onPress={() => void task.run(() => chooseDigest(frequency))}
            />
          </Actions>
        </>
      )}
    </>
  );
}

function List({
  follows,
  onOpen,
  onOpenNode,
}: {
  follows: FollowList;
  onOpen: (slug: string) => void;
  onOpenNode: (id: string) => void;
}) {
  const { unfollow, markSeen } = useFollows();
  const task = useTask();
  /**
   * What had grown when the reader came. Looking at this screen is being
   * told, so it is remembered as seen at once, and stays marked here for the visit.
   */
  const [grew, setGrew] = useState<Record<string, Growth>>({});
  useEffect(() => {
    const grown = grownAmong(follows);
    if (grown.length === 0) return;
    setGrew((shown) => ({
      ...shown,
      ...Object.fromEntries(
        grown.map(({ slug, newEntries, grownEntries }) => [slug, { newEntries, grownEntries }]),
      ),
    }));
    markSeen(grown.map((item) => item.slug));
  }, [follows, markSeen]);
  const growthOf = (item: FollowedStoryline) => (hasGrown(item) ? item : (grew[item.slug] ?? null));

  if (follows.items.length === 0) {
    return (
      <Lead>
        You follow no storyline yet. Open one on the tree and press Follow: it is listed here, and
        you are told when it grows.
      </Lead>
    );
  }
  return (
    <>
      <Lead>
        {follows.items.length} of the {FOLLOW_LIMITS.storylines} storylines an account can follow.
        The ones that grew since you last looked come first.
      </Lead>
      <Note message={task.message} />
      <Group>
        {follows.items.map((item) => (
          <Followed
            key={item.slug}
            item={item}
            growth={growthOf(item)}
            busy={task.busy}
            onOpen={() => onOpen(item.slug)}
            onOpenNode={onOpenNode}
            onUnfollow={() => void task.run(() => unfollow(item.slug))}
          />
        ))}
      </Group>
      <Digest follows={follows} />
    </>
  );
}

/**
 * The storylines the signed-in reader follows, what grew on each, and the
 * choice of an email about it: the same list as the website's Following page.
 */
export function FollowingScreen({
  onOpen,
  onOpenNode,
  onClose,
}: {
  /** Opens a storyline on the tree. */
  onOpen: (slug: string) => void;
  /** Opens one entry. */
  onOpenNode: (id: string) => void;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const { follows, failed, reload } = useFollows();

  return (
    <Screen title="Following" onClose={onClose}>
      {account.status === 'unconfigured' ? (
        <Lead>This copy of the app has no sign-in set up, so nothing can be followed here.</Lead>
      ) : account.status === 'loading' ? (
        <Lead>Loading…</Lead>
      ) : account.status === 'signedOut' ? (
        <SignInForm lead="Follow a storyline and you are told when it grows: here, and by email if you like. Sign in to see the ones you follow." />
      ) : follows ? (
        <List follows={follows} onOpen={onOpen} onOpenNode={onOpenNode} />
      ) : failed ? (
        <>
          <Note message={{ kind: 'error', text: 'What you follow could not be fetched.' }} />
          <Actions>
            <PlainButton label="Try again" onPress={reload} />
          </Actions>
        </>
      ) : (
        <Lead>Loading…</Lead>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  name: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 36,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  title: {
    flex: 1,
    fontSize: 16,
    color: colors.ink,
  },
  fresh: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.gold,
  },
  grew: {
    gap: 9,
    paddingLeft: 18,
  },
  entry: {
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.ink,
    textDecorationLine: 'underline',
    textDecorationColor: 'rgba(255, 207, 122, 0.4)',
  },
  detail: {
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.mute,
  },
  heading: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
});
