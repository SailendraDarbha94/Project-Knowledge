import type { ContentNode, Storyline } from '../db/content.js';

/*
 * What "grew" means. A storyline grows when it gets a new entry, or when an
 * entry it already had gets more points. Both only ever happen at known
 * places: nothing is inserted between two entries (docs/ARCHITECTURE.md,
 * section 4), so an entry keeps its position, and a list of how many points
 * each entry had is enough to tell later what was added.
 *
 * The content carries no record of when it changed, only the dates of the
 * events themselves. So nothing here asks "since when": it compares the
 * storyline as it is with the storyline as a reader last saw it.
 */

/** A storyline as a follower remembers it: the number of points of each entry, oldest entry first. */
export const shapeOf = (storyline: Storyline): number[] =>
  storyline.nodes.map((node) => node.points.length);

export interface StorylineGrowth {
  /** Entries that were not there, oldest first. */
  newEntries: ContentNode[];
  /** Entries that were, and have more points now, oldest first. */
  grownEntries: { node: ContentNode; newPoints: number }[];
}

/** What a storyline holds beyond the shape somebody last saw. */
export function growthSince(storyline: Storyline, seen: readonly number[]): StorylineGrowth {
  return {
    newEntries: storyline.nodes.slice(seen.length),
    grownEntries: storyline.nodes.slice(0, seen.length).flatMap((node, at) => {
      const newPoints = node.points.length - seen[at];
      return newPoints > 0 ? [{ node, newPoints }] : [];
    }),
  };
}

export const sameShape = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((points, at) => points === b[at]);
