import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  TREE_LIMITS,
  type BranchDetail,
  type IncomingInfluence,
  type NewStoryline,
  type NodeDetail,
  type PersonalTreeSummary,
  type UpdateStoryline,
  type WrittenEntrySaved,
  type WrittenNode,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
import {
  causeLink,
  GraphService,
  writtenRef,
  writtenStats,
  type WrittenBranch,
} from '../graph/graph.service.js';
import {
  TreeStore,
  type StoredNode,
  type StoredNodeText,
  type StoredStoryline,
  type StoredTree,
} from './tree-store.js';
import { TreesService } from './trees.service.js';
import { toBranch } from './written.js';

/** How many points of a cause are shown beside the entry it led to, as on a public entry. */
const CAUSE_POINTS = 3;

const noSuchStoryline = () => new NotFoundException('No such storyline');
const noSuchEntry = () => new NotFoundException('No such entry');

/** The entry with this id, and the storyline on the tree that it is in. */
function locate(tree: StoredTree, nodeId: string) {
  for (const storyline of tree.storylines) {
    const node = storyline.nodes.find((candidate) => candidate.id === nodeId);
    if (node) return { storyline, node };
  }
  return null;
}

/** An entry as sent, split into what the scene draws and what is read when it is opened. */
function split(id: string, entry: WrittenNode, now: string): { node: StoredNode; text: StoredNodeText } {
  return {
    node: {
      id,
      headline: entry.headline,
      occurredOn: entry.occurredOn,
      occurredUntil: entry.occurredUntil === entry.occurredOn ? null : entry.occurredUntil,
      causes: entry.causes.map((cause) => cause.nodeId),
    },
    text: {
      id,
      points: entry.points,
      causeNotes: entry.causes.filter((cause) => cause.note !== ''),
      updatedAt: now,
    },
  };
}

const sameNode = (a: StoredNode, b: StoredNode) =>
  a.headline === b.headline &&
  a.occurredOn === b.occurredOn &&
  a.occurredUntil === b.occurredUntil &&
  a.causes.length === b.causes.length &&
  a.causes.every((cause, index) => cause === b.causes[index]);

/**
 * The storylines a person writes on their own tree. The owner edits them
 * directly: there is no proposal and no review, and whoever else reads them
 * is told so. Entries run in the order of their dates, so one can be added
 * anywhere in the past and nothing needs renumbering.
 */
@Injectable()
export class StorylinesService {
  constructor(
    private readonly trees: TreesService,
    private readonly store: TreeStore,
    private readonly graph: GraphService,
  ) {}

  /** Starts a storyline with its first entry. */
  async create(account: Account, treeId: string, body: NewStoryline): Promise<WrittenEntrySaved> {
    const now = new Date().toISOString();
    const storylineId = uuidv7();
    const { node, text } = split(uuidv7(), body.first, now);
    const tree = await this.trees.change(
      account,
      treeId,
      (current) => {
        this.trees.requireRoom(current);
        const storyline: StoredStoryline = {
          id: storylineId,
          title: body.title,
          color: body.color,
          status: body.status,
          nodes: [node],
        };
        this.checkCauses(current, storylineId, node);
        return { ...current, storylines: [...current.storylines, storyline], updatedAt: now };
      },
      text,
    );
    return { storylineId, nodeId: node.id, tree };
  }

  /** Changes a storyline's title, colour, or whether it is still going. */
  async update(
    account: Account,
    treeId: string,
    storylineId: string,
    { title, color, status }: UpdateStoryline,
  ): Promise<PersonalTreeSummary> {
    return this.trees.change(account, treeId, (tree) =>
      this.withStoryline(tree, storylineId, (storyline) => ({
        ...storyline,
        title: title ?? storyline.title,
        color: color ?? storyline.color,
        status: status ?? storyline.status,
      })),
    );
  }

  /** Deletes a storyline with all its entries, and the links that led from them. */
  async delete(account: Account, treeId: string, storylineId: string): Promise<PersonalTreeSummary> {
    return this.trees.change(account, treeId, (tree) => {
      const gone = tree.storylines.find((storyline) => storyline.id === storylineId);
      if (!gone) throw noSuchStoryline();
      return withoutCauses(
        {
          ...tree,
          storylines: tree.storylines.filter((storyline) => storyline !== gone),
          updatedAt: new Date().toISOString(),
        },
        new Set(gone.nodes.map((node) => node.id)),
      );
    });
  }

  /** Adds an entry. Its date decides where in the storyline it goes. */
  async addNode(
    account: Account,
    treeId: string,
    storylineId: string,
    body: WrittenNode,
  ): Promise<WrittenEntrySaved> {
    const { node, text } = split(uuidv7(), body, new Date().toISOString());
    const tree = await this.trees.change(
      account,
      treeId,
      (current) =>
        this.withStoryline(current, storylineId, (storyline) => {
          if (storyline.nodes.length >= TREE_LIMITS.nodes) {
            throw new UnprocessableEntityException(
              `This storyline is full: it holds ${TREE_LIMITS.nodes} entries`,
            );
          }
          this.checkCauses(current, storylineId, node);
          return { ...storyline, nodes: [...storyline.nodes, node] };
        }),
      text,
    );
    return { storylineId, nodeId: node.id, tree };
  }

