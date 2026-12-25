'use client';

import type { TreeSnapshot } from '@yggdrasil/shared';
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

/** When the tree already on screen may stay, although the page names another. */
export interface Keep {
  /** It shows this storyline. */
  branch?: string;
  /** It has this tag as a root. */
  tag?: string;
  /** Any tree will do: the page has nothing of its own to show. */
  any?: boolean;
}

interface TreeState {
  tree: TreeSnapshot | null;
  show: (tree: TreeSnapshot, keep?: Keep) => void;
  /** Whether the page is a list of trees, with one behind it that it is not about. */
  listing: boolean;
  setListing: (listing: boolean) => void;
}

const TreeContext = createContext<TreeState | null>(null);

function useTreeState(): TreeState {
  const state = useContext(TreeContext);
  if (!state) throw new Error('The tree is only known inside <TreeProvider>');
  return state;
}

/** Whether two snapshots are of one tree: the same realm's, the Now tree, or the same personal tree. */
function sameTree(a: TreeSnapshot, b: TreeSnapshot): boolean {
  return a.realm === b.realm && (a.personal?.id ?? null) === (b.personal?.id ?? null);
}

/**
 * Holds the tree the scene is drawing. The scene sits in the root layout,
 * above every page, so it cannot be handed a tree by the page being shown;
 * each page names its tree with `<TreeAnchor>` instead.
 *
 * A tree is swapped only when it has to be. A reader who opens a storyline
 * from the Now tree stays on the Now tree; the storyline's own realm takes
 * over only when the tree on screen does not show it. The same goes for a
 * reader's own tree: a storyline pinned to it opens on it.
 */
export function TreeProvider({ children }: { children: ReactNode }) {
  const { account } = useAccount();
  const [tree, setTree] = useState<TreeSnapshot | null>(null);
  /** The last public tree a page named, whether or not it was put on screen. */
  const named = useRef<TreeSnapshot | null>(null);

  const show = useCallback((next: TreeSnapshot, keep?: Keep) => {
    if (!next.personal) named.current = next;
    setTree((current) => {
      if (!current) return next;
      if (sameTree(current, next)) {
        // The same tree fetched again: redrawing it would only rebuild the
        // scene. A personal tree is the exception once something was pinned
        // to it or taken off, which its time of last change says.
        return next.personal && next.personal.updatedAt !== current.personal?.updatedAt
          ? next
          : current;
      }
      if (keep?.any) return current;
      if (keep?.branch && current.branches.some((b) => b.slug === keep.branch)) return current;
      if (keep?.tag && current.tags.some((t) => t.slug === keep.tag)) return current;
      return next;
    });
  }, []);

  // A personal tree goes from the screen with the person who could read it,
  // also when the page over it is a public storyline's. A published copy is
  // for anybody, so it stays.
  const signedOut = account.status === 'signedOut';
  useEffect(() => {
    if (signedOut) {
      setTree((current) =>
        current?.personal && !current.personal.published ? named.current : current,
      );
    }
  }, [signedOut]);

  const [listing, setListing] = useState(false);
  const state = useMemo(() => ({ tree, show, listing, setListing }), [tree, show, listing]);
  return <TreeContext value={state}>{children}</TreeContext>;
}

/** The tree on screen. Null until the first page has named one. */
export function useTree(): TreeSnapshot | null {
  return useTreeState().tree;
}

/** Whether the page lists the trees people published, whatever tree stands behind it. */
export function useListing(): boolean {
  return useTreeState().listing;
}

/** Rendered by the page that lists published trees, so the header can say so. Draws nothing. */
export function ListingTrees() {
  const { setListing } = useTreeState();
  useEffect(() => {
    setListing(true);
    return () => setListing(false);
  }, [setListing]);
  return null;
}

/** For a page that fetches its tree in the browser, as a personal tree's must. */
export function useShowTree(): TreeState['show'] {
  return useTreeState().show;
}

/** Rendered by a page to say which tree belongs behind it. Draws nothing. */
export function TreeAnchor({ tree, keep }: { tree: TreeSnapshot; keep?: Keep }) {
  const { show } = useTreeState();
  const { branch, tag, any } = keep ?? {};
  useEffect(() => {
    show(tree, { branch, tag, any });
  }, [show, tree, branch, tag, any]);
  return null;
}
