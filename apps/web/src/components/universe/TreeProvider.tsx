'use client';

import type { TreeSnapshot } from '@yggdrasil/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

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
}

const TreeContext = createContext<TreeState | null>(null);

function useTreeState(): TreeState {
  const state = useContext(TreeContext);
  if (!state) throw new Error('The tree is only known inside <TreeProvider>');
  return state;
}

/**
 * Holds the tree the scene is drawing. The scene sits in the root layout,
 * above every page, so it cannot be handed a tree by the page being shown;
 * each page names its tree with `<TreeAnchor>` instead.
 *
 * A tree is swapped only when it has to be. A reader who opens a storyline
 * from the Now tree stays on the Now tree; the storyline's own realm takes
 * over only when the tree on screen does not show it.
 */
export function TreeProvider({ children }: { children: ReactNode }) {
  const [tree, setTree] = useState<TreeSnapshot | null>(null);

  const show = useCallback((next: TreeSnapshot, keep?: Keep) => {
    setTree((current) => {
      if (!current) return next;
      // The same tree fetched again: redrawing it would only rebuild the scene.
      if (current.realm === next.realm) return current;
      if (keep?.any) return current;
      if (keep?.branch && current.branches.some((b) => b.slug === keep.branch)) return current;
      if (keep?.tag && current.tags.some((t) => t.slug === keep.tag)) return current;
      return next;
    });
  }, []);

  const state = useMemo(() => ({ tree, show }), [tree, show]);
  return <TreeContext value={state}>{children}</TreeContext>;
}

/** The tree on screen. Null until the first page has named one. */
export function useTree(): TreeSnapshot | null {
  return useTreeState().tree;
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
