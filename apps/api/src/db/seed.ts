import type { Media, Point } from '@yggdrasil/shared';
import { v5 as uuidv5 } from 'uuid';
import type { Database } from './database.js';
import {
  branches,
  branchTags,
  influences,
  nodes,
  nodeTags,
  questions,
  tags,
  users,
} from './schema.js';

export interface GraphQuestion {
  by: string;
  body: string;
  upvotes: number;
  answers: number;
}

export interface GraphNode {
  headline: string;
  on: string;
  until?: string | null;
  tags: string[];
  /** Oldest first. */
  points: Point[];
  media?: Media[];
  questions?: GraphQuestion[];
  upvotes?: number;
  /** The day the content was last changed. Defaults to the newest point's date. */
  updatedOn?: string;
}

export interface GraphBranch {
  slug: string;
  title: string;
  color: string;
  status?: 'active' | 'merged' | 'concluded';
  watchers: number;
  updates7d: number;
  /** The day of the latest development. Defaults to the newest node's date. */
  lastActivityOn?: string;
  /** Oldest first; the last one is the head. */
  nodes: GraphNode[];
}

export interface GraphInfluence {
  /** `branch-slug#seq` */
  from: string;
  to: string;
  weight: number;
  summary: string;
}

/** A whole graph ready to load: the demo fixture, or the drafted content. */
export interface Graph {
  provenance: 'demo' | 'ai_draft';
  users: string[];
  tags: { slug: string; name: string }[];
  branches: GraphBranch[];
  influences: GraphInfluence[];
}

const NAMESPACE = '6f1c2d0e-8a4b-5c7d-9e3f-0a1b2c3d4e5f';

/**
 * Ids are derived from names, so they stay the same across restarts of the
 * in-memory database and across reloads of the content: links keep working.
 */
const id = (kind: string, key: string) => uuidv5(`${kind}:${key}`, NAMESPACE);

const nodeId = (ref: string) => id('node', ref);

const noon = (day: string) => new Date(`${day}T12:00:00Z`);

/** Loads a graph. Expects empty tables. */
export async function seed(db: Database, graph: Graph): Promise<void> {
  const branchCountByTag = new Map<string, number>();
  const branchTagRows: (typeof branchTags.$inferInsert)[] = [];
  const branchRows: (typeof branches.$inferInsert)[] = [];
  const nodeRows: (typeof nodes.$inferInsert)[] = [];
  const nodeTagRows: (typeof nodeTags.$inferInsert)[] = [];
  const questionRows: (typeof questions.$inferInsert)[] = [];

  for (const branch of graph.branches) {
    const branchId = id('branch', branch.slug);
    const status = branch.status ?? 'active';
    const head = branch.nodes.at(-1)!;

    branchRows.push({
      id: branchId,
      slug: branch.slug,
      title: branch.title,
      color: branch.color,
      status,
      headNodeId: nodeId(`${branch.slug}#${branch.nodes.length}`),
      nodeCount: branch.nodes.length,
      watcherCount: branch.watchers,
      updates7d: branch.updates7d,
      lastActivityAt: noon(branch.lastActivityOn ?? head.on),
    });

    const tagSlugs = new Set(branch.nodes.flatMap((node) => node.tags));
    for (const slug of tagSlugs) {
      branchTagRows.push({ branchId, tagId: id('tag', slug) });
      // A merged thread is listed under the storyline it flowed into, not on its own.
      if (status !== 'merged') {
        branchCountByTag.set(slug, (branchCountByTag.get(slug) ?? 0) + 1);
      }
    }

    branch.nodes.forEach((node, index) => {
      const ref = `${branch.slug}#${index + 1}`;
      const lastPointDate = node.points.findLast((point) => point.date)?.date ?? node.on;
      nodeRows.push({
        id: nodeId(ref),
        branchId,
        seq: index + 1,
        headline: node.headline,
        occurredOn: node.on,
        occurredUntil: node.until ?? null,
        points: node.points,
        media: node.media ?? [],
        provenance: graph.provenance,
        upvotes: node.upvotes ?? 0,
        questionCount: node.questions?.length ?? 0,
        updatedAt: noon(node.updatedOn ?? lastPointDate),
      });
      for (const slug of node.tags) {
        nodeTagRows.push({ nodeId: nodeId(ref), tagId: id('tag', slug) });
      }
      node.questions?.forEach((question, q) => {
        questionRows.push({
          id: id('question', `${ref}:${q}`),
          nodeId: nodeId(ref),
          authorId: id('user', question.by),
          body: question.body,
          upvotes: question.upvotes,
          answerCount: question.answers,
          createdAt: new Date(`${lastPointDate}T15:00:00Z`),
        });
      });
    });
  }

  await db.transaction(async (tx) => {
    if (graph.users.length > 0) {
      await tx
        .insert(users)
        .values(graph.users.map((handle) => ({ id: id('user', handle), handle })));
    }
    await tx.insert(tags).values(
      graph.tags.map((tag) => ({
        id: id('tag', tag.slug),
        slug: tag.slug,
        name: tag.name,
        branchCount: branchCountByTag.get(tag.slug) ?? 0,
      })),
    );
    await tx.insert(branches).values(branchRows);
    await tx.insert(nodes).values(nodeRows);
    await tx.insert(nodeTags).values(nodeTagRows);
    await tx.insert(branchTags).values(branchTagRows);
    if (graph.influences.length > 0) {
      await tx.insert(influences).values(
        graph.influences.map((influence) => ({
          id: id('influence', `${influence.from}>${influence.to}`),
          fromNodeId: nodeId(influence.from),
          toNodeId: nodeId(influence.to),
          weight: influence.weight,
          summary: influence.summary,
        })),
      );
    }
    if (questionRows.length > 0) await tx.insert(questions).values(questionRows);
  });
}
