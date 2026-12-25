import { REALMS, type NodeDetail, type RealmSlug, type TreeSnapshot } from '@yggdrasil/shared';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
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
import { NewInfoScreen } from './proposals/NewInfoScreen';
import { SuggestEditScreen } from './proposals/SuggestEditScreen';
import type { Hit } from './scene/picking';
import { TreeScene } from './scene/TreeScene';
import { colors } from './theme';
import { fetchTree } from './trees/api';
import { PinScreen } from './trees/PinScreen';
import { TreesProvider, useTrees } from './trees/TreesProvider';
import { storylinesWord, TreesScreen } from './trees/TreesScreen';
import { useResource } from './useResource';

/** How much of the screen's height each kind of panel takes. An entry has the most to say. */
const SHEET_SHARE = { branch: 0.46, tag: 0.46, node: 0.64 } as const;

/** What the name of a reader's own tree and its button take at the foot of the screen, in points. */
const OWN_TREE_FOOT = 104;

/** A screen that slides up over the tree to be typed into. One at a time. */
type Over =
  | { kind: 'account' }
  | { kind: 'trees'; edit: string | null }
  | { kind: 'pin'; slug: string; title: string }
  | { kind: 'new-info' | 'edit'; node: NodeDetail }
  | null;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {/* Who is signed in is the same account as on the website. Reading needs none. */}
      <AccountProvider>
        {/* Their own trees are the same ones too. */}
        <TreesProvider>
          <World />
        </TreesProvider>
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

  const { account, nodeOrder, idToken } = useAccount();
  const { trees } = useTrees();
  const [over, setOver] = useState<Over>(null);

  /** The tree asked for: one of the reader's own, a realm's, or the "Now" tree. */
  const [realm, setRealm] = useState<RealmSlug | null>(null);
  const [ownId, setOwnId] = useState<string | null>(null);
  const own = ownId ? trees?.find((candidate) => candidate.id === ownId) : undefined;
  const resource = useResource(
    // A reader's own tree is read again whenever something is pinned to it or taken off.
    ownId ? `tree:own:${ownId}:${own?.updatedAt ?? ''}` : `tree:${realm ?? 'now'}`,
    () =>
      ownId
        ? idToken()
            .then((token) => fetchTree(token, ownId))
            .then((found) => found?.tree ?? null)
        : getTree(realm),
  );
  // While another tree loads, the one on screen stays.
  const lastTree = useRef<TreeSnapshot | undefined>(undefined);
  if (resource.data) lastTree.current = resource.data;
  const tree = resource.data ?? lastTree.current;

  // A reader's own tree leaves the screen with them: when they sign out, and
  // when the tree turns out to be gone, deleted on another device.
  const signedIn = account.status === 'signedIn';
  const ownGone = ownId !== null && resource.data === null && !resource.loading && !resource.error;
  useEffect(() => {
    if (ownId !== null && (!signedIn || ownGone)) setOwnId(null);
  }, [ownId, signedIn, ownGone]);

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
  // On the whole of a reader's own tree, its name and its button stand along the foot.
  const foot = focus.kind === 'tree' && tree?.personal ? OWN_TREE_FOOT + insets.bottom : sheetHeight;
  const covered = useMemo(() => ({ top: headerHeight, bottom: foot }), [headerHeight, foot]);

  const chooseRealm = useCallback((next: RealmSlug | null) => {
    go({ type: 'home' });
    setOwnId(null);
    setRealm(next);
  }, []);
  const showOwn = useCallback((id: string) => {
    go({ type: 'home' });
    setOwnId(id);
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
      if (current.personal || branchRealm !== current.realm) {
        setOwnId(null);
        setRealm(branchRealm);
      }
    },
    [],
  );

  // The name as the reader last set it, which the snapshot on screen may not have caught up with.
  const ownTitle = tree?.personal ? (own?.title ?? tree.personal.title) : null;
  const ownCount =
    own?.branches.length ??
    tree?.branches.filter((branch) => branch.attachToNodeId === null).length ??
    0;
  const treeName = ownTitle ?? (tree?.realm ? REALMS[tree.realm].name : 'World tree');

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
        onAccount={() => setOver({ kind: 'account' })}
        onTrees={() => setOver({ kind: 'trees', edit: null })}
        onLayout={(event) => setHeaderHeight(Math.round(event.nativeEvent.layout.height))}
      />

      {tree && focus.kind === 'tree' && tree.personal && (
        <View style={[styles.own, { bottom: insets.bottom + 14 }]} pointerEvents="box-none">
          <Text style={styles.ownHint}>
            <Text style={styles.hintStrong}>{ownTitle}</Text> · your own tree ·{' '}
            {ownCount === 0 ? 'nothing pinned yet' : storylinesWord(ownCount)}
          </Text>
          <Pressable
            onPress={() => setOver({ kind: 'trees', edit: tree.personal!.id })}
            accessibilityRole="button"
            hitSlop={6}
            style={styles.ownButton}
          >
            <Text style={styles.ownButtonText}>
              {ownCount === 0 ? 'Add storylines' : 'Edit tree'}
            </Text>
          </Pressable>
        </View>
      )}
      {tree && focus.kind === 'tree' && !tree.personal && (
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
          onPin={(slug, title) => setOver({ kind: 'pin', slug, title })}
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
          onPropose={(kind, node) => setOver({ kind, node })}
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

      {over?.kind === 'account' && <AccountScreen onClose={() => setOver(null)} />}
      {over?.kind === 'trees' && (
        <TreesScreen
          edit={over.edit}
          onShow={showOwn}
          onDeleted={(id) => {
            // The tree on screen is the one just deleted: back to the Now tree.
            if (id === ownId) chooseRealm(null);
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'pin' && (
        <PinScreen slug={over.slug} title={over.title} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'new-info' && (
        <NewInfoScreen node={over.node} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'edit' && (
        <SuggestEditScreen node={over.node} onClose={() => setOver(null)} />
      )}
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
  own: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    gap: 10,
  },
  ownHint: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.mute,
  },
  ownButton: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
    backgroundColor: 'rgba(2, 3, 10, 0.6)',
  },
  ownButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.gold,
  },
});
