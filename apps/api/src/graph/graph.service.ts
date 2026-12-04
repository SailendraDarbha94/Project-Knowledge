import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BranchDetail,
  BranchNodesQuery,
  BranchRef,
  BranchSort,
  NodeDetail,
  NodeSummary,
  Tag,
  TagBranches,
  TagBranchesQuery,
  TreeSnapshot,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { ascending, descending, type ContentIndex } from '../db/content-index.js';
import type { ContentNode, Storyline } from '../db/content.js';
import { ContentService } from '../db/content.service.js';

/** The landing scene is capped so its payload and draw calls stay bounded however large the graph grows. */
const TREE_BRANCHES = 24;
const TREE_TWIGS = 48;
const TREE_NODES_PER_BRANCH = 8;
const TREE_TAGS = 12;
const NODE_QUESTIONS = 5;
const INFLUENCE_POINTS = 3;

const cursorSchema = z.tuple([z.number().int(), z.uuid()]);

function encodeCursor(value: number, id: string): string {
  return Buffer.from(JSON.stringify([value, id])).toString('base64url');
}

function decodeCursor(cursor: string): [number, string] {
  try {
    return cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

const head = (storyline: Storyline) => storyline.nodes.at(-1)!;

const summary = (node: ContentNode): NodeSummary => ({
  id: node.id,
  seq: node.seq,
  headline: node.headline,
  occurredOn: node.occurredOn,
});

const ref = (storyline: Storyline): BranchRef => ({
  id: storyline.id,
  slug: storyline.slug,
  title: storyline.title,
  color: storyline.color,
});

/** The newest few nodes of a storyline, newest first. */
const recent = (storyline: Storyline) =>
  storyline.nodes.slice(-TREE_NODES_PER_BRANCH).reverse();

function sortValue(storyline: Storyline, sort: BranchSort): number {
  if (sort === 'entries') return storyline.nodes.length;
  if (sort === 'watchers') return storyline.watcherCount;
  return storyline.updates7d;
}

function stats(index: ContentIndex, storyline: Storyline) {
  return {
    ...ref(storyline),
    status: storyline.status,
    tags: index.tagsOf(storyline),
    nodeCount: storyline.nodes.length,
    watcherCount: storyline.watcherCount,
    updates7d: storyline.updates7d,
    lastActivityAt: storyline.lastActivityAt,
    headNodeId: head(storyline).id,
  };
}

/**
 * Every public read. Each is worked out from the content held in memory, so
 * none of them touches the database; the methods are async only because the
 * callers should not have to care.
 */
@Injectable()
export class GraphService {
  constructor(private readonly content: ContentService) {}

  /**
   * The landing scene: the most recently active storylines, running or
   * concluded, the merged threads that flow into them (drawn as twigs), the
   * links between them and the top tags.
   */
  async getTree(): Promise<TreeSnapshot> {
    const index = this.content.current();

    const listed = index.storylines
      .filter((storyline) => storyline.status !== 'merged')
      .sort(
        (a, b) => descending(a.lastActivityAt, b.lastActivityAt) || descending(a.id, b.id),
      )
      .slice(0, TREE_BRANCHES);
    const shown = new Map<string, ContentNode>();
    for (const storyline of listed) {
      for (const node of recent(storyline)) shown.set(node.id, node);
    }

    // A merged thread hangs off the node its last entry fed into.
    const links = index.storylines
      .filter((storyline) => storyline.status === 'merged')
      .flatMap((storyline) =>
        index
          .outgoing(head(storyline).id)
          .filter((influence) => shown.has(influence.toNodeId))
          .map((influence) => ({ storyline, influence })),
      )
      .sort(
        (a, b) =>
          b.influence.weight - a.influence.weight || descending(a.storyline.id, b.storyline.id),
      )
      .slice(0, TREE_TWIGS);
    // A thread that feeds several nodes is drawn once, at its strongest link.
    const twigs = new Map<string, { storyline: Storyline; attachToNodeId: string }>();
    for (const { storyline, influence } of links) {
      if (!twigs.has(storyline.id)) {
        twigs.set(storyline.id, { storyline, attachToNodeId: influence.toNodeId });
      }
    }
    for (const { storyline } of twigs.values()) {
      for (const node of recent(storyline)) shown.set(node.id, node);
    }

    const placed = [
      ...listed.map((storyline) => ({ storyline, attachToNodeId: null })),
      ...twigs.values(),
    ];

    return {
      generatedAt: new Date().toISOString(),
      branches: placed.map(({ storyline, attachToNodeId }) => ({
        ...stats(index, storyline),
        attachToNodeId,
        nodes: recent(storyline).map(summary),
      })),
      influences: index.influences
        .filter((influence) => shown.has(influence.fromNodeId) && shown.has(influence.toNodeId))
        .map(({ id, fromNodeId, toNodeId, weight, summary: text }) => ({
          id,
          fromNodeId,
          toNodeId,
          weight,
          summary: text,
        })),
      tags: index.topTags(TREE_TAGS),
      provenance: [...new Set([...shown.values()].map((node) => node.provenance))].sort(),
    };
  }

  async getBranch(slug: string, query: BranchNodesQuery): Promise<BranchDetail> {
    const index = this.content.current();
    const storyline = index.storyline(slug);
    if (!storyline) throw new NotFoundException(`No branch "${slug}"`);

    const { before, limit } = query;
    const older = before ? storyline.nodes.filter((node) => node.seq < before) : storyline.nodes;
    // One more than asked for, to learn whether there is a further page.
    const rows = older.slice(-(limit + 1)).reverse();
    const page = rows.slice(0, limit);

    return {
      ...stats(index, storyline),
      nodes: page.map(summary),
      nextBefore: rows.length > limit ? page.at(-1)!.seq : null,
    };
  }

  async getNode(id: string): Promise<NodeDetail> {
    const index = this.content.current();
    const located = index.locate(id);
    if (!located) throw new NotFoundException(`No node "${id}"`);
    const { storyline, node } = located;

    return {
      ...summary(node),
      occurredUntil: node.occurredUntil,
      updatedAt: node.updatedAt,
      provenance: node.provenance,
      branch: ref(storyline),
      isHead: storyline.status === 'active' && head(storyline).id === node.id,
      points: node.points,
      media: node.media,
      tags: node.tags
        .map((slug) => ({ slug, name: index.tag(slug)?.name ?? slug }))
        .sort((a, b) => ascending(a.name, b.name)),
      upvotes: node.upvotes,
      questionCount: node.questions.length,
      questions: [...node.questions]
        .sort((a, b) => b.upvotes - a.upvotes || descending(a.id, b.id))
        .slice(0, NODE_QUESTIONS),
      incoming: index.incoming(id).map((influence) => {
        const from = index.locate(influence.fromNodeId)!;
        return {
          id: influence.id,
          weight: influence.weight,
          summary: influence.summary,
          fromBranch: ref(from.storyline),
          fromNode: {
            ...summary(from.node),
            points: from.node.points.slice(0, INFLUENCE_POINTS),
          },
        };
      }),
      outgoing: index.outgoing(id).map((influence) => {
        const to = index.locate(influence.toNodeId)!;
        return { id: influence.id, toBranch: ref(to.storyline), toNode: summary(to.node) };
      }),
      // Nodes are numbered from 1 without gaps, so a node's neighbours sit beside it.
      olderNodeId: storyline.nodes[node.seq - 2]?.id ?? null,
      newerNodeId: storyline.nodes[node.seq]?.id ?? null,
    };
  }

  async listTags(): Promise<Tag[]> {
    return this.content.current().topTags(TREE_TAGS);
  }

  /** Storylines under a tag, running or concluded, paged on the chosen counter. */
  async getTagBranches(slug: string, query: TagBranchesQuery): Promise<TagBranches> {
    const index = this.content.current();
    const tag = index.tag(slug);
    if (!tag) throw new NotFoundException(`No tag "${slug}"`);

    const value = (storyline: Storyline) => sortValue(storyline, query.sort);
    const after = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = [...index.storylinesTagged(slug)]
      .sort((a, b) => value(b) - value(a) || descending(a.id, b.id))
      // The cursor names the last storyline already sent: carry on after it.
      .filter(
        (storyline) =>
          !after ||
          value(storyline) < after[0] ||
          (value(storyline) === after[0] && storyline.id < after[1]),
      );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);

    return {
      tag: { ...tag },
      sort: query.sort,
      items: page.map((storyline) => ({
        ...stats(index, storyline),
        headNode: summary(head(storyline)),
      })),
      nextCursor:
        rows.length > query.limit && last ? encodeCursor(value(last), last.id) : null,
    };
  }
}
