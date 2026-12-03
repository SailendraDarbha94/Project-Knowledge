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
import {
  seedBranches,
  seedInfluences,
  seedTags,
  seedUsers,
} from './seed-data.js';

const NAMESPACE = '6f1c2d0e-8a4b-5c7d-9e3f-0a1b2c3d4e5f';

/**
 * Ids are derived from names, so they stay the same across restarts of the
 * in-memory database and links to demo nodes keep working.
 */
const id = (kind: string, key: string) => uuidv5(`${kind}:${key}`, NAMESPACE);

const nodeId = (ref: string) => id('node', ref);

/** Loads the demo graph. Expects empty tables. */
export async function seed(db: Database): Promise<void> {
  const branchCountByTag = new Map<string, number>();
  const branchTagRows: (typeof branchTags.$inferInsert)[] = [];
  const branchRows: (typeof branches.$inferInsert)[] = [];
  const nodeRows: (typeof nodes.$inferInsert)[] = [];
  const nodeTagRows: (typeof nodeTags.$inferInsert)[] = [];
  const questionRows: (typeof questions.$inferInsert)[] = [];

  for (const branch of seedBranches) {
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
      lastActivityAt: new Date(`${head.on}T12:00:00Z`),
    });

    const tagSlugs = new Set(branch.nodes.flatMap((node) => node.tags));
    for (const slug of tagSlugs) {
      branchTagRows.push({ branchId, tagId: id('tag', slug) });
      if (status === 'active') {
        branchCountByTag.set(slug, (branchCountByTag.get(slug) ?? 0) + 1);
      }
    }

    branch.nodes.forEach((node, index) => {
      const ref = `${branch.slug}#${index + 1}`;
      const lastPointDate = node.points.at(-1)?.[0] ?? node.on;
      nodeRows.push({
        id: nodeId(ref),
        branchId,
        seq: index + 1,
        headline: node.headline,
        occurredOn: node.on,
        occurredUntil: node.until ?? null,
        points: node.points.map(([date, text]) => ({
          date,
          text,
          sourceUrl: null,
        })),
        media: node.media ?? [],
        upvotes: node.upvotes ?? 0,
        questionCount: node.questions?.length ?? 0,
        updatedAt: new Date(`${lastPointDate}T12:00:00Z`),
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
    await tx
      .insert(users)
      .values(seedUsers.map((handle) => ({ id: id('user', handle), handle })));
    await tx.insert(tags).values(
      seedTags.map((tag) => ({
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
    await tx.insert(influences).values(
      seedInfluences.map((influence) => ({
        id: id('influence', `${influence.from}>${influence.to}`),
        fromNodeId: nodeId(influence.from),
        toNodeId: nodeId(influence.to),
        weight: influence.weight,
        summary: influence.summary,
      })),
    );
    await tx.insert(questions).values(questionRows);
  });
}
