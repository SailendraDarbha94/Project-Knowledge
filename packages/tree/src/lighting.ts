import type { Focus } from './focus.js';
import type { PlacedBranch, TreeLayout } from './layout.js';

/**
 * What the pointer is over in the scene. `far` is an event on a neighbouring
 * tree, by its node id, and `realm` the neighbouring tree itself.
 */
export type Hover = { kind: 'node' | 'branch' | 'root' | 'far' | 'realm'; key: string } | null;

export interface Lighting {
  /** Brightness per branch slug; branches not listed burn at 1. */
  branch: Map<string, number>;
  /** Brightness per tag slug; roots not listed burn at their resting level. */
  root: Map<string, number>;
  /** Slug of the branch in focus, when it is part of the scene. */
  focusSlug: string | undefined;
}

export const ROOT_REST_LEVEL = 0.6;

/** How brightly each thread burns, given what the visitor is focused on. */
export function lighting(layout: TreeLayout, focus: Focus): Lighting {
  const branch = new Map<string, number>();
  const root = new Map<string, number>();

  const focusSlug =
    focus.kind === 'branch'
      ? focus.slug
      : focus.kind === 'node'
        ? (layout.nodeById.get(focus.id)?.branch.slug ?? focus.slug)
        : undefined;
  const focused = focusSlug ? layout.branchBySlug.get(focusSlug) : undefined;

  if (focused) {
    const linked = new Set<string>();
    for (const link of layout.links) {
      if (link.fromSlug === focusSlug) linked.add(link.toSlug);
      if (link.toSlug === focusSlug) linked.add(link.fromSlug);
    }
    for (const placed of layout.branches) {
      const slug = placed.branch.slug;
      const related = placed.parentSlug === focusSlug || focused.parentSlug === slug;
      branch.set(
        slug,
        slug === focusSlug ? 1.15 : related ? 0.9 : linked.has(slug) ? 0.5 : 0.16,
      );
    }
    for (const placed of layout.roots) {
      root.set(
        placed.tag.slug,
        focused.branch.tags.includes(placed.tag.slug) ? 0.9 : 0.2,
      );
    }
  } else if (focus.kind === 'tag' && layout.rootBySlug.has(focus.slug)) {
    for (const placed of layout.branches) {
      branch.set(
        placed.branch.slug,
        placed.branch.tags.includes(focus.slug) ? 1.1 : 0.14,
      );
    }
    for (const placed of layout.roots) {
      root.set(placed.tag.slug, placed.tag.slug === focus.slug ? 1.6 : 0.2);
    }
  }

  return { branch, root, focusSlug: focused ? focusSlug : undefined };
}

/** While a branch is in focus its nodes are captioned; its twigs speak up on hover. */
export function showsNodeLabels(
  placed: PlacedBranch,
  focus: Focus,
  light: Lighting,
): boolean {
  return focus.kind === 'branch' && placed.branch.slug === light.focusSlug;
}

/**
 * Whether a storyline's name has a place in this view. Even then it stays
 * out of sight until its thread is pointed at; see `Labels`.
 */
export function showsBranchLabel(
  placed: PlacedBranch,
  focus: Focus,
  light: Lighting,
  /** Slug of the storyline under the pointer, whether on its thread or one of its nodes. */
  hoveredSlug: string | undefined,
): boolean {
  const slug = placed.branch.slug;
  if (focus.kind === 'node') return false;
  if (hoveredSlug === slug) return true;
  // Twigs are named only on hover, to keep the crown uncluttered.
  if (placed.parentSlug) return false;
  if (focus.kind === 'tree') return true;
  if (focus.kind === 'branch') return slug !== light.focusSlug;
  return placed.branch.tags.includes(focus.slug);
}
