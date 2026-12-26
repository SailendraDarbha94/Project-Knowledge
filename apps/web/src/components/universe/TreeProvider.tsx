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
  /** The storyline of each public entry that was opened or is about to be, by the entry's id. */
  storylineOf: ReadonlyMap<string, string>;
  noteEntries: NoteEntries;
}

/** Says which storyline some entries belong to. Ids that are null are skipped. */
export type NoteEntries = (ids: readonly (string | null)[], slug: string) => void;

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

  // An entry's address names the entry and nothing else. A tree draws only the
  // newest entries of each storyline, so of an older one the scene has to be
  // told which thread to look at. Kept for as long as the site is open: it is
  // a line of text each, and stepping back to an entry needs it again.
  const [storylineOf, setStorylineOf] = useState<ReadonlyMap<string, string>>(() => new Map());
  const noteEntries = useCallback<NoteEntries>((ids, slug) => {
    setStorylineOf((known) => {
      const fresh = ids.filter((id): id is string => id !== null && known.get(id) !== slug);
      if (fresh.length === 0) return known;
      const next = new Map(known);
      for (const id of fresh) next.set(id, slug);
      return next;
    });
  }, []);

  const state = useMemo(
    () => ({ tree, show, listing, setListing, storylineOf, noteEntries }),
    [tree, show, listing, storylineOf, noteEntries],
  );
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

/** The storyline a public entry belongs to, when a page or a search result has said. */
export function useStorylineOf(nodeId: string | null): string | undefined {
  const { storylineOf } = useTreeState();
  return nodeId === null ? undefined : storylineOf.get(nodeId);
}

/** For whatever leads to an entry and knows its storyline before the entry's page has loaded. */
export function useNoteEntries(): NoteEntries {
  return useTreeState().noteEntries;
}

/**
 * Rendered by an entry's page to say which storyline it and the entries
 * beside it are in, so the camera stays on their thread when the tree does
 * not draw them. Draws nothing.
 */
export function EntryAnchor({
  id,
  older,
  newer,
  slug,
}: {
  id: string;
  /** The entries before and after it in the storyline, where there are any. */
  older: string | null;
  newer: string | null;
  slug: string;
}) {
  const { noteEntries } = useTreeState();
  useEffect(() => {
    noteEntries([id, older, newer], slug);
  }, [noteEntries, id, older, newer, slug]);
  return null;
}
