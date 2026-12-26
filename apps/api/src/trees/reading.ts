import { NotFoundException } from '@nestjs/common';
import type { BranchDetail, IncomingInfluence, NodeDetail } from '@yggdrasil/shared';
import {
  causeLink,
  writtenRef,
  writtenStats,
  type GraphService,
  type WrittenBranch,
} from '../graph/graph.service.js';
import type { StoredNodeText, StoredStoryline } from './tree-store.js';
import { toBranch } from './written.js';

/** How many points of a cause are shown beside the entry it led to, as on a public entry. */
const CAUSE_POINTS = 3;

export const noSuchStoryline = () => new NotFoundException('No such storyline');
export const noSuchEntry = () => new NotFoundException('No such entry');

/** What is written on a tree, wherever it is kept: with the tree itself, or in its published copy. */
export interface WrittenSource {
  storylines: readonly StoredStoryline[];
  /** Stands in for the time of an entry's last change when its text is missing. */
  updatedAt: string;
  /** An entry's text. Null when there is none. */
  textOf(nodeId: string): Promise<StoredNodeText | null>;
}

/** A written storyline with all its entries, newest first, in the shape of a public one. */
export function readStoryline(source: WrittenSource, storylineId: string): BranchDetail {
  const storyline = source.storylines.find((candidate) => candidate.id === storylineId);
  if (!storyline) throw noSuchStoryline();
  const branch = toBranch(storyline);
  return {
    ...writtenStats(branch),
    nodes: branch.nodes.map(({ causes: _causes, ...node }) => node).reverse(),
    nextBefore: null,
    // What a person wrote on their own tree is not sent to the model that writes recaps.
    recap: false,
  };
}

/** A written entry with its text and what led to it, in the shape of a public one. */
export async function readEntry(
  source: WrittenSource,
  graph: GraphService,
  nodeId: string,
): Promise<NodeDetail> {
  const branches = source.storylines.map(toBranch);
  const branch = branches.find((candidate) => candidate.nodes.some((node) => node.id === nodeId));
  if (!branch) throw noSuchEntry();
  const at = branch.nodes.findIndex((node) => node.id === nodeId);
  const { causes, ...node } = branch.nodes[at];
  const stored = source.storylines
    .find((storyline) => storyline.id === branch.id)!
    .nodes.find((candidate) => candidate.id === nodeId)!;
  const text = await source.textOf(nodeId);

  const notes = new Map(text?.causeNotes.map(({ nodeId: id, note }) => [id, note]));
  const incoming: IncomingInfluence[] = [];
  for (const cause of causes) {
    // One that was withdrawn from the site since is left out.
    const from = await causeEntry(source, graph, branches, cause);
    if (!from) continue;
    const { id, weight } = causeLink(cause, nodeId);
    incoming.push({
      id,
      weight,
      summary: notes.get(cause) ?? '',
      fromBranch: from.branch,
      fromNode: from.node,
    });
  }

  return {
    ...node,
    occurredUntil: stored.occurredUntil,
    updatedAt: text?.updatedAt ?? source.updatedAt,
    provenance: 'personal',
    branch: writtenRef(branch),
    isHead: branch.status === 'active' && at === branch.nodes.length - 1,
    points: text?.points ?? [],
    media: [],
    tags: [],
    upvotes: 0,
    questionCount: 0,
    questions: [],
    incoming,
    outgoing: branches.flatMap((other) =>
      other.nodes
        .filter((effect) => effect.causes.includes(nodeId))
        .map(({ causes: _causes, ...effect }) => ({
          id: causeLink(nodeId, effect.id).id,
          toBranch: writtenRef(other),
          toNode: effect,
        })),
    ),
    olderNodeId: branch.nodes[at - 1]?.id ?? null,
    newerNodeId: branch.nodes[at + 1]?.id ?? null,
  };
}

/** An entry that is named as a cause: written on the same tree, or public. */
async function causeEntry(
  source: WrittenSource,
  graph: GraphService,
  branches: readonly WrittenBranch[],
  nodeId: string,
) {
  for (const branch of branches) {
    const written = branch.nodes.find((node) => node.id === nodeId);
    if (!written) continue;
    const { causes: _causes, ...node } = written;
    const text = await source.textOf(nodeId);
    return {
      branch: writtenRef(branch),
      node: { ...node, points: text?.points.slice(0, CAUSE_POINTS) ?? [] },
    };
  }
  return graph.publicEntry(nodeId);
}
