import type { WrittenBranch } from '../graph/graph.service.js';
import type { StoredNode, StoredStoryline } from './tree-store.js';

/** By date; the id, which runs with time, settles two entries of one day by which was written first. */
const byDate = (a: StoredNode, b: StoredNode) =>
  a.occurredOn < b.occurredOn
    ? -1
    : a.occurredOn > b.occurredOn
      ? 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;

/** A storyline's entries, oldest first. Their order comes from their dates and is never stored. */
export const inOrder = (nodes: readonly StoredNode[]): StoredNode[] => [...nodes].sort(byDate);

/** A written storyline in the shape the tree draws, its entries numbered from the oldest. */
export function toBranch(storyline: StoredStoryline): WrittenBranch {
  return {
    id: storyline.id,
    title: storyline.title,
    color: storyline.color,
    status: storyline.status,
    nodes: inOrder(storyline.nodes).map((node, index) => ({
      id: node.id,
      seq: index + 1,
      headline: node.headline,
      occurredOn: node.occurredOn,
      causes: node.causes,
    })),
  };
}
