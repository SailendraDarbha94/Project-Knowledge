import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BranchDetail,
  BranchNodesQuery,
  BranchSort,
  NodeDetail,
  NodeSummary,
  Tag,
  TagBranches,
  TagBranchesQuery,
  TreeSnapshot,
} from '@yggdrasil/shared';
import { and, asc, desc, eq, gt, inArray, lt, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { DB } from '../db/db.module.js';
import {
  branches,
  branchTags,
  influences,
  nodes,
  nodeTags,
  questions,
  tags,
  users,
} from '../db/schema.js';

/** The landing scene is capped so its payload and draw calls stay bounded however large the graph grows. */
const TREE_BRANCHES = 24;
const TREE_TWIGS = 48;
const TREE_NODES_PER_BRANCH = 8;
const TREE_TAGS = 12;
const NODE_QUESTIONS = 5;
const INFLUENCE_POINTS = 3;

type BranchRow = typeof branches.$inferSelect;

const nodeSummaryColumns = {
  id: nodes.id,
  seq: nodes.seq,
  headline: nodes.headline,
  occurredOn: nodes.occurredOn,
};

const branchRefColumns = {
  id: branches.id,
  slug: branches.slug,
  title: branches.title,
  color: branches.color,
};

const SORT_COLUMNS = {
  activity: branches.updates7d,
  entries: branches.nodeCount,
  watchers: branches.watcherCount,
} satisfies Record<BranchSort, unknown>;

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

@Injectable()
export class GraphService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * The landing scene: the most recently active storylines, running or
   * concluded, the merged threads that flow into them (drawn as twigs), the
   * links between them and the top tags.
   */
  async getTree(): Promise<TreeSnapshot> {
    const active = await this.db
      .select()
      .from(branches)
      .where(ne(branches.status, 'merged'))
      .orderBy(desc(branches.lastActivityAt), desc(branches.id))
      .limit(TREE_BRANCHES);
    const activeNodes = await this.recentNodes(active.map((b) => b.id));

    const twigRows = activeNodes.length
      ? await this.db
          .select({ branch: branches, attachToNodeId: influences.toNodeId })
          .from(branches)
          .innerJoin(influences, eq(influences.fromNodeId, branches.headNodeId))
          .where(
            and(
              eq(branches.status, 'merged'),
              inArray(
                influences.toNodeId,
                activeNodes.map((n) => n.id),
              ),
            ),
          )
          .orderBy(desc(influences.weight), desc(branches.id))
          .limit(TREE_TWIGS)
      : [];
    // A thread that feeds several nodes is drawn once, at its strongest link.
    const twigs = [
      ...new Map(twigRows.map((row) => [row.branch.id, row])).values(),
    ];
    const twigNodes = await this.recentNodes(twigs.map((t) => t.branch.id));

    const placed = [
      ...active.map((branch) => ({ branch, attachToNodeId: null })),
      ...twigs,
    ];
    const nodeRows = [...activeNodes, ...twigNodes];
    const nodeIds = nodeRows.map((n) => n.id);

    const [tagsByBranch, influenceRows, topTags, provenanceRows] = await Promise.all([
      this.tagSlugsByBranch(placed.map((p) => p.branch.id)),
      nodeIds.length
        ? this.db
            .select({
              id: influences.id,
              fromNodeId: influences.fromNodeId,
              toNodeId: influences.toNodeId,
              weight: influences.weight,
              summary: influences.summary,
            })
            .from(influences)
            .where(
              and(
                inArray(influences.fromNodeId, nodeIds),
                inArray(influences.toNodeId, nodeIds),
              ),
            )
        : [],
      this.listTags(),
      nodeIds.length
        ? this.db
            .selectDistinct({ provenance: nodes.provenance })
            .from(nodes)
            .where(inArray(nodes.id, nodeIds))
        : [],
    ]);

    const nodesByBranch = new Map<string, NodeSummary[]>();
    for (const { branchId, ...node } of nodeRows) {
      const list = nodesByBranch.get(branchId) ?? [];
      list.push(node);
      nodesByBranch.set(branchId, list);
    }

    return {
      generatedAt: new Date().toISOString(),
      branches: placed.map(({ branch, attachToNodeId }) => ({
        ...toBranchStats(branch, tagsByBranch.get(branch.id) ?? []),
        attachToNodeId,
        nodes: nodesByBranch.get(branch.id) ?? [],
      })),
      influences: influenceRows,
      tags: topTags,
      provenance: provenanceRows.map((row) => row.provenance).sort(),
    };
  }

  async getBranch(slug: string, query: BranchNodesQuery): Promise<BranchDetail> {
    const [branch] = await this.db
      .select()
      .from(branches)
      .where(eq(branches.slug, slug))
      .limit(1);
    if (!branch) throw new NotFoundException(`No branch "${slug}"`);

    const [rows, tagsByBranch] = await Promise.all([
      this.db
        .select(nodeSummaryColumns)
        .from(nodes)
        .where(
          and(
            eq(nodes.branchId, branch.id),
            query.before ? lt(nodes.seq, query.before) : undefined,
          ),
        )
        .orderBy(desc(nodes.seq))
        .limit(query.limit + 1),
      this.tagSlugsByBranch([branch.id]),
    ]);
    const page = rows.slice(0, query.limit);

    return {
      ...toBranchStats(branch, tagsByBranch.get(branch.id) ?? []),
      nodes: page,
      nextBefore: rows.length > query.limit ? page.at(-1)!.seq : null,
    };
  }

  async getNode(id: string): Promise<NodeDetail> {
    const [row] = await this.db
      .select({ node: nodes, branch: branches })
      .from(nodes)
      .innerJoin(branches, eq(nodes.branchId, branches.id))
      .where(eq(nodes.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`No node "${id}"`);
    const { node, branch } = row;

    const neighbour = (direction: 'older' | 'newer') =>
      this.db
        .select({ id: nodes.id })
        .from(nodes)
        .where(
          and(
            eq(nodes.branchId, node.branchId),
            direction === 'older'
              ? lt(nodes.seq, node.seq)
              : gt(nodes.seq, node.seq),
          ),
        )
        .orderBy(direction === 'older' ? desc(nodes.seq) : asc(nodes.seq))
        .limit(1);

    const [tagRows, questionRows, incoming, outgoing, older, newer] =
      await Promise.all([
        this.db
          .select({ slug: tags.slug, name: tags.name })
          .from(nodeTags)
          .innerJoin(tags, eq(nodeTags.tagId, tags.id))
          .where(eq(nodeTags.nodeId, id))
          .orderBy(asc(tags.name)),
        this.db
          .select({
            id: questions.id,
            body: questions.body,
            authorHandle: users.handle,
            upvotes: questions.upvotes,
            answerCount: questions.answerCount,
            createdAt: questions.createdAt,
          })
          .from(questions)
          .innerJoin(users, eq(questions.authorId, users.id))
          .where(eq(questions.nodeId, id))
          .orderBy(desc(questions.upvotes), desc(questions.id))
          .limit(NODE_QUESTIONS),
        this.db
          .select({
            id: influences.id,
            weight: influences.weight,
            summary: influences.summary,
            fromBranch: branchRefColumns,
            fromNode: { ...nodeSummaryColumns, points: nodes.points },
          })
          .from(influences)
          .innerJoin(nodes, eq(influences.fromNodeId, nodes.id))
          .innerJoin(branches, eq(nodes.branchId, branches.id))
          .where(eq(influences.toNodeId, id))
          .orderBy(desc(influences.weight), desc(influences.id)),
        this.db
          .select({
            id: influences.id,
            toBranch: branchRefColumns,
            toNode: nodeSummaryColumns,
          })
          .from(influences)
          .innerJoin(nodes, eq(influences.toNodeId, nodes.id))
          .innerJoin(branches, eq(nodes.branchId, branches.id))
          .where(eq(influences.fromNodeId, id))
          .orderBy(desc(influences.weight), desc(influences.id)),
        neighbour('older'),
        neighbour('newer'),
      ]);

    return {
      id: node.id,
      seq: node.seq,
      headline: node.headline,
      occurredOn: node.occurredOn,
      occurredUntil: node.occurredUntil,
      updatedAt: node.updatedAt.toISOString(),
      provenance: node.provenance,
      branch: {
        id: branch.id,
        slug: branch.slug,
        title: branch.title,
        color: branch.color,
      },
      isHead: branch.status === 'active' && branch.headNodeId === node.id,
      points: node.points,
      media: node.media,
      tags: tagRows,
      upvotes: node.upvotes,
      questionCount: node.questionCount,
      questions: questionRows.map((question) => ({
        ...question,
        createdAt: question.createdAt.toISOString(),
      })),
      incoming: incoming.map((influence) => ({
        ...influence,
        fromNode: {
          ...influence.fromNode,
          points: influence.fromNode.points.slice(0, INFLUENCE_POINTS),
        },
      })),
      outgoing,
      olderNodeId: older[0]?.id ?? null,
      newerNodeId: newer[0]?.id ?? null,
    };
  }

  listTags(): Promise<Tag[]> {
    return this.db
      .select({
        slug: tags.slug,
        name: tags.name,
        branchCount: tags.branchCount,
      })
      .from(tags)
      .where(gt(tags.branchCount, 0))
      .orderBy(desc(tags.branchCount), asc(tags.slug))
      .limit(TREE_TAGS);
  }

  /** Storylines under a tag, running or concluded, keyset-paginated on the chosen counter. */
  async getTagBranches(
    slug: string,
    query: TagBranchesQuery,
  ): Promise<TagBranches> {
    const [tag] = await this.db
      .select()
      .from(tags)
      .where(eq(tags.slug, slug))
      .limit(1);
    if (!tag) throw new NotFoundException(`No tag "${slug}"`);

    const sortColumn = SORT_COLUMNS[query.sort];
    const after = query.cursor ? decodeCursor(query.cursor) : null;

    const rows = await this.db
      .select({ branch: branches, headNode: nodeSummaryColumns })
      .from(branchTags)
      .innerJoin(branches, eq(branchTags.branchId, branches.id))
      .innerJoin(nodes, eq(nodes.id, branches.headNodeId))
      .where(
        and(
          eq(branchTags.tagId, tag.id),
          ne(branches.status, 'merged'),
          after
            ? or(
                lt(sortColumn, after[0]),
                and(eq(sortColumn, after[0]), lt(branches.id, after[1])),
              )
            : undefined,
        ),
      )
      .orderBy(desc(sortColumn), desc(branches.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    const tagsByBranch = await this.tagSlugsByBranch(
      page.map((row) => row.branch.id),
    );
    const last = page.at(-1);

    return {
      tag: { slug: tag.slug, name: tag.name, branchCount: tag.branchCount },
      sort: query.sort,
      items: page.map(({ branch, headNode }) => ({
        ...toBranchStats(branch, tagsByBranch.get(branch.id) ?? []),
        headNode,
      })),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(sortValue(last.branch, query.sort), last.branch.id)
          : null,
    };
  }

  /** The newest few nodes of each branch, newest first. */
  private async recentNodes(branchIds: string[]) {
    if (branchIds.length === 0) return [];
    const ranked = this.db
      .select({
        ...nodeSummaryColumns,
        branchId: nodes.branchId,
        rn: sql<number>`row_number() over (partition by ${nodes.branchId} order by ${nodes.seq} desc)`.as(
          'rn',
        ),
      })
      .from(nodes)
      .where(inArray(nodes.branchId, branchIds))
      .as('ranked');

    return this.db
      .select({
        id: ranked.id,
        seq: ranked.seq,
        headline: ranked.headline,
        occurredOn: ranked.occurredOn,
        branchId: ranked.branchId,
      })
      .from(ranked)
      .where(lte(ranked.rn, TREE_NODES_PER_BRANCH))
      .orderBy(asc(ranked.branchId), desc(ranked.seq));
  }

  private async tagSlugsByBranch(
    branchIds: string[],
  ): Promise<Map<string, string[]>> {
    const bySlug = new Map<string, string[]>();
    if (branchIds.length === 0) return bySlug;
    const rows = await this.db
      .select({ branchId: branchTags.branchId, slug: tags.slug })
      .from(branchTags)
      .innerJoin(tags, eq(branchTags.tagId, tags.id))
      .where(inArray(branchTags.branchId, branchIds))
      .orderBy(asc(tags.slug));
    for (const row of rows) {
      const list = bySlug.get(row.branchId) ?? [];
      list.push(row.slug);
      bySlug.set(row.branchId, list);
    }
    return bySlug;
  }
}

function sortValue(branch: BranchRow, sort: BranchSort): number {
  if (sort === 'entries') return branch.nodeCount;
  if (sort === 'watchers') return branch.watcherCount;
  return branch.updates7d;
}

function toBranchStats(branch: BranchRow, tagSlugs: string[]) {
  if (!branch.headNodeId) {
    throw new Error(`Branch ${branch.slug} has no head node`);
  }
  return {
    id: branch.id,
    slug: branch.slug,
    title: branch.title,
    color: branch.color,
    status: branch.status,
    tags: tagSlugs,
    nodeCount: branch.nodeCount,
    watcherCount: branch.watcherCount,
    updates7d: branch.updates7d,
    lastActivityAt: branch.lastActivityAt.toISOString(),
    headNodeId: branch.headNodeId,
  };
}
