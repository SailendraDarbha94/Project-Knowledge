import {
  REALMS,
  storylineCount,
  type NodeDetail,
  type PersonalTree,
  type RealmSlug,
  type SharedTree,
  type TreeSnapshot,
  type WrittenStoryline,
} from '@yggdrasil/shared';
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
import { formatDay } from './format';
import { Header } from './Header';
import { branchFocus, currentFocus, focusOn, navigate } from './nav';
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
import { EntrySheet } from './trees/EntrySheet';
import { PinScreen } from './trees/PinScreen';
import { BlockOwnerScreen, LeaveTreeScreen, ReportTreeScreen } from './trees/sharing';
import { ShareNotice } from './trees/ShareNotice';
import { StorylineSheet } from './trees/StorylineSheet';
import { TreesProvider, useTrees } from './trees/TreesProvider';
import { TreesScreen, type TreesView } from './trees/TreesScreen';
import { peopleWord, storylinesWord } from './trees/words';
import { AddEntryScreen, EditEntryScreen, EditStorylineScreen } from './trees/writing';
import { useResource } from './useResource';

/** How much of the screen's height each kind of panel takes. An entry has the most to say. */
const SHEET_SHARE = { branch: 0.46, tag: 0.46, node: 0.64 } as const;

/** A screen that slides up over the tree to be typed into. One at a time. */
type Over =
  | { kind: 'account' }
  | { kind: 'trees'; open: TreesView }
  | { kind: 'pin'; slug: string; title: string }
  | { kind: 'new-info' | 'edit'; node: NodeDetail }
  /** What an owner writes on their tree. */
  | { kind: 'add-entry' | 'edit-storyline'; treeId: string; storyline: WrittenStoryline }
  | { kind: 'edit-entry'; treeId: string; node: NodeDetail; only: boolean }
  /** What a reader may do with a tree that was shared with them. */
  | { kind: 'report' | 'block' | 'leave'; tree: Pick<SharedTree, 'id' | 'title' | 'ownerHandle'> }
  | null;