  /** Replaces an entry with what was sent. */
  async updateNode(
    account: Account,
    treeId: string,
    nodeId: string,
    body: WrittenNode,
  ): Promise<WrittenEntrySaved> {
    const { node, text } = split(nodeId, body, new Date().toISOString());
    let storylineId = '';
    const tree = await this.trees.change(
      account,
      treeId,
      (current) => {
        const found = locate(current, nodeId);
        if (!found) throw noSuchEntry();
        storylineId = found.storyline.id;
        // Only the text changed, which the scene does not draw: the tree stays as it is.
        if (sameNode(found.node, node)) return current;
        this.checkCauses(current, storylineId, node);
        this.checkEffects(current, node);
        return this.withStoryline(current, storylineId, (storyline) => ({
          ...storyline,
          nodes: storyline.nodes.map((other) => (other.id === nodeId ? node : other)),
        }));
      },
      text,
    );
    return { storylineId, nodeId, tree };
  }

  /** Deletes an entry. A storyline is never empty, so its last entry goes only with the storyline. */
  async deleteNode(account: Account, treeId: string, nodeId: string): Promise<PersonalTreeSummary> {
    return this.trees.change(account, treeId, (tree) => {
      const found = locate(tree, nodeId);
      if (!found) throw noSuchEntry();
      if (found.storyline.nodes.length === 1) {
        throw new UnprocessableEntityException(
          'This is the storyline’s only entry. Delete the storyline instead',
        );
      }
      return withoutCauses(
        this.withStoryline(tree, found.storyline.id, (storyline) => ({
          ...storyline,
          nodes: storyline.nodes.filter((node) => node.id !== nodeId),
        })),
        new Set([nodeId]),
      );
    });
  }

  /** A storyline with all its entries, newest first, for anybody who may read the tree. */
  async get(account: Account, treeId: string, storylineId: string): Promise<BranchDetail> {
    const { tree } = await this.trees.read(account, treeId);
    const storyline = tree.storylines.find((candidate) => candidate.id === storylineId);
    if (!storyline) throw noSuchStoryline();
    const branch = toBranch(storyline);
    return {
      ...writtenStats(branch),
      nodes: branch.nodes.map(({ causes: _causes, ...node }) => node).reverse(),
      nextBefore: null,
    };
  }

  /** An entry with its text and what led to it, in the shape of a public one. */
  async getNode(account: Account, treeId: string, nodeId: string): Promise<NodeDetail> {
    const { tree } = await this.trees.read(account, treeId);
    const found = locate(tree, nodeId);
    if (!found) throw noSuchEntry();
    const text = await this.store.findNodeText(treeId, nodeId);
    const branches = tree.storylines.map(toBranch);
    const branch = branches.find((candidate) => candidate.id === found.storyline.id)!;
    const at = branch.nodes.findIndex((node) => node.id === nodeId);
    const { causes, ...node } = branch.nodes[at];

    const notes = new Map(text?.causeNotes.map(({ nodeId: id, note }) => [id, note]));
    const incoming: IncomingInfluence[] = [];
    for (const cause of causes) {
      // One that was withdrawn from the site since is left out.
      const from = await this.entry(treeId, branches, cause);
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
      occurredUntil: found.node.occurredUntil,
      updatedAt: text?.updatedAt ?? tree.updatedAt,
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

  /** An entry that is named as a cause: written on this tree, or public. */
  private async entry(treeId: string, branches: readonly WrittenBranch[], nodeId: string) {
    for (const branch of branches) {
      const written = branch.nodes.find((node) => node.id === nodeId);
      if (!written) continue;
      const { causes: _causes, ...node } = written;
      const text = await this.store.findNodeText(treeId, nodeId);
      return {
        branch: writtenRef(branch),
        node: { ...node, points: text?.points.slice(0, CAUSE_POINTS) ?? [] },
      };
    }
    return this.graph.publicEntry(nodeId);
  }

  /** The tree with one storyline changed, and the time of the change. */
  private withStoryline(
    tree: StoredTree,
    storylineId: string,
    change: (storyline: StoredStoryline) => StoredStoryline,
  ): StoredTree {
    if (!tree.storylines.some((storyline) => storyline.id === storylineId)) throw noSuchStoryline();
    return {
      ...tree,
      storylines: tree.storylines.map((storyline) =>
        storyline.id === storylineId ? change(storyline) : storyline,
      ),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Refuses a cause that is not there, that is in the same storyline, whose
   * order already says it came first, or that is dated after what it led to.
   */
  private checkCauses(tree: StoredTree, storylineId: string, node: StoredNode): void {
    for (const cause of node.causes) {
      const written = locate(tree, cause);
      if (written?.storyline.id === storylineId) {
        throw new UnprocessableEntityException(
          'An entry cannot be led to by one in its own storyline: their order already says so',
        );
      }
      const from = written?.node ?? this.graph.publicEntry(cause)?.node;
      if (!from) throw new UnprocessableEntityException('An entry named as a cause no longer exists');
      if (from.occurredOn > node.occurredOn) {
        throw new UnprocessableEntityException(
          `“${from.headline}” happened after this entry, so it cannot have led to it`,
        );
      }
    }
  }

  /** The same rule the other way: an entry cannot move past one it led to. */
  private checkEffects(tree: StoredTree, node: StoredNode): void {
    for (const effect of tree.storylines.flatMap((storyline) => storyline.nodes)) {
      if (effect.causes.includes(node.id) && effect.occurredOn < node.occurredOn) {
        throw new UnprocessableEntityException(
          `This entry led to “${effect.headline}”, so it cannot be dated after it`,
        );
      }
    }
  }
}

/** The tree with every link from these entries taken off the ones they led to. */
function withoutCauses(tree: StoredTree, gone: ReadonlySet<string>): StoredTree {
  return {
    ...tree,
    storylines: tree.storylines.map((storyline) => ({
      ...storyline,
      nodes: storyline.nodes.map((node) =>
        node.causes.some((cause) => gone.has(cause))
          ? { ...node, causes: node.causes.filter((cause) => !gone.has(cause)) }
          : node,
      ),
    })),
  };
}
