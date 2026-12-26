/**
 * Where the reader is. The website keeps this in the address bar and the
 * browser's history; the app keeps a trail of what was opened, which the back
 * gesture walks. The scene follows the last entry: each is a camera pose.
 */
import type { TreeSnapshot } from '@yggdrasil/shared';
import type { Focus, TreeRef } from '@yggdrasil/tree';
import type { Hit } from './scene/picking';

/** What was opened, oldest first. Empty on the tree itself. */
export type Trail = readonly Focus[];

export type NavAction =
  /** Open a storyline, an entry or a tag. */
  | { type: 'open'; focus: Focus }
  /** Step back to what was open before. */
  | { type: 'back' }
  /** Close an entry, landing on the storyline it belongs to, on the personal tree it is written on if any. */
  | { type: 'close-node'; branchSlug: string; on?: TreeRef }
  /** Back to the whole tree. */
  | { type: 'home' }
  /**
   * The reader signed out: what was written on personal trees is no longer theirs to step back to.
   * What somebody published still is.
   */
  | { type: 'signed-out' };

/** A trail this long is someone wandering; nobody steps back through more. */
const MAX_TRAIL = 40;

const TREE: Focus = { kind: 'tree' };

/** What a focus says about the personal tree, or the published copy of one, that it is read through. */
const through = ({ id, published }: TreeRef) =>
  published ? { treeId: id, published } : { treeId: id };

/** A storyline to open. `on` is given for one that is written on a personal tree. */
export const branchFocus = (slug: string, on?: TreeRef): Focus => ({
  kind: 'branch',
  slug,
  ...(on && through(on)),
});

/** An entry to open. `on` is given for one that is written on a personal tree, with its storyline. */
export const nodeFocus = (id: string, slug?: string, on?: TreeRef): Focus =>
  on ? { kind: 'node', id, slug, ...through(on) } : { kind: 'node', id };

/** The personal tree that what is open is written on. Null for anything public. */
export function writtenOn(focus: Focus): TreeRef | null {
  if ((focus.kind !== 'branch' && focus.kind !== 'node') || !focus.treeId) return null;
  return { id: focus.treeId, ...(focus.published ? { published: true } : {}) };
}

/**
 * What a tap on the scene opens. On a personal tree some storylines are
 * written there and are read through it; the others are the public ones.
 */
export function focusOn(
  hit: Hit,
  tree: Pick<TreeSnapshot, 'personal' | 'branches'> | undefined,
): Focus {
  if (hit.kind === 'root') return { kind: 'tag', slug: hit.slug };
  // An event on a neighbouring tree is a public entry. Its own realm's tree
  // takes over once the entry is on show.
  if (hit.kind === 'far') return { kind: 'node', id: hit.id };
  // A neighbouring tree is not something to open over this one: the app goes there.
  if (hit.kind === 'realm') return TREE;
  if (!tree?.personal) return hit;
  const branch = tree.branches.find((candidate) =>
    hit.kind === 'branch'
      ? candidate.slug === hit.slug
      : candidate.nodes.some((node) => node.id === hit.id),
  );
  if (!branch?.written) return hit;
  return hit.kind === 'branch'
    ? branchFocus(branch.slug, tree.personal)
    : nodeFocus(hit.id, branch.slug, tree.personal);
}

export function currentFocus(trail: Trail): Focus {
  return trail[trail.length - 1] ?? TREE;
}

function same(a: Focus, b: Focus): boolean {
  if (a.kind !== b.kind) return false;
  // What is written on a tree and what is in its published copy are two things to read.
  if (writtenOn(a)?.id !== writtenOn(b)?.id) return false;
  if (a.kind === 'branch' || a.kind === 'tag') return a.slug === (b as typeof a).slug;
  if (a.kind === 'node') return a.id === (b as typeof a).id;
  return true;
}

export function navigate(trail: Trail, action: NavAction): Trail {
  switch (action.type) {
    case 'open': {
      if (action.focus.kind === 'tree') return [];
      if (same(currentFocus(trail), action.focus)) return trail;
      // Stepping to the thing just left is going back, not going deeper.
      const previous = trail[trail.length - 2];
      if (previous && same(previous, action.focus)) return trail.slice(0, -1);
      return [...trail, action.focus].slice(-MAX_TRAIL);
    }
    case 'back':
      return trail.slice(0, -1);
    case 'close-node':
      return [branchFocus(action.branchSlug, action.on)];
    case 'home':
      return [];
    case 'signed-out':
      return trail.filter((focus) => !writtenOn(focus) || writtenOn(focus)?.published);
  }
}
