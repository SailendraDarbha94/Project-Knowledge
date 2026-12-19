import { REALMS, type RealmSlug, type TreeSnapshot } from '@yggdrasil/shared';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountProvider, useAccount } from './account/AccountProvider';
import { AccountScreen } from './account/AccountScreen';
import { getTree } from './api';
import { Header } from './Header';
import { currentFocus, navigate } from './nav';
import { BranchSheet } from './panels/BranchSheet';
import { NodeSheet } from './panels/NodeSheet';
import { TagSheet } from './panels/TagSheet';
import { Pending } from './panels/ui';
import type { Hit } from './scene/picking';
import { TreeScene } from './scene/TreeScene';
import { colors } from './theme';
import { useResource } from './useResource';

/** How much of the screen's height each kind of panel takes. An entry has the most to say. */
const SHEET_SHARE = { branch: 0.46, tag: 0.46, node: 0.64 } as const;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {/* Who is signed in is the same account as on the website. Reading needs none. */}
      <AccountProvider>
        <World />
      </AccountProvider>
    </SafeAreaProvider>
  );
}

/**
 * The whole app is one screen: the tree, with panels over it. What is open is
 * a trail of things the reader has stepped through (`nav.ts`), and the scene
 * follows its last entry.
 */
function World() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [trail, go] = useReducer(navigate, []);
  const focus = currentFocus(trail);

  /** The tree asked for: a realm's, or the "Now" tree. */
  const [realm, setRealm] = useState<RealmSlug | null>(null);
  const resource = useResource(`tree:${realm ?? 'now'}`, () => getTree(realm));
  // While another tree loads, the one on screen stays.
  const lastTree = useRef<TreeSnapshot | undefined>(undefined);
  if (resource.data) lastTree.current = resource.data;
  const tree = resource.data ?? lastTree.current;

  // The phone's own back button or gesture steps back through the trail, and leaves the app from the tree.
  useEffect(() => {
    // Only Android has one; an iPhone steps back with the panel's own controls.
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (trail.length === 0) return false;
      go({ type: 'back' });
      return true;
    });
    return () => subscription.remove();
  }, [trail.length]);

  const [headerHeight, setHeaderHeight] = useState(insets.top + 84);
  const sheetHeight = focus.kind === 'tree' ? 0 : Math.round(height * SHEET_SHARE[focus.kind]);
  const covered = useMemo(
    () => ({ top: headerHeight, bottom: sheetHeight }),
    [headerHeight, sheetHeight],
  );

  const chooseRealm = useCallback((next: RealmSlug | null) => {
    go({ type: 'home' });
    setRealm(next);
  }, []);
  const home = useCallback(() => go({ type: 'home' }), []);
  const openNode = useCallback((id: string) => go({ type: 'open', focus: { kind: 'node', id } }), []);
  const openBranch = useCallback(
    (slug: string) => go({ type: 'open', focus: { kind: 'branch', slug } }),
    [],
  );
  const openTag = useCallback(
    (slug: string) => go({ type: 'open', focus: { kind: 'tag', slug } }),
    [],
  );
  const openHit = useCallback(
    (hit: Hit) => {
      if (hit.kind === 'node') openNode(hit.id);
      else if (hit.kind === 'branch') openBranch(hit.slug);
      else openTag(hit.slug);
    },
    [openNode, openBranch, openTag],
  );

  /**
   * A storyline opened from the tree on screen stays on that tree. One
   * reached another way (a link from an entry, a card under a tag) may live
   * on a tree that is not showing; then its own realm's tree takes over.
   */
  const showTreeOf = useCallback(
    (branchSlug: string, branchRealm: RealmSlug | null) => {
      const current = lastTree.current;
      if (!current || current.branches.some((branch) => branch.slug === branchSlug)) return;
      if (branchRealm !== current.realm) setRealm(branchRealm);
    },
    [],
  );

  const treeName = tree?.realm ? REALMS[tree.realm].name : 'World tree';

  const { nodeOrder } = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);

  return (
    <View style={styles.world}>
      {tree && (
        <TreeScene tree={tree} order={nodeOrder} focus={focus} covered={covered} onOpen={openHit} />
      )}
      {!tree && (
        <View style={styles.waiting}>
          <Pending resource={resource} missing="There is nothing on the tree yet." />
        </View>
      )}

      <Header
        tree={tree}
        onRealm={chooseRealm}
        onAccount={() => setAccountOpen(true)}
        onLayout={(event) => setHeaderHeight(Math.round(event.nativeEvent.layout.height))}
      />

      {tree && focus.kind === 'tree' && (
        <Text style={[styles.hint, { bottom: insets.bottom + 14 }]}>
          {tree.realm ? (
            <>
              <Text style={styles.hintStrong}>{REALMS[tree.realm].name}</Text> ·{' '}
              {REALMS[tree.realm].about}
              {tree.crossings.length > 0 ? ' · a ring marks a link into another realm' : ''}
            </>
          ) : (
            'Every thread is a story unfolding · every light a moment · every root a tag · tap one to open it'
          )}
        </Text>
      )}

      {focus.kind === 'branch' && (
        <BranchSheet
          key={focus.slug}
          slug={focus.slug}
          height={sheetHeight}
          treeName={treeName}
          onHome={home}
          onOpenNode={openNode}
          onOpenTag={openTag}
          onShown={showTreeOf}
        />
      )}
      {focus.kind === 'node' && (
        // Not keyed by entry: stepping from one to the next keeps the panel up.
        <NodeSheet
          id={focus.id}
          height={sheetHeight}
          onClose={(branchSlug) =>
            go(branchSlug ? { type: 'close-node', branchSlug } : { type: 'back' })
          }
          onOpenNode={openNode}
          onOpenBranch={openBranch}
          onOpenTag={openTag}
          onShown={showTreeOf}
        />
      )}
      {focus.kind === 'tag' && (
        <TagSheet
          key={focus.slug}
          slug={focus.slug}
          height={sheetHeight}
          realm={tree?.realm ?? null}
          treeName={treeName}
          onHome={home}
          onOpenNode={openNode}
        />
      )}

      {accountOpen && <AccountScreen onClose={() => setAccountOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  world: {
    flex: 1,
    backgroundColor: colors.void,
  },
  waiting: {
    flex: 1,
    justifyContent: 'center',
  },
  hint: {
    position: 'absolute',
    left: 24,
    right: 24,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.mute,
  },
  hintStrong: {
    color: colors.ink,
  },
});
