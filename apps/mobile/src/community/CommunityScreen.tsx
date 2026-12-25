import {
  COMMUNITY_SORTS,
  REALMS,
  realmSlugSchema,
  type CommunityCard,
  type CommunitySort,
  type RealmSlug,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Actions, Choice, Lead, Note, Pills, PlainButton, Screen, useTask } from '../forms';
import { formatDay } from '../format';
import { describeError } from '../panels/ui';
import { colors, fonts } from '../theme';
import { commentsWord, likesWord } from '../trees/words';
import { useBlockedHandles } from './account';
import { listCommunity } from './api';

/** The order the published trees are listed in, and the realm they are from. */
export interface Browsing {
  sort: CommunitySort;
  realm: RealmSlug | null;
}

const SORT_LABELS: Record<CommunitySort, string> = { newest: 'Newest', likes: 'Most liked' };

const REALM_OPTIONS: { value: RealmSlug | null; label: string }[] = [
  { value: null, label: 'All' },
  ...realmSlugSchema.options.map((value) => ({ value, label: REALMS[value].name })),
];

/** How many of its storylines a card names. */
const NAMED = 3;

function Card({ card, onPress }: { card: CommunityCard; onPress: () => void }) {
  const rest = card.storylines.length - NAMED;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Show ${card.title} by @${card.authorHandle}`}
      style={[styles.card, { borderTopColor: card.storylines[0]?.color ?? colors.gold }]}
    >
      <Text style={styles.by}>
        By @{card.authorHandle}
        {card.realm ? ` · ${REALMS[card.realm].name}` : ''}
      </Text>
      <Text style={styles.title}>{card.title}</Text>
      {card.about !== '' && (
        <Text style={styles.about} numberOfLines={3}>
          {card.about}
        </Text>
      )}
      <View style={styles.threads}>
        {card.storylines.slice(0, NAMED).map((storyline, index) => (
          <View key={index} style={styles.thread}>
            <View style={[styles.dot, { backgroundColor: storyline.color }]} />
            <Text style={styles.threadText} numberOfLines={1}>
              {storyline.title}
            </Text>
          </View>
        ))}
        {rest > 0 && <Text style={styles.threadText}>and {rest} more</Text>}
      </View>
      <Text style={styles.counts}>
        {likesWord(card.likeCount)} · {commentsWord(card.commentCount)} ·{' '}
        {formatDay(card.publishedAt)}
      </Text>
    </Pressable>
  );
}

function Cards({ sort, realm, onShow }: Browsing & { onShow: (id: string) => void }) {
  const blocked = useBlockedHandles();
  const [cards, setCards] = useState<CommunityCard[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const more = useTask();

  useEffect(() => {
    let cancelled = false;
    setFailed(null);
    listCommunity(sort, realm).then(
      (page) => {
        if (cancelled) return;
        setCards(page.items);
        setCursor(page.nextCursor);
      },
      (error: Error) => {
        if (!cancelled) setFailed(error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sort, realm, attempt]);

  const loadMore = () =>
    void more.run(async () => {
      const page = await listCommunity(sort, realm, cursor);
      setCards((all) => {
        // One that was liked meanwhile may have moved from one page to the next.
        const seen = new Set(all?.map(({ id }) => id));
        return [...(all ?? []), ...page.items.filter(({ id }) => !seen.has(id))];
      });
      setCursor(page.nextCursor);
    });

  if (!cards) {
    if (!failed) return <Lead>Loading…</Lead>;
    return (
      <>
        <Note message={{ kind: 'error', text: describeError(failed) }} />
        <Actions>
          <PlainButton label="Try again" onPress={() => setAttempt((count) => count + 1)} />
        </Actions>
      </>
    );
  }
  const shown = cards.filter((card) => !blocked.has(card.authorHandle));
  if (shown.length === 0 && !cursor) {
    return (
      <Lead>
        {realm
          ? `Nobody has published a tree under ${REALMS[realm].name} yet.`
          : 'Nobody has published a tree yet.'}{' '}
        To be the first, open one of your own under “My trees” and choose Publish.
      </Lead>
    );
  }
  return (
    <>
      {shown.map((card) => (
        <Card key={card.id} card={card} onPress={() => onShow(card.id)} />
      ))}
      <Note message={more.message} />
      {cursor && (
        <Actions>
          <PlainButton
            label={more.busy ? 'One moment…' : 'More trees'}
            disabled={more.busy}
            onPress={loadMore}
          />
        </Actions>
      )}
    </>
  );
}

/** The trees people published: choose one to put it on screen. */
export function CommunityScreen({
  browsing,
  onBrowse,
  onShow,
  onClose,
}: {
  browsing: Browsing;
  onBrowse: (next: Browsing) => void;
  /** Puts a published tree on screen. */
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const { sort, realm } = browsing;
  return (
    <Screen title="Community" onClose={onClose}>
      <Lead>Trees people made and chose to publish. Nobody has reviewed what they wrote.</Lead>
      <Choice
        options={COMMUNITY_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }))}
        value={sort}
        onChange={(next) => onBrowse({ sort: next, realm })}
      />
      <Pills
        options={REALM_OPTIONS}
        value={realm}
        onChange={(next) => onBrowse({ sort, realm: next })}
      />
      <Cards
        key={`${sort}:${realm}`}
        sort={sort}
        realm={realm}
        onShow={(id) => {
          onShow(id);
          onClose();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 16,
    paddingTop: 13,
    paddingBottom: 14,
    borderWidth: 1,
    borderTopWidth: 2,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.glass,
  },
  by: {
    fontSize: 12,
    color: colors.mute,
  },
  title: {
    marginTop: 4,
    fontFamily: fonts.serif,
    fontSize: 20,
    lineHeight: 25,
    color: colors.ink,
  },
  about: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  threads: {
    marginTop: 10,
    gap: 4,
  },
  thread: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  threadText: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mute,
  },
  counts: {
    marginTop: 11,
    fontSize: 12.5,
    color: colors.mute,
  },
});
