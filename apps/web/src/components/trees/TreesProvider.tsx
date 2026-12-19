'use client';

import type { PersonalTreeSummary } from '@yggdrasil/shared';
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
  createTree,
  deleteTree,
  explainTreeError,
  listTrees,
  pinBranch,
  renameTree,
  unpinBranch,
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
}

const TreesContext = createContext<TreesState | null>(null);

/**
 * The signed-in person's own trees, and what they may do with them. Fetched
 * in the browser once it knows who is signed in, so nothing personal is ever
 * in the page's shared HTML. The header, the pin button on a storyline and a
 * tree's own page all read the same copy, so a pin made in one shows in the
 * others at once.
 */
export function TreesProvider({ children }: { children: ReactNode }) {
  const { account, idToken } = useAccount();
  // Changes when somebody else signs in, not only when someone signs out.
  const who = account.status === 'signedIn' ? account.email : null;
  const [trees, setTrees] = useState<PersonalTreeSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Guards against an answer for whoever was signed in before. */
  const turn = useRef(0);

  useEffect(() => {
    const mine = ++turn.current;
    setTrees(null);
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

  const actions = useMemo(() => {
    const run = async <T,>(work: (token: string) => Promise<T>): Promise<T> => {
      try {
        return await work(await idToken());
      } catch (error) {
        throw explainTreeError(error);
      }
    };
    const put = (changed: PersonalTreeSummary) =>
      setTrees((all) => all && all.map((tree) => (tree.id === changed.id ? changed : tree)));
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
    };
  }, [idToken]);

  const state = useMemo(
    () => ({ trees, failed, reload, ...actions }),
    [trees, failed, reload, actions],
  );
  return <TreesContext value={state}>{children}</TreesContext>;
}

export function useTrees(): TreesState {
  const state = useContext(TreesContext);
  if (!state) throw new Error('useTrees must be used inside <TreesProvider>');
  return state;
}
