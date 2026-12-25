'use client';

import type {
  BlockedList,
  NewStoryline,
  PersonalTreeSummary,
  SharedTree,
  TreeReaders,
  UpdateStoryline,
  WrittenEntrySaved,
  WrittenNode,
} from '@yggdrasil/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAccount } from '@/components/account/AccountProvider';
import {
  blockPerson,
  createEntry,
  createStoryline,
  createTree,
  deleteEntry,
  deleteStoryline,
  deleteTree,
  explainTreeError,
  leaveSharedTree,
  listBlocked,
  listReaders,
  listSharedTrees,
  listTrees,
  pinBranch,
  renameTree,
  reportSharedTree,
  shareTree,
  unblockPerson,
  unpinBranch,
  unshareTree,
  updateEntry,
  updateStoryline,
} from '@/lib/trees/api';

interface TreesState {
  /** The signed-in person's trees, oldest first. Null while signed out or still loading. */
  trees: PersonalTreeSummary[] | null;
  /** The trees could not be fetched. */
  failed: boolean;
  reload(): void;
  create(title: string): Promise<PersonalTreeSummary>;
  rename(id: string, title: string): Promise<void>;
  remove(id: string): Promise<void>;
  pin(id: string, slug: string): Promise<void>;
  unpin(id: string, slug: string): Promise<void>;

  /** The trees others share with them. Null while signed out, loading, or when they could not be fetched. */
  shared: SharedTree[] | null;
  /** Looks again at what is shared with them. */
  reloadShared(): void;
  leave(id: string): Promise<void>;
  report(id: string, reason: string): Promise<void>;
  /** Who one of their own trees is shared with. */
  readers(id: string): Promise<TreeReaders>;
  share(id: string, handle: string): Promise<TreeReaders>;
  unshare(id: string, handle: string): Promise<TreeReaders>;

  /** The handles of the people they blocked. Null until something has asked for them with `loadBlocked`. */
  blocked: string[] | null;
  loadBlocked(): Promise<void>;
  /** Blocks somebody: neither can share a tree with the other, and what they shared before stops. */
  block(handle: string): Promise<void>;
  unblock(handle: string): Promise<void>;

  /**
   * Counts what was written from this page, so that a storyline or an entry
   * on screen knows to fetch itself again.
   */
  edits: number;
  writeStoryline(treeId: string, storyline: NewStoryline): Promise<WrittenEntrySaved>;
  changeStoryline(treeId: string, storylineId: string, change: UpdateStoryline): Promise<void>;
  removeStoryline(treeId: string, storylineId: string): Promise<void>;
  writeEntry(treeId: string, storylineId: string, entry: WrittenNode): Promise<WrittenEntrySaved>;
  changeEntry(treeId: string, nodeId: string, entry: WrittenNode): Promise<void>;
  removeEntry(treeId: string, nodeId: string): Promise<void>;
}

const TreesContext = createContext<TreesState | null>(null);

const UNFILLED = {
  title: 'Give the tree a name of up to 60 characters.',
  handle: 'A handle is 3 to 24 lower-case letters, digits or underscores.',
  form: 'Something in the form was not accepted. Check each date, text and source.',
};

/**
 * The signed-in person's own trees, what they may do with them, and the trees
 * others share with them. Fetched in the browser once it knows who is signed
 * in, so nothing personal is ever in the page's shared HTML. The header, the
 * pin button on a storyline and a tree's own page all read the same copy, so a
 * pin made in one shows in the others at once.
 */
