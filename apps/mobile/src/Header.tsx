import { REALMS, type RealmSlug, type TreeSnapshot } from '@yggdrasil/shared';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from './account/AccountProvider';
import { grownAmong, useFollows } from './follows/FollowsProvider';
import { colors, fonts } from './theme';
import { useTrees } from './trees/TreesProvider';

/** Readers are told what they are looking at for as long as any of it is unchecked. */
function noticeFor(tree: TreeSnapshot): string | null {
  if (tree.provenance.includes('demo')) return 'Demo data · not verified';
  if (tree.provenance.includes('ai_draft')) {
    return tree.provenance.includes('reviewed')
      ? 'Partly reviewed · the rest is AI-drafted'
      : 'AI-drafted · not yet reviewed by people';
  }
  return null;
}

/** The way into the account: "Sign in", or the person's handle once they have. */
function AccountButton({ onPress }: { onPress: () => void }) {
  const { account } = useAccount();
  // Until the phone knows whether someone is signed in, hold the space without claiming either answer.
  if (account.status === 'loading') return <View style={[styles.account, styles.accountPending]} />;

  const signedIn = account.status === 'signedIn';
  const attention = !signedIn
    ? null
    : account.me?.suspension
      ? 'account suspended'
      : account.emailVerified
        ? null
        : 'email not confirmed';
  const label = signedIn ? (account.me ? `@${account.me.handle}` : 'Account') : 'Sign in';
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={attention ? `${label} (${attention})` : label}
      style={styles.account}
    >
      {attention && <View style={styles.accountDot} />}
      <Text style={styles.accountText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The way into search. A magnifying glass drawn from two shapes: the app ships no icons. */
function SearchButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Search"
      style={styles.search}
    >
      <View style={styles.glass}>
        <View style={styles.glassRing} />
        <View style={styles.glassHandle} />
      </View>
    </Pressable>
  );
}

/**
 * The name of the app, what the content is, the ways into search and the
 * account, and the trees to choose from: "Now", which draws on every realm,
 * one tree per realm, the reader's own, and the ones people published.
 * Somebody who follows storylines finds the list of them here too.
 */
export function Header({
  tree,
  share,
  onRealm,
  onSearch,
  onAccount,
  onTrees,
  onCommunity,
  onFollowing,
  onLayout,
}: {
  tree: TreeSnapshot | undefined;
  /** The button that shares the view on screen. */
  share?: ReactNode;
  onRealm: (realm: RealmSlug | null) => void;
  onSearch: () => void;
  onAccount: () => void;
  /** Opens the reader's own trees. */
  onTrees: () => void;
  /** Opens the trees that people published. */
  onCommunity: () => void;
  /** Opens the storylines the reader follows. */
  onFollowing: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const { shared, invitations } = useTrees();
  // An invitation counts until it is answered, a shared tree until it has been seen.
  const waiting = invitations.length + (shared ?? []).filter((each) => each.isNew).length;
  const { follows } = useFollows();
  const notice = tree ? noticeFor(tree) : null;

  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]} onLayout={onLayout}>
      <View style={styles.top}>
        <Pressable onPress={() => onRealm(null)} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.wordmark}>Yggdrasil</Text>
        </Pressable>
        <View style={styles.buttons}>
          <SearchButton onPress={onSearch} />
          {share}
          <AccountButton onPress={onAccount} />
        </View>
      </View>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {tree && tree.realms.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.realms}
          accessibilityRole="tablist"
        >
          <RealmTab
            name="Now"
            selected={tree.realm === null && !tree.personal}
            onPress={() => onRealm(null)}
          />
          {tree.realms.map((realm) => (
            <RealmTab
              key={realm.slug}
              name={realm.name}
              color={REALMS[realm.slug].color}
              selected={tree.realm === realm.slug}
              onPress={() => onRealm(realm.slug)}
            />
          ))}
          {/* Nobody can have a tree of their own in a copy of the app with no sign-in. */}
          {account.status !== 'unconfigured' && (
            <RealmTab
              name="My trees"
              count={waiting}
              selected={tree.personal?.published === false}
              onPress={onTrees}
            />
          )}
          <RealmTab
            name="Community"
            selected={tree.personal?.published === true}
            onPress={onCommunity}
          />
          {/* A list, not a tree: it is never the one on screen. */}
          {follows && follows.items.length > 0 && (
            <RealmTab
              name="Following"
              count={grownAmong(follows).length}
              selected={false}
              onPress={onFollowing}
            />
          )}
        </ScrollView>
      )}
    </View>
  );
}

function RealmTab({
  name,
  count = 0,
  color = colors.gold,
  selected,
  onPress,
}: {
  name: string;
  /** How many things wait to be seen there. */
  count?: number;
  color?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={count > 0 ? `${name}, ${count} new` : name}
      accessibilityState={{ selected }}
      hitSlop={4}
      style={[styles.tab, selected && { borderColor: color, backgroundColor: 'rgba(255, 255, 255, 0.06)' }]}
    >
      <View style={[styles.tabDot, { backgroundColor: color }]} />
      <Text style={[styles.tabText, selected && styles.tabTextOn]}>{name}</Text>
      {count > 0 && (
        <View style={styles.count}>
          <Text style={styles.countText}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingBottom: 8,
    // The tree passes behind when the reader zooms in; the words stay readable.
    backgroundColor: 'rgba(2, 3, 10, 0.6)',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
  },
  wordmark: {
    fontFamily: fonts.serif,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: 2.4,
    textTransform: 'uppercase',
    color: colors.gold,
  },
  // A line of its own: beside the wordmark it had to share the row with a handle of any length.
  notice: {
    marginTop: 3,
    paddingHorizontal: 16,
    fontSize: 10.5,
    letterSpacing: 0.3,
    color: colors.mute,
  },
  buttons: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  search: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 15,
    backgroundColor: 'rgba(2, 3, 10, 0.5)',
  },
  glass: {
    width: 14,
    height: 14,
  },
  glassRing: {
    width: 10.5,
    height: 10.5,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 6,
  },
  // From the ring's lower right edge outward.
  glassHandle: {
    position: 'absolute',
    left: 8.2,
    top: 10.2,
    width: 5.5,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: colors.ink,
    transform: [{ rotate: '45deg' }],
  },
  account: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 170,
    minHeight: 30,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
    backgroundColor: 'rgba(2, 3, 10, 0.5)',
  },
  accountPending: {
    width: 70,
    opacity: 0.4,
  },
  accountDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.danger,
  },
  accountText: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.gold,
  },
  realms: {
    gap: 7,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: 'rgba(2, 3, 10, 0.5)',
  },
  tabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tabText: {
    fontSize: 12.5,
    color: colors.mute,
  },
  tabTextOn: {
    color: colors.ink,
  },
  count: {
    minWidth: 17,
    paddingHorizontal: 5,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  countText: {
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
    textAlign: 'center',
    color: '#1a1305',
  },
});
