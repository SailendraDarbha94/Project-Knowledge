import type { CommunityCard } from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { FootButton, FootButtons, FootText, FootTitle } from '../Foot';
import { Note, Screen, useTask } from '../forms';
import { formatCount, formatDay } from '../format';
import { colors } from '../theme';
import { BlockForm } from '../trees/BlockForm';
import { ReportForm } from '../trees/ReportForm';
import { commentsWord, likesWord } from '../trees/words';
import { Confirmed, useSigned } from './account';
import { fetchLike, reportToModerators, setLike } from './api';
import { CommentsScreen } from './CommentsScreen';

/** Works out the counts anew from what they are. */
export type CountChange = (
  card: CommunityCard,
) => Partial<Pick<CommunityCard, 'likeCount' | 'commentCount'>>;

/** Likes the tree as soon as it is on screen: the reader asked for that before signing in. */
function LikeOnceReady({ like, close }: { like: () => void; close: () => void }) {
  useEffect(() => {
    like();
    close();
    // Only once, when the last thing that was missing is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/**
 * What a published tree is, who made it, and what a reader may do with it.
 * The screens it opens are its own; one is up at a time.
 */
export function PublishedFoot({
  card,
  onCount,
  onBlocked,
}: {
  card: CommunityCard;
  /** Keeps the counts in step with what the reader does. */
  onCount: (change: CountChange) => void;
  /** The reader blocked its author. */
  onBlocked: () => void;
}) {
  const { account } = useAccount();
  const signed = useSigned();
  const task = useTask();
  const [liked, setLiked] = useState(false);
  const [open, setOpen] = useState<'like' | 'comments' | 'report' | 'block' | null>(null);
  const [whole, setWhole] = useState(false);
  const close = () => setOpen(null);

  const who = account.status === 'signedIn' ? account.email : null;
  useEffect(() => {
    setLiked(false);
    if (who === null) return;
    let cancelled = false;
    signed((token) => fetchLike(token, card.id)).then(
      (like) => {
        if (!cancelled) setLiked(like.liked);
      },
      // The button then offers to like it, and liking twice counts once.
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [who, card.id, signed]);

  const like = (wanted: boolean) =>
    void task.run(async () => {
      const now = await signed((token) => setLike(token, card.id, wanted));
      setLiked(now.liked);
      onCount(() => ({ likeCount: now.likeCount }));
    });
  const confirmed = account.status === 'signedIn' && account.emailVerified;
  // In a copy of the app that has no sign-in, a tree can only be read.
  const canTakePart = account.status !== 'unconfigured';
  const own = account.status === 'signedIn' && account.me?.handle === card.authorHandle;
  // A date stays on one line.
  const [published, updated] = [card.publishedAt, card.updatedAt].map((time) =>
    formatDay(time).replace(/ /g, '\u00a0'),
  );

  return (
    <>
      <FootText>
        <FootTitle>{card.title}</FootTitle> ·{' '}
        {own ? 'published by you' : `by @${card.authorHandle}`}, not reviewed · {published}
        {updated !== published ? `, changed ${updated}` : ''}
      </FootText>
      {card.about !== '' && (
        // A long one would cover the tree, so a tap shows the rest of it.
        <Pressable onPress={() => setWhole(!whole)} accessibilityRole="text">
          <Text style={styles.about} numberOfLines={whole ? undefined : 2}>
            {card.about}
          </Text>
        </Pressable>
      )}
      <FootButtons>
        {canTakePart && (
          <FootButton
            label={`${liked ? '♥ Liked' : '♡ Like'} · ${formatCount(card.likeCount)}`}
            accessibilityLabel={`${liked ? 'Take your like back' : 'Like this tree'}, ${likesWord(card.likeCount)}`}
            on={liked}
            disabled={task.busy}
            onPress={() => (confirmed ? like(!liked) : setOpen('like'))}
          />
        )}
        <FootButton
          label={`Comments · ${formatCount(card.commentCount)}`}
          accessibilityLabel={`Comments, ${commentsWord(card.commentCount)}`}
          onPress={() => setOpen('comments')}
        />
        {canTakePart && !own && <FootButton label="Report" onPress={() => setOpen('report')} />}
        {account.status === 'signedIn' && !own && (
          <FootButton label={`Block @${card.authorHandle}`} onPress={() => setOpen('block')} />
        )}
      </FootButtons>
      <Note message={task.message} />

      {open === 'like' && (
        <Screen title="Like this tree" onClose={close}>
          <Confirmed lead={`Sign in to like ${card.title}.`}>
            <LikeOnceReady like={() => like(true)} close={close} />
          </Confirmed>
        </Screen>
      )}
      {open === 'comments' && (
        <CommentsScreen
          card={card}
          onCount={(by) =>
            onCount(({ commentCount }) => ({ commentCount: Math.max(0, commentCount + by) }))
          }
          onClose={close}
        />
      )}
      {open === 'report' && (
        <Screen title="Report this tree" onClose={close}>
          <Confirmed lead="Sign in to report this tree.">
            <ReportForm
              lead={`For something that should not be public: abuse, private information about somebody, or anything unlawful. @${card.authorHandle} is not told.`}
              sent="Thank you. The people who run Yggdrasil will read it and decide."
              send={(reason) => signed((token) => reportToModerators(token, card.id, null, reason))}
              onDone={close}
            />
          </Confirmed>
        </Screen>
      )}
      {open === 'block' && (
        <Screen title={`Block @${card.authorHandle}`} onClose={close}>
          <BlockForm handle={card.authorHandle} onBlocked={onBlocked} onCancel={close} />
        </Screen>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  about: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.ink,
  },
});
