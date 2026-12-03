import type { Media, Point } from '@yggdrasil/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const branchStatus = pgEnum('branch_status', ['active', 'merged']);

export const users = pgTable('users', {
  id: uuid().primaryKey(),
  handle: text().notNull().unique(),
  trustPoints: integer('trust_points').notNull().default(100),
  createdAt: createdAt(),
});

export const tags = pgTable('tags', {
  id: uuid().primaryKey(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  /** Denormalised: active branches carrying this tag. */
  branchCount: integer('branch_count').notNull().default(0),
});

/**
 * A branch is one storyline: a chain of nodes running back in time from its
 * head (the current state). The counters are denormalised so that listing and
 * sorting branches never has to count rows.
 */
export const branches = pgTable(
  'branches',
  {
    id: uuid().primaryKey(),
    slug: text().notNull().unique(),
    title: text().notNull(),
    color: text().notNull(),
    status: branchStatus().notNull().default('active'),
    /** No foreign key: nodes already reference branches, and the pair is written together. */
    headNodeId: uuid('head_node_id'),
    nodeCount: integer('node_count').notNull().default(0),
    watcherCount: integer('watcher_count').notNull().default(0),
    updates7d: integer('updates_7d').notNull().default(0),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    index('branches_status_activity_idx').on(
      t.status,
      t.lastActivityAt.desc(),
      t.id.desc(),
    ),
    index('branches_head_node_idx').on(t.headNodeId),
  ],
);

/** A node holds the content of exactly one overlay. */
export const nodes = pgTable(
  'nodes',
  {
    id: uuid().primaryKey(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    /** Position in the branch: 1 is the oldest node, the highest is the head. */
    seq: integer().notNull(),
    headline: text().notNull(),
    occurredOn: date('occurred_on').notNull(),
    occurredUntil: date('occurred_until'),
    points: jsonb().$type<Point[]>().notNull().default([]),
    media: jsonb().$type<Media[]>().notNull().default([]),
    upvotes: integer().notNull().default(0),
    questionCount: integer('question_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('nodes_branch_seq_uq').on(t.branchId, t.seq)],
);

export const nodeTags = pgTable(
  'node_tags',
  {
    nodeId: uuid('node_id')
      .notNull()
      .references(() => nodes.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.nodeId, t.tagId] }),
    index('node_tags_tag_idx').on(t.tagId),
  ],
);

/** Denormalised union of a branch's node tags, so tag pages skip the nodes table. */
export const branchTags = pgTable(
  'branch_tags',
  {
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.branchId, t.tagId] }),
    index('branch_tags_tag_idx').on(t.tagId),
  ],
);

/**
 * A cause in one branch that shaped a node in another: the merge the tree
 * draws as a thread joining a node. Causes must not postdate their effects
 * (enforced on write), which keeps the whole graph acyclic by construction.
 */
export const influences = pgTable(
  'influences',
  {
    id: uuid().primaryKey(),
    fromNodeId: uuid('from_node_id')
      .notNull()
      .references(() => nodes.id, { onDelete: 'cascade' }),
    toNodeId: uuid('to_node_id')
      .notNull()
      .references(() => nodes.id, { onDelete: 'cascade' }),
    /** Share of the target node's overlay given to the cause. */
    weight: real().notNull(),
    summary: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('influences_pair_uq').on(t.fromNodeId, t.toNodeId),
    index('influences_to_idx').on(t.toNodeId),
    check('influences_weight_ck', sql`${t.weight} > 0 and ${t.weight} <= 1`),
    check('influences_no_self_ck', sql`${t.fromNodeId} <> ${t.toNodeId}`),
  ],
);

export const questions = pgTable(
  'questions',
  {
    id: uuid().primaryKey(),
    nodeId: uuid('node_id')
      .notNull()
      .references(() => nodes.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    upvotes: integer().notNull().default(0),
    answerCount: integer('answer_count').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('questions_node_top_idx').on(t.nodeId, t.upvotes.desc(), t.id.desc()),
  ],
);
