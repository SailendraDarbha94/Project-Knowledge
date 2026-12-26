import {
  REALMS,
  storylineCount,
  type CommunityCard,
  type NodeDetail,
  type PersonalTree,
  type RealmSlug,
  type SharedTree,
  type TreeSnapshot,
  type WrittenStoryline,
} from '@yggdrasil/shared';
import {
  replayDays,
  replayPace,
  replayStep,
  sameTree,
  sharePath,
  treeAt,
  wasThere,
  type ByHand,
  type Replay,
  type ReplayAction,
  type SharedView,
  type TreeAt,
  type TreeRef,
} from '@yggdrasil/tree';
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
import { ObjectTo } from './account/ObjectTo';
import { getTree } from './api';
import { fetchCommunityTree } from './community/api';
import { CommunityScreen, type Browsing } from './community/CommunityScreen';
import { PublishedFoot, type CountChange } from './community/PublishedFoot';
import { FollowingScreen } from './follows/FollowingScreen';
import { FollowScreen } from './follows/FollowScreen';
import { FollowsProvider } from './follows/FollowsProvider';
import { GrowthNotice } from './follows/GrowthNotice';
import { Foot, FootButton, FootButtons, FootText, FootTitle } from './Foot';
import { formatDay } from './format';
import { Screen } from './forms';
import { Header } from './Header';
import { useReducedMotion } from './motion';
import { branchFocus, currentFocus, focusOn, navigate, nodeFocus, writtenOn } from './nav';
import { BranchSheet } from './panels/BranchSheet';
import { NodeSheet } from './panels/NodeSheet';
import { TagSheet } from './panels/TagSheet';
import { Pending } from './panels/ui';
import { NewInfoScreen } from './proposals/NewInfoScreen';
import { SearchScreen } from './search/SearchScreen';
import { SuggestEditScreen } from './proposals/SuggestEditScreen';
import { ReplayBar, ReplayButton } from './replay/ReplayBar';
import type { Hit } from './scene/picking';
import { TreeScene } from './scene/TreeScene';
import { useSharedLinks } from './share/incoming';
import { ShareViewButton } from './share/ShareViewButton';
import { colors } from './theme';
import { fetchTree } from './trees/api';
import { BlockForm } from './trees/BlockForm';
import { EntrySheet } from './trees/EntrySheet';
import { PinScreen } from './trees/PinScreen';
import { LeaveTreeScreen, ReportTreeScreen } from './trees/sharing';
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
  | { kind: 'account' | 'community' | 'following' | 'search' }
  | { kind: 'trees'; open: TreesView }
  | { kind: 'pin' | 'follow'; slug: string; title: string }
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
  /** What the community tab says of it, when it is a published one. */
  card: CommunityCard | null;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {/* Who is signed in is the same account as on the website. Reading needs none. */}
      <AccountProvider>
        {/* Their own trees are the same ones too. */}
        <TreesProvider>
          {/* And so are the storylines they follow. */}
          <FollowsProvider>
            <World />
          </FollowsProvider>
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
  /** What was last typed into search, for the next time it is opened. */
  const [searched, setSearched] = useState('');
  const signedIn = account.status === 'signedIn';
  const who = signedIn ? account.email : null;

  /** The tree asked for: a personal one, a realm's, or the "Now" tree. */
  const [realm, setRealm] = useState<RealmSlug | null>(null);
  const [personalAt, setPersonalAt] = useState<TreeRef | null>(null);
  /** Counts the times a personal tree was asked for. */
  const [visit, setVisit] = useState(0);
  /**
   * The tree last asked for that could not be shown: it is gone, or no longer there for the reader.
   * `signIn` when a link asked for it and nobody is signed in.
   */
  const [lost, setLost] = useState<(TreeRef & { signIn?: boolean }) | null>(null);
  /** What the list of published trees was last set to, for coming back to it. */
  const [browsing, setBrowsing] = useState<Browsing>({ sort: 'newest', realm: null });
  // What somebody published is there for anybody.
  const askedAt = signedIn || personalAt?.published ? personalAt : null;
  const askedId = askedAt?.id ?? null;
  const asked = askedId ? trees?.find((candidate) => candidate.id === askedId) : undefined;
  const resource = useResource<Shown | null>(
    // By reader too: the same tree is one person's own and another's to read.
    !askedAt
      ? `tree:${realm ?? 'now'}`
      : askedAt.published
        ? `tree:published:${askedAt.id}`
        : `tree:own:${who}:${askedAt.id}`,
    async () => {
      if (!askedAt) {
        const tree = await getTree(realm);
        return tree && { tree, summary: null, card: null };
      }
      if (askedAt.published) {
        const found = await fetchCommunityTree(askedAt.id);
        return found && { tree: found.tree, summary: null, card: found.card };
      }
      const found = await fetchTree(await idToken(), askedAt.id);
      return found && { tree: found.tree, summary: found, card: null };
    },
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
      setPersonalAt((at) => (at?.published ? at : null));
    };
  }, [who]);
  const gone = askedId !== null && resource.data === null && !resource.loading && !resource.error;
  useEffect(() => {
    if (!gone) return;
    go({ type: 'home' });
    setLost(personalAt);
    setPersonalAt(null);
  }, [gone, personalAt]);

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
  const readAt = writtenOn(focus);
  const readId = readAt?.id;
  useEffect(() => {
    if (readAt) setPersonalAt(readAt);
    // The same tree is a new object on every render; its id says which it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readId]);

  // The time slider. A replay belongs to the tree it was started on: any other is shown as it stands.
  const reducedMotion = useReducedMotion();
  const days = useMemo(() => (tree ? replayDays(tree) : []), [tree]);
  const [started, setStarted] = useState<{ on: TreeSnapshot; replay: Replay } | null>(null);
  const replay = tree && started?.on === tree ? started.replay : null;
  const replaying = useCallback(
    (action: ReplayAction) =>
      setStarted((current) => {
        if (!tree) return null;
        const next = replayStep(current?.on === tree ? current.replay : null, action, days.length);
        return next && { on: tree, replay: next };
      }),
    [tree, days.length],
  );
  const day = replay ? days[replay.index].day : null;
  // It plays over the whole tree. A day stays in view while the reader opens something from it, and waits there.
  const onTree = focus.kind === 'tree' && over === null;
  const playing = replay?.playing ?? false;
  useEffect(() => {
    if (!playing) return;
    if (!onTree) return replaying({ type: 'pause' });
    const timer = setInterval(() => replaying({ type: 'tick' }), replayPace(days.length));
    return () => clearInterval(timer);
  }, [playing, onTree, replaying, days.length]);
  // Opening what had not happened yet on that day ends the replay: it could not be shown.
  useEffect(() => {
    if (tree && day && !wasThere(tree, focus, day)) replaying({ type: 'close' });
  }, [tree, focus, day, replaying]);

  const [headerHeight, setHeaderHeight] = useState(insets.top + 84);
  const [footHeight, setFootHeight] = useState(0);
  const [hintHeight, setHintHeight] = useState(34);
  // The slider at its tallest so far: a day with more to say must not move the tree.
  const [barHeight, setBarHeight] = useState(170);
  const sheetHeight = focus.kind === 'tree' ? 0 : Math.round(height * SHEET_SHARE[focus.kind]);
  // On the whole of a tree being replayed, the slider stands along the foot;
  // on the whole of a personal tree, its name and its buttons.
  const foot =
    focus.kind !== 'tree'
      ? sheetHeight
      : replay
        ? barHeight + insets.bottom + 12
        : tree?.personal
          ? footHeight + insets.bottom + 26
          : 0;
  const covered = useMemo(() => ({ top: headerHeight, bottom: foot }), [headerHeight, foot]);
  // What runs along the foot of the whole tree: a personal tree's own lines, or the hint.
  const footLine = insets.bottom + 14 + (tree?.personal ? footHeight : hintHeight);
  const canReplay = focus.kind === 'tree' && days.length > 1;
  /** The names on the tree keep out of this much at its foot. */
  const footRoom = replay ? barHeight + insets.bottom + 20 : footLine + (canReplay ? 56 : 12);

  const chooseRealm = useCallback((next: RealmSlug | null) => {
    go({ type: 'home' });
    setLost(null);
    setPersonalAt(null);
    setRealm(next);
  }, []);
  const showPersonal = useCallback((at: TreeRef) => {
    go({ type: 'home' });
    setLost(null);
    setPersonalAt(at);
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
    (hit: Hit) => {
      // A touch on a neighbouring realm's small tree goes to that realm's own.
      if (hit.kind === 'realm') chooseRealm(hit.slug);
      else go({ type: 'open', focus: focusOn(hit, last.current?.shown.tree) });
    },
    [chooseRealm],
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
        setPersonalAt(null);
        setRealm(branchRealm);
      }
    },
    [],
  );

  /**
   * A shared link opens the tree as its sender had it (`share.ts` in
   * `packages/tree`): first the tree it names, then, once that tree is on
   * screen, what was open on it. In that order, or the panel of a storyline
   * would call in the storyline's own realm (`showTreeOf`) over the tree the
   * link asked for.
   */
  const [incoming, setIncoming] = useState<SharedView | null>(null);
  /** How the link's sender had turned and zoomed the tree, and the view that holds for. */
  const [turned, setTurned] = useState<{ at: string; byHand: ByHand } | null>(null);
  useSharedLinks(
    useCallback((view: SharedView) => {
      setOver(null);
      setLost(null);
      setTurned(null);
      go({ type: 'home' });
      const at = view.tree;
      if (!at) {
        // Nothing says which tree: the panel of what is opened finds it.
        setIncoming(null);
        go({ type: 'open', focus: view.focus });
        return;
      }
      if (at.kind === 'personal') {
        setPersonalAt({ id: at.id, ...(at.published ? { published: true } : {}) });
        setVisit((count) => count + 1);
      } else {
        setPersonalAt(null);
        setRealm(at.kind === 'realm' ? at.realm : null);
      }
      setIncoming(view);
    }, []),
  );
  const asking: TreeAt = personalAt
    ? { kind: 'personal', id: personalAt.id, published: personalAt.published === true }
    : realm
      ? { kind: 'realm', realm }
      : { kind: 'now' };
  const arrivedOn = resource.data?.tree;
  const accountKnown = account.status !== 'loading';
  useEffect(() => {
    const at = incoming?.tree;
    if (!incoming || !at) return;
    // What is public can be read without the tree the link had it on.
    const anyway = () => {
      if (!writtenOn(incoming.focus)) go({ type: 'open', focus: incoming.focus });
    };
    if (at.kind === 'personal' && !at.published && !signedIn) {
      // Somebody's own tree is shown to nobody who is not signed in.
      if (!accountKnown) return;
      setIncoming(null);
      setPersonalAt(null);
      setLost({ id: at.id, signIn: account.status === 'signedOut' });
      anyway();
      return;
    }
    if (!sameTree(asking, at)) {
      // The tree is gone, or the reader has turned to another one meanwhile.
      setIncoming(null);
      if (at.kind === 'personal' && lost?.id === at.id) anyway();
      return;
    }
    if (!arrivedOn || !sameTree(treeAt(arrivedOn), at)) return;
    setIncoming(null);
    go({ type: 'open', focus: incoming.focus });
    if (incoming.byHand) {
      setTurned({ at: sharePath(incoming.focus, arrivedOn, null), byHand: incoming.byHand });
    }
    // `asking` is a new object on every render; what it is made of says which tree it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming, arrivedOn, personalAt, realm, lost, signedIn, accountKnown]);
  // The turn belongs to the view the link opened: it goes when the reader moves on.
  const here = useMemo(() => (tree ? sharePath(focus, tree, null) : null), [focus, tree]);
  useEffect(() => {
    if (turned && here !== null && !incoming && turned.at !== here) setTurned(null);
  }, [turned, here, incoming]);
  const byHand = turned && turned.at === here ? turned.byHand : null;

  /**
   * What the reader did to the counts of the published tree on screen, until
   * the tree is read again. `on` is the card as it was read.
   */
  const [counted, setCounted] = useState<{ on: CommunityCard; card: CommunityCard } | null>(null);
  const cardRead = shown?.card ?? null;
  const card = counted && counted.on === cardRead ? counted.card : cardRead;
  const count = (change: CountChange) => {
    if (!cardRead) return;
    setCounted((current) => {
      const latest = current?.on === cardRead ? current.card : cardRead;
      return { on: cardRead, card: { ...latest, ...change(latest) } };
    });
  };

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
  const treeName = summary?.title ?? mark?.title ?? (tree?.realm ? REALMS[tree.realm].name : 'World tree');
  const nameOf = (id: string) =>
    personal(id).mine?.title ?? personal(id).theirs?.title ?? (mark?.id === id ? mark.title : 'Back');
  const sharerOf = (id: string) =>
    personal(id).theirs?.ownerHandle ?? (mark?.id === id ? mark.sharedBy : null);
  // Another tree is on screen, because the personal one asked for could not be shown.
  const notice = lost
    ? lost.published
      ? 'That tree is not in the community tab. Whoever published it may have taken it back.'
      : lost.signIn
        ? 'That link opens somebody’s own tree. Sign in, then open the link again.'
        : 'That tree could not be found. It may have been deleted, or is no longer shared with you.'
    : askedAt && resource.error && !resource.data
      ? askedAt.published
        ? 'That tree could not be loaded.'
        : 'Your tree could not be loaded.'
      : null;
  /** For the forms: one of the reader's own trees. */
  const written = over && 'treeId' in over ? personal(over.treeId).mine : undefined;

  return (
    <View style={styles.world}>
      {tree && (
        <TreeScene
          tree={tree}
          order={nodeOrder}
          focus={focus}
          day={day}
          covered={covered}
          byHand={byHand}
          footRoom={footRoom}
          onOpen={openHit}
        />
      )}
      {!tree && (
        <View style={styles.waiting}>
          <Pending resource={resource} missing="There is nothing on the tree yet." />
        </View>
      )}

      <Header
        tree={tree}
        share={tree && <ShareViewButton tree={tree} focus={focus} />}
        onRealm={chooseRealm}
        onSearch={() => setOver({ kind: 'search' })}
        onAccount={() => setOver({ kind: 'account' })}
        onTrees={() => setOver({ kind: 'trees', open: { view: 'list' } })}
        onCommunity={() => setOver({ kind: 'community' })}
        onFollowing={() => setOver({ kind: 'following' })}
        onLayout={(event) => setHeaderHeight(Math.round(event.nativeEvent.layout.height))}
      />

      {/* Over the whole tree only: a panel is being read. */}
      {tree && focus.kind === 'tree' && (
        <ShareNotice
          top={headerHeight}
          onShow={(id) => showPersonal({ id })}
          onList={() => setOver({ kind: 'trees', open: { view: 'list' } })}
        />
      )}
      {tree && focus.kind === 'tree' && (
        <GrowthNotice
          top={headerHeight}
          onOpen={openBranch}
          onList={() => setOver({ kind: 'following' })}
        />
      )}
      {tree && focus.kind === 'tree' && mark && !replay && (
        <Foot onHeight={setFootHeight}>
          {card ? (
            <PublishedFoot
              key={card.id}
              card={card}
              onCount={count}
              onBlocked={() => chooseRealm(null)}
            />
          ) : (
            <>
              {summary?.takenDown && (
                <Text style={styles.takenDown}>
                  Taken down on {formatDay(summary.takenDown.since)}. The reason given: “
                  {summary.takenDown.reason}” Only you can see this tree now.
                  <ObjectTo />
                </Text>
              )}
              <FootText>
                <FootTitle>{treeName}</FootTitle> ·{' '}
                {mark.sharedBy ? `@${mark.sharedBy}’s own tree, not reviewed` : 'your own tree'} ·{' '}
                {ownCount === 0 ? 'nothing on it yet' : storylinesWord(ownCount)}
                {summary?.readerCount ? ` · shared with ${peopleWord(summary.readerCount)}` : ''}
              </FootText>
              <FootButtons>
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
                      onPress={() =>
                        setOver({ kind: 'trees', open: { view: 'write', id: mark.id } })
                      }
                    />
                    <FootButton
                      label={ownCount === 0 ? 'Pin storylines' : 'Edit tree'}
                      onPress={() => setOver({ kind: 'trees', open: { view: 'edit', id: mark.id } })}
                    />
                    <FootButton
                      label="Share"
                      onPress={() =>
                        setOver({ kind: 'trees', open: { view: 'share', id: mark.id } })
                      }
                    />
                    <FootButton
                      label="Publish"
                      onPress={() =>
                        setOver({ kind: 'trees', open: { view: 'publish', id: mark.id } })
                      }
                    />
                  </>
                )}
              </FootButtons>
            </>
          )}
        </Foot>
      )}
      {tree && focus.kind === 'tree' && !tree.personal && !replay && (
        <Text
          style={[styles.hint, { bottom: insets.bottom + 14 }]}
          accessibilityRole={notice ? 'alert' : undefined}
          onLayout={(event) => setHintHeight(Math.round(event.nativeEvent.layout.height))}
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
              {tree.crossLinks.length > 0
                ? ' · a thread that leaves the tree leads to a linked event in another realm'
                : tree.crossings.length > 0
                  ? ' · a ring marks a link into another realm'
                  : ''}
            </>
          ) : (
            'Every thread is a story unfolding · every light a moment · every root a tag · tap one to open it'
          )}
        </Text>
      )}

      {tree && canReplay && !replay && (
        <ReplayButton
          bottom={footLine + 12}
          onPress={() => replaying({ type: 'open', play: !reducedMotion })}
        />
      )}
      {tree && focus.kind === 'tree' && replay && (
        <ReplayBar
          days={days}
          replay={replay}
          dispatch={replaying}
          onOpen={(node) => openHit({ kind: 'node', id: node.id })}
          onHeight={(height) => setBarHeight((tallest) => Math.max(tallest, height))}
        />
      )}

      {focus.kind === 'branch' && readAt && (
        <StorylineSheet
          key={focus.slug}
          at={readAt}
          id={focus.slug}
          height={sheetHeight}
          treeName={nameOf(readAt.id)}
          mine={personal(readAt.id).mine}
          sharedBy={sharerOf(readAt.id)}
          onHome={home}
          onOpenNode={(id) => go({ type: 'open', focus: nodeFocus(id, focus.slug, readAt) })}
          onAdd={(storyline) => setOver({ kind: 'add-entry', treeId: readAt.id, storyline })}
          onEdit={(storyline) => setOver({ kind: 'edit-storyline', treeId: readAt.id, storyline })}
        />
      )}
      {focus.kind === 'node' && readAt && (
        // Not keyed by entry: stepping from one to the next keeps the panel up.
        <EntrySheet
          at={readAt}
          id={focus.id}
          slug={focus.slug}
          height={sheetHeight}
          mine={personal(readAt.id).mine}
          sharedBy={sharerOf(readAt.id)}
          onClose={(branchSlug) =>
            go(branchSlug ? { type: 'close-node', branchSlug, on: readAt } : { type: 'back' })
          }
          onOpenNode={(id, storyline) =>
            go({
              type: 'open',
              // What led to an entry may be public. Then it opens as it does everywhere.
              focus: nodeFocus(id, storyline.slug, storyline.written ? readAt : undefined),
            })
          }
          onOpenBranch={(storyline) =>
            go({
              type: 'open',
              focus: branchFocus(storyline.slug, storyline.written ? readAt : undefined),
            })
          }
          onEdit={(node, only) => setOver({ kind: 'edit-entry', treeId: readAt.id, node, only })}
        />
      )}
      {focus.kind === 'branch' && !readAt && (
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
          onFollow={(slug, title) => setOver({ kind: 'follow', slug, title })}
        />
      )}
      {focus.kind === 'node' && !readAt && (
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

      {over?.kind === 'search' && (
        <SearchScreen
          query={searched}
          onQuery={setSearched}
          onOpen={({ focus: found, branch }) => {
            setOver(null);
            // The tree that shows it comes on screen now, and the camera sets off as the screen
            // slides away, without waiting for the panel to load and say where it belongs.
            if (branch) showTreeOf(branch.slug, branch.realm);
            go({ type: 'open', focus: found });
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'account' && <AccountScreen onClose={() => setOver(null)} />}
      {over?.kind === 'trees' && (
        <TreesScreen
          open={over.open}
          onShow={showPersonal}
          onOpenStoryline={(id, storylineId) => {
            showPersonal({ id });
            go({ type: 'open', focus: branchFocus(storylineId, { id }) });
          }}
          onDeleted={(id) => {
            // The tree on screen is the one just deleted: back to the Now tree.
            if (id === personalAt?.id) chooseRealm(null);
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'community' && (
        <CommunityScreen
          browsing={browsing}
          onBrowse={setBrowsing}
          onShow={(id) => showPersonal({ id, published: true })}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'pin' && (
        <PinScreen slug={over.slug} title={over.title} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'follow' && (
        <FollowScreen slug={over.slug} title={over.title} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'following' && (
        <FollowingScreen
          onOpen={(slug) => {
            setOver(null);
            openBranch(slug);
          }}
          onOpenNode={(id) => {
            setOver(null);
            openNode(id);
          }}
          onClose={() => setOver(null)}
        />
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
            go({ type: 'close-node', branchSlug: over.node.branch.slug, on: { id: over.treeId } });
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over?.kind === 'report' && (
        <ReportTreeScreen tree={over.tree} onClose={() => setOver(null)} />
      )}
      {over?.kind === 'block' && (
        <Screen title={`Block @${over.tree.ownerHandle}`} onClose={() => setOver(null)}>
          <BlockForm
            handle={over.tree.ownerHandle}
            onBlocked={() => {
              setOver(null);
              chooseRealm(null);
            }}
            onCancel={() => setOver(null)}
          />
        </Screen>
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
});
