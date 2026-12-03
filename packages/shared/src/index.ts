/**
 * The API contract. The NestJS API, the Next.js site and (later) the native
 * apps all agree on these shapes; the web validates every response against
 * them, so contract drift fails loudly instead of rendering garbage.
 */
import { z } from 'zod';

/**
 * Hard caps on what one node — one overlay — may hold. Past these a node has
 * to be split into two, which keeps every overlay readable at a glance.
 */
export const NODE_LIMITS = {
  headlineChars: 140,
  points: 8,
  pointChars: 320,
  media: 6,
  tags: 5,
} as const;

/** How a tag's branches can be ordered. */
export const BRANCH_SORTS = ['activity', 'entries', 'watchers'] as const;
export const branchSortSchema = z.enum(BRANCH_SORTS);
export type BranchSort = z.infer<typeof branchSortSchema>;

export const slugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const idSchema = z.uuid();
const dateSchema = z.iso.date();
const dateTimeSchema = z.iso.datetime();
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const countSchema = z.number().int().nonnegative();

export const tagSchema = z.object({
  slug: slugSchema,
  name: z.string(),
  branchCount: countSchema,
});
export type Tag = z.infer<typeof tagSchema>;

/** One dated bullet in a node's chronology. */
export const pointSchema = z.object({
  date: dateSchema.nullable(),
  text: z.string().min(1).max(NODE_LIMITS.pointChars),
  sourceUrl: z.url().nullable(),
});
export type Point = z.infer<typeof pointSchema>;

export const mediaSchema = z.object({
  kind: z.enum(['image', 'youtube', 'link']),
  url: z.url(),
  title: z.string().min(1).max(140),
});
export type Media = z.infer<typeof mediaSchema>;

export const nodeSummarySchema = z.object({
  id: idSchema,
  /** Position in its branch: 1 is the oldest node, the highest is the head. */
  seq: z.number().int().positive(),
  headline: z.string(),
  occurredOn: dateSchema,
});
export type NodeSummary = z.infer<typeof nodeSummarySchema>;

const branchRefSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  title: z.string(),
  color: colorSchema,
});
export type BranchRef = z.infer<typeof branchRefSchema>;

const branchStatsSchema = branchRefSchema.extend({
  /** `merged` branches ended by flowing into another branch's node. */
  status: z.enum(['active', 'merged']),
  tags: z.array(slugSchema),
  nodeCount: countSchema,
  watcherCount: countSchema,
  updates7d: countSchema,
  lastActivityAt: dateTimeSchema,
  headNodeId: idSchema,
});

export const branchSummarySchema = branchStatsSchema.extend({
  /** For a merged branch: the node it flows into, where it is drawn as a twig. */
  attachToNodeId: idSchema.nullable(),
  /** Newest first. The tree snapshot carries only the most recent few. */
  nodes: z.array(nodeSummarySchema),
});
export type BranchSummary = z.infer<typeof branchSummarySchema>;

/** A cause in one branch that shaped a node in another. */
export const influenceSchema = z.object({
  id: idSchema,
  fromNodeId: idSchema,
  toNodeId: idSchema,
  /** Share of the target node's overlay given to the cause, 0–1. */
  weight: z.number().gt(0).max(1),
  summary: z.string(),
});
export type Influence = z.infer<typeof influenceSchema>;

/** Everything the landing scene needs, in one cacheable payload. */
export const treeSnapshotSchema = z.object({
  generatedAt: dateTimeSchema,
  branches: z.array(branchSummarySchema),
  influences: z.array(influenceSchema),
  tags: z.array(tagSchema),
});
export type TreeSnapshot = z.infer<typeof treeSnapshotSchema>;

export const branchDetailSchema = branchStatsSchema.extend({
  nodes: z.array(nodeSummarySchema),
  /** Pass as `before` to page further back in time; null at the oldest node. */
  nextBefore: z.number().int().positive().nullable(),
});
export type BranchDetail = z.infer<typeof branchDetailSchema>;

export const questionSchema = z.object({
  id: idSchema,
  body: z.string(),
  authorHandle: z.string(),
  upvotes: countSchema,
  answerCount: countSchema,
  createdAt: dateTimeSchema,
});
export type Question = z.infer<typeof questionSchema>;

export const incomingInfluenceSchema = z.object({
  id: idSchema,
  weight: z.number().gt(0).max(1),
  summary: z.string(),
  fromBranch: branchRefSchema,
  fromNode: nodeSummarySchema.extend({ points: z.array(pointSchema) }),
});
export type IncomingInfluence = z.infer<typeof incomingInfluenceSchema>;

export const outgoingInfluenceSchema = z.object({
  id: idSchema,
  toBranch: branchRefSchema,
  toNode: nodeSummarySchema,
});
export type OutgoingInfluence = z.infer<typeof outgoingInfluenceSchema>;

export const nodeDetailSchema = nodeSummarySchema.extend({
  branch: branchRefSchema,
  /** True for the newest node of a storyline that is still running. */
  isHead: z.boolean(),
  occurredUntil: dateSchema.nullable(),
  updatedAt: dateTimeSchema,
  points: z.array(pointSchema).max(NODE_LIMITS.points),
  media: z.array(mediaSchema).max(NODE_LIMITS.media),
  tags: z.array(tagSchema.pick({ slug: true, name: true })).max(NODE_LIMITS.tags),
  upvotes: countSchema,
  questionCount: countSchema,
  questions: z.array(questionSchema),
  incoming: z.array(incomingInfluenceSchema),
  outgoing: z.array(outgoingInfluenceSchema),
  olderNodeId: idSchema.nullable(),
  newerNodeId: idSchema.nullable(),
});
export type NodeDetail = z.infer<typeof nodeDetailSchema>;

export const tagBranchSchema = branchStatsSchema.extend({
  headNode: nodeSummarySchema,
});
export type TagBranch = z.infer<typeof tagBranchSchema>;

export const tagBranchesSchema = z.object({
  tag: tagSchema,
  sort: branchSortSchema,
  items: z.array(tagBranchSchema),
  nextCursor: z.string().nullable(),
});
export type TagBranches = z.infer<typeof tagBranchesSchema>;

/** Query string of `GET /v1/tags/:slug/branches`. */
export const tagBranchesQuerySchema = z.object({
  sort: branchSortSchema.default('activity'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export type TagBranchesQuery = z.infer<typeof tagBranchesQuerySchema>;

/** Query string of `GET /v1/branches/:slug`. */
export const branchNodesQuerySchema = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type BranchNodesQuery = z.infer<typeof branchNodesQuerySchema>;

/**
 * Split of a merge overlay between the node's own branch and the incoming
 * causes, snapped to the steps the design allows (75–25, 60–40, 50–50).
 * Returns the incoming side's share.
 */
export function incomingShare(weights: readonly number[]): 0.25 | 0.4 | 0.5 {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total >= 0.45) return 0.5;
  if (total >= 0.325) return 0.4;
  return 0.25;
}