export function TreesProvider({ children }: { children: ReactNode }) {
  const { account, idToken } = useAccount();
  // Changes when somebody else signs in, not only when someone signs out.
  const who = account.status === 'signedIn' ? account.email : null;
  const [trees, setTrees] = useState<PersonalTreeSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [shared, setShared] = useState<SharedTree[] | null>(null);
  const [sharedAttempt, setSharedAttempt] = useState(0);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [edits, setEdits] = useState(0);
  /** Guards against an answer for whoever was signed in before. */
  const turn = useRef(0);

  useEffect(() => setTrees(null), [who]);
  useEffect(() => {
    const mine = ++turn.current;
    setFailed(false);
    if (who === null) return;
    idToken()
      .then(listTrees)
      .then(
        (list) => {
          if (mine === turn.current) setTrees(list);
        },
        () => {
          if (mine === turn.current) setFailed(true);
        },
      );
  }, [who, idToken, attempt]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    setShared(null);
    setBlocked(null);
  }, [who]);
  useEffect(() => {
    if (who === null) return;
    let cancelled = false;
    idToken()
      .then(listSharedTrees)
      .then(
        (list) => {
          if (!cancelled) setShared(list);
        },
        // Without the list there is no "Shared trees" button, and the rest works as ever.
        () => {},
      );
    return () => {
      cancelled = true;
    };
  }, [who, idToken, sharedAttempt]);
  const reloadShared = useCallback(() => setSharedAttempt((count) => count + 1), []);

  const actions = useMemo(() => {
    const run = async <T,>(
      work: (token: string) => Promise<T>,
      unfilled = UNFILLED.title,
    ): Promise<T> => {
      try {
        return await work(await idToken());
      } catch (error) {
        throw explainTreeError(error, unfilled);
      }
    };
    const put = (changed: PersonalTreeSummary) =>
      setTrees((all) => all && all.map((tree) => (tree.id === changed.id ? changed : tree)));
    /** After something was written: the tree as it now stands, and a nudge to what shows it. */
    const wrote = (changed: PersonalTreeSummary) => {
      put(changed);
      setEdits((count) => count + 1);
    };
    /** After the people a tree is shared with changed. */
    const counted = (id: string, readers: TreeReaders) => {
      setTrees(
        (all) =>
          all &&
          all.map((tree) =>
            tree.id === id ? { ...tree, readerCount: readers.items.length } : tree,
          ),
      );
      return readers;
    };
    const putBlocked = (list: BlockedList) =>
      setBlocked(list.items.map((person) => person.handle));
    const dropShared = (id: string) =>
      setShared((all) => all && all.filter((tree) => tree.id !== id));
    return {
      create: (title: string) =>
        run(async (token) => {
          const created = await createTree(token, title);
          setTrees((all) => [...(all ?? []), created]);
          return created;
        }),
      rename: (id: string, title: string) =>
        run(async (token) => put(await renameTree(token, id, title))),
      remove: (id: string) =>
        run(async (token) => {
          await deleteTree(token, id);
          setTrees((all) => all && all.filter((tree) => tree.id !== id));
        }),
      pin: (id: string, slug: string) => run(async (token) => put(await pinBranch(token, id, slug))),
      unpin: (id: string, slug: string) =>
        run(async (token) => put(await unpinBranch(token, id, slug))),

      leave: (id: string) =>
        run(async (token) => {
          await leaveSharedTree(token, id);
          dropShared(id);
        }),
      report: (id: string, reason: string) =>
        run((token) => reportSharedTree(token, id, reason), 'Say what is wrong, in up to 500 characters.'),
      readers: (id: string) => run(async (token) => counted(id, await listReaders(token, id))),
      share: (id: string, handle: string) =>
        run(async (token) => counted(id, await shareTree(token, id, handle)), UNFILLED.handle),
      unshare: (id: string, handle: string) =>
        run(async (token) => counted(id, await unshareTree(token, id, handle)), UNFILLED.handle),

      loadBlocked: () => run(async (token) => putBlocked(await listBlocked(token))),
      block: (handle: string) =>
        run(async (token) => {
          putBlocked(await blockPerson(token, handle));
          setShared((all) => all && all.filter((tree) => tree.ownerHandle !== handle));
          // They are off this person's own trees too, which changes how many read each.
          reload();
        }, UNFILLED.handle),
      unblock: (handle: string) =>
        run(async (token) => putBlocked(await unblockPerson(token, handle)), UNFILLED.handle),

      writeStoryline: (treeId: string, storyline: NewStoryline) =>
        run(async (token) => {
          const saved = await createStoryline(token, treeId, storyline);
          wrote(saved.tree);
          return saved;
        }, UNFILLED.form),
      changeStoryline: (treeId: string, storylineId: string, change: UpdateStoryline) =>
        run(
          async (token) => wrote(await updateStoryline(token, treeId, storylineId, change)),
          UNFILLED.form,
        ),
      removeStoryline: (treeId: string, storylineId: string) =>
        run(async (token) => wrote(await deleteStoryline(token, treeId, storylineId))),
      writeEntry: (treeId: string, storylineId: string, entry: WrittenNode) =>
        run(async (token) => {
          const saved = await createEntry(token, treeId, storylineId, entry);
          wrote(saved.tree);
          return saved;
        }, UNFILLED.form),
      changeEntry: (treeId: string, nodeId: string, entry: WrittenNode) =>
        run(
          async (token) => wrote((await updateEntry(token, treeId, nodeId, entry)).tree),
          UNFILLED.form,
        ),
      removeEntry: (treeId: string, nodeId: string) =>
        run(async (token) => wrote(await deleteEntry(token, treeId, nodeId))),
    };
  }, [idToken, reload]);

  const state = useMemo(
    () => ({ trees, failed, reload, shared, reloadShared, blocked, edits, ...actions }),
    [trees, failed, reload, shared, reloadShared, blocked, edits, actions],
  );
  return <TreesContext value={state}>{children}</TreesContext>;
}

export function useTrees(): TreesState {
  const state = useContext(TreesContext);
  if (!state) throw new Error('useTrees must be used inside <TreesProvider>');
  return state;
}