/** A tree to draw. `summary` says what is on it, when it is somebody's own. */
interface Shown {
  tree: TreeSnapshot;
  summary: PersonalTree | null;
}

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
  const { trees, shared, markSeen } = useTrees();
  const [over, setOver] = useState<Over>(null);
  const signedIn = account.status === 'signedIn';
  const who = signedIn ? account.email : null;

  /** The tree asked for: a personal one, a realm's, or the "Now" tree. */
  const [realm, setRealm] = useState<RealmSlug | null>(null);
  const [personalId, setPersonalId] = useState<string | null>(null);
  /** Counts the times a personal tree was asked for. */
  const [visit, setVisit] = useState(0);
  /** The tree last asked for could not be shown: it is gone, or no longer shared with the reader. */
  const [lost, setLost] = useState(false);
  const askedId = signedIn ? personalId : null;
  const asked = askedId ? trees?.find((candidate) => candidate.id === askedId) : undefined;
  const resource = useResource<Shown | null>(
    // By reader too: the same tree is one person's own and another's to read.
    askedId ? `tree:own:${who}:${askedId}` : `tree:${realm ?? 'now'}`,
    () =>
      askedId
        ? idToken()
            .then((token) => fetchTree(token, askedId))
            .then((found) => found && { tree: found.tree, summary: found })
        : getTree(realm).then((tree) => tree && { tree, summary: null }),
    // The reader's own tree is read again whenever something drawn on it changes. Of somebody
    // else's only the server knows that, so it is read again each time the reader comes to it.
    askedId ? (asked?.updatedAt ?? `visit ${visit}`) : '',
  );
  // While another tree loads, the one on screen stays. Except that a personal one leaves the
  // screen with whoever signs out.
  const last = useRef<{ shown: Shown; who: string | null } | null>(null);
  if (resource.data) last.current = { shown: resource.data, who };
  if (last.current?.shown.summary && last.current.who !== who) last.current = null;
  const shown = resource.data ?? last.current?.shown;
  const tree = shown?.tree;

  // Out of a personal tree when they sign out, and when it turns out to be
  // gone: deleted on another device, or no longer shared with them.
  useEffect(() => {
    if (who === null) return;
    return () => {
      go({ type: 'signed-out' });
      setPersonalId(null);
    };
  }, [who]);
  const gone = askedId !== null && resource.data === null && !resource.loading && !resource.error;
  useEffect(() => {
    if (!gone) return;
    go({ type: 'home' });
    setPersonalId(null);
    setLost(true);
  }, [gone]);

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

  // Something written on a personal tree is read with that tree behind it,
  // also when the reader steps back to it from somewhere else.
  const writtenOn =
    focus.kind === 'branch' || focus.kind === 'node' ? (focus.treeId ?? null) : null;
  useEffect(() => {
    if (writtenOn) setPersonalId(writtenOn);
  }, [writtenOn]);

  const [headerHeight, setHeaderHeight] = useState(insets.top + 84);
  const [footHeight, setFootHeight] = useState(0);
  const sheetHeight = focus.kind === 'tree' ? 0 : Math.round(height * SHEET_SHARE[focus.kind]);
  // On the whole of a personal tree, its name and its buttons stand along the foot.
  const foot =
    focus.kind === 'tree' && tree?.personal ? footHeight + insets.bottom + 26 : sheetHeight;
  const covered = useMemo(() => ({ top: headerHeight, bottom: foot }), [headerHeight, foot]);

  const chooseRealm = useCallback((next: RealmSlug | null) => {
    go({ type: 'home' });
    setLost(false);
    setPersonalId(null);
    setRealm(next);
  }, []);
  const showPersonal = useCallback((id: string) => {
    go({ type: 'home' });
    setLost(false);
    setPersonalId(id);
    setVisit((count) => count + 1);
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
    (hit: Hit) => go({ type: 'open', focus: focusOn(hit, last.current?.shown.tree) }),
    [],
  );

  /**
   * A storyline opened from the tree on screen stays on that tree. One
   * reached another way (a link from an entry, a card under a tag) may live
   * on a tree that is not showing; then its own realm's tree takes over.
   */
  const showTreeOf = useCallback(
    (branchSlug: string, branchRealm: RealmSlug | null) => {
      const current = last.current?.shown.tree;
      if (!current || current.branches.some((branch) => branch.slug === branchSlug)) return;
      if (current.personal || branchRealm !== current.realm) {
        setPersonalId(null);
        setRealm(branchRealm);
      }
    },
    [],
  );

  /** The personal tree with this id, as the list it is in has it: the reader's own, or shared. */
  const personal = (id: string) => ({
    mine: trees?.find((candidate) => candidate.id === id),
    theirs: shared?.find((candidate) => candidate.id === id),
  });

  // The tree on screen, when it is a personal one. The reader's own list has its name and what is
  // on it as they last set it, which the snapshot may not have caught up with.
  const mark = tree?.personal ?? null;
  const summary = (mark && personal(mark.id).mine) ?? shown?.summary ?? null;
  // Whoever has the tree on screen need not be told that it was shared with them.
  const news = mark && personal(mark.id).theirs?.isNew ? mark.id : null;
  useEffect(() => {
    if (news) markSeen([news]);
  }, [news, markSeen]);
  const ownCount = summary ? storylineCount(summary) : 0;
  const treeName = summary?.title ?? (tree?.realm ? REALMS[tree.realm].name : 'World tree');
  const nameOf = (id: string) =>
    personal(id).mine?.title ?? personal(id).theirs?.title ?? (mark?.id === id ? mark.title : 'Back');
  const sharerOf = (id: string) =>
    personal(id).theirs?.ownerHandle ?? (mark?.id === id ? mark.sharedBy : null);
  // Another tree is on screen, because the personal one asked for could not be shown.
  const notice = lost
    ? 'That tree could not be found. It may have been deleted, or is no longer shared with you.'
    : askedId && resource.error && !resource.data
      ? 'Your tree could not be loaded.'
      : null;
  /** For the forms: one of the reader's own trees. */
  const written = over && 'treeId' in over ? personal(over.treeId).mine : undefined;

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
        onTrees={() => setOver({ kind: 'trees', open: { view: 'list' } })}
        onLayout={(event) => setHeaderHeight(Math.round(event.nativeEvent.layout.height))}
      />

      {/* Over the whole tree only: a panel is being read. */}
      {tree && focus.kind === 'tree' && (
        <ShareNotice
          top={headerHeight}
          onShow={showPersonal}
          onList={() => setOver({ kind: 'trees', open: { view: 'list' } })}
        />
      )}
      {tree && focus.kind === 'tree' && mark && (
        <View
          style={[styles.own, { bottom: insets.bottom + 14 }]}
          pointerEvents="box-none"
          onLayout={(event) => setFootHeight(Math.round(event.nativeEvent.layout.height))}
        >
          {summary?.takenDown && (
            <Text style={styles.takenDown}>
              Taken down on {formatDay(summary.takenDown.since)}. The reason given: “
              {summary.takenDown.reason}” Only you can see this tree now.
            </Text>
          )}
          <Text style={styles.ownHint}>
            <Text style={styles.hintStrong}>{treeName}</Text> ·{' '}
            {mark.sharedBy ? `@${mark.sharedBy}’s own tree, not reviewed` : 'your own tree'} ·{' '}
            {ownCount === 0 ? 'nothing on it yet' : storylinesWord(ownCount)}
            {summary?.readerCount ? ` · shared with ${peopleWord(summary.readerCount)}` : ''}
          </Text>
          <View style={styles.ownButtons}>
            {mark.sharedBy ? (
              <>
                <FootButton
                  label="Report"
                  onPress={() =>
                    setOver({ kind: 'report', tree: { ...mark, ownerHandle: mark.sharedBy! } })
                  }
                />
                <FootButton
                  label={`Block @${mark.sharedBy}`}
                  onPress={() =>
                    setOver({ kind: 'block', tree: { ...mark, ownerHandle: mark.sharedBy! } })
                  }
                />
                <FootButton
                  label="Remove from my list"
                  onPress={() =>
                    setOver({ kind: 'leave', tree: { ...mark, ownerHandle: mark.sharedBy! } })
                  }
                />
              </>
            ) : (
              <>
                <FootButton
                  label="Write a storyline"
                  onPress={() => setOver({ kind: 'trees', open: { view: 'write', id: mark.id } })}
                />
                <FootButton
                  label={ownCount === 0 ? 'Pin storylines' : 'Edit tree'}
                  onPress={() => setOver({ kind: 'trees', open: { view: 'edit', id: mark.id } })}
                />
                <FootButton
                  label="Share"
                  onPress={() => setOver({ kind: 'trees', open: { view: 'share', id: mark.id } })}
                />
              </>
            )}
          </View>
        </View>
      )}
      {tree && focus.kind === 'tree' && !tree.personal && (
        <Text
          style={[styles.hint, { bottom: insets.bottom + 14 }]}
          accessibilityRole={notice ? 'alert' : undefined}
        >
          {notice ? (
            <>
              {notice}
              {resource.error && (
                <Text style={styles.again} accessibilityRole="button" onPress={resource.retry}>
                  {'  '}Try again
                </Text>
              )}
            </>
          ) : tree.realm ? (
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

      {focus.kind === 'branch' && focus.treeId && (
        <StorylineSheet
          key={focus.slug}
          treeId={focus.treeId}
          id={focus.slug}
          height={sheetHeight}
          treeName={nameOf(focus.treeId)}
          mine={personal(focus.treeId).mine}
          sharedBy={sharerOf(focus.treeId)}
          onHome={home}
          onOpenNode={(id) =>
            go({
              type: 'open',
              focus: { kind: 'node', id, slug: focus.slug, treeId: focus.treeId },
            })
          }
          onAdd={(storyline) =>
            setOver({ kind: 'add-entry', treeId: focus.treeId!, storyline })
          }
          onEdit={(storyline) =>
            setOver({ kind: 'edit-storyline', treeId: focus.treeId!, storyline })
          }
        />
      )}
      {focus.kind === 'node' && focus.treeId && (
        // Not keyed by entry: stepping from one to the next keeps the panel up.
        <EntrySheet
          treeId={focus.treeId}
          id={focus.id}
          slug={focus.slug}
          height={sheetHeight}
          mine={personal(focus.treeId).mine}
          sharedBy={sharerOf(focus.treeId)}
          onClose={(branchSlug) =>
            go(
              branchSlug
                ? { type: 'close-node', branchSlug, treeId: focus.treeId }
                : { type: 'back' },
            )
          }
          onOpenNode={(id, storyline) =>
            go({
              type: 'open',
              // What led to an entry may be public. Then it opens as it does everywhere.
              focus: storyline.written
                ? { kind: 'node', id, slug: storyline.slug, treeId: focus.treeId }
                : { kind: 'node', id },
            })
          }
          onOpenBranch={(storyline) =>
            go({
              type: 'open',
              focus: branchFocus(storyline.slug, storyline.written ? focus.treeId : undefined),
            })
          }
          onEdit={(node, only) =>
            setOver({ kind: 'edit-entry', treeId: focus.treeId!, node, only })
          }
        />
      )}
      {focus.kind === 'branch' && !focus.treeId && (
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
      {focus.kind === 'node' && !focus.treeId && (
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
          open={over.open}
          onShow={showPersonal}
          onOpenStoryline={(treeId, storylineId) => {
            showPersonal(treeId);
            go({ type: 'open', focus: branchFocus(storylineId, treeId) });
          }}
          onDeleted={(id) => {
            // The tree on screen is the one just deleted: back to the Now tree.
            if (id === personalId) chooseRealm(null);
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
      {over?.kind === 'add-entry' && written && (
        <AddEntryScreen tree={written} storyline={over.storyline} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'edit-storyline' && written && (
        <EditStorylineScreen
          tree={written}
          storyline={over.storyline}
          onDeleted={() => {
            setOver(null);
            home();
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'edit-entry' && written && (
        <EditEntryScreen
          tree={written}
          node={over.node}
          only={over.only}
          onDeleted={() => {
            setOver(null);
            go({ type: 'close-node', branchSlug: over.node.branch.slug, treeId: over.treeId });
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'report' && (
        <ReportTreeScreen tree={over.tree} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'block' && (
        <BlockOwnerScreen
          handle={over.tree.ownerHandle}
          onBlocked={() => {
            setOver(null);
            chooseRealm(null);
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'leave' && (
        <LeaveTreeScreen
          tree={over.tree}
          onLeft={() => {
            setOver(null);
            chooseRealm(null);
          }}
          onClose={() => setOver(null)}
        />
      )}
    </View>
  );
}

/** One of the buttons at the foot of a personal tree. */
function FootButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={4} style={styles.ownButton}>
      <Text style={styles.ownButtonText}>{label}</Text>
    </Pressable>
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
  again: {
    fontWeight: '600',
    color: colors.gold,
  },
  takenDown: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 155, 143, 0.45)',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(30, 12, 16, 0.9)',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.danger,
  },
  ownButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  ownButton: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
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
