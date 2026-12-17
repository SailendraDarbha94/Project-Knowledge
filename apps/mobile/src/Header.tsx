import { REALMS, type RealmSlug, type TreeSnapshot } from '@yggdrasil/shared';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from './theme';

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

/**
 * The name of the app, what the content is, and the trees to choose from:
 * "Now", which draws on every realm, and one tree per realm.
 */
export function Header({
  tree,
  onRealm,
  onLayout,
}: {
  tree: TreeSnapshot | undefined;
  onRealm: (realm: RealmSlug | null) => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const insets = useSafeAreaInsets();
  const notice = tree ? noticeFor(tree) : null;

  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]} onLayout={onLayout}>
      <View style={styles.top}>
        <Pressable onPress={() => onRealm(null)} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.wordmark}>Yggdrasil</Text>
        </Pressable>
        {notice && <Text style={styles.notice}>{notice}</Text>}
      </View>
      {tree && tree.realms.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.realms}
          accessibilityRole="tablist"
        >
          <RealmTab name="Now" selected={tree.realm === null} onPress={() => onRealm(null)} />
          {tree.realms.map((realm) => (
            <RealmTab
              key={realm.slug}
              name={realm.name}
              color={REALMS[realm.slug].color}
              selected={tree.realm === realm.slug}
              onPress={() => onRealm(realm.slug)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function RealmTab({
  name,
  color = colors.gold,
  selected,
  onPress,
}: {
  name: string;
  color?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      hitSlop={4}
      style={[styles.tab, selected && { borderColor: color, backgroundColor: 'rgba(255, 255, 255, 0.06)' }]}
    >
      <View style={[styles.tabDot, { backgroundColor: color }]} />
      <Text style={[styles.tabText, selected && styles.tabTextOn]}>{name}</Text>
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
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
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
  notice: {
    flexShrink: 1,
    fontSize: 10.5,
    letterSpacing: 0.3,
    textAlign: 'right',
    color: colors.mute,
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
});
