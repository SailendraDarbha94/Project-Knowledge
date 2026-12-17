/**
 * Where the reader is. The website keeps this in the address bar and the
 * browser's history; the app keeps a trail of what was opened, which the back
 * gesture walks. The scene follows the last entry: each is a camera pose.
 */
import type { Focus } from '@yggdrasil/tree';

/** What was opened, oldest first. Empty on the tree itself. */
export type Trail = readonly Focus[];

export type NavAction =
  /** Open a storyline, an entry or a tag. */
  | { type: 'open'; focus: Focus }
  /** Step back to what was open before. */
  | { type: 'back' }
  /** Close an entry, landing on the storyline it belongs to. */
  | { type: 'close-node'; branchSlug: string }
  /** Back to the whole tree. */
  | { type: 'home' };

/** A trail this long is someone wandering; nobody steps back through more. */
const MAX_TRAIL = 40;

const TREE: Focus = { kind: 'tree' };

export function currentFocus(trail: Trail): Focus {
  return trail[trail.length - 1] ?? TREE;
}

function same(a: Focus, b: Focus): boolean {
  if (a.kind !== b.kind) return false;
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
      return [{ kind: 'branch', slug: action.branchSlug }];
    case 'home':
      return [];
  }
}
