import { createHash } from 'node:crypto';
import {
  REALMS,
  branchStatusSchema,
  mediaSchema,
  pointSchema,
  provenanceSchema,
  type Media,
  type Point,
} from '@yggdrasil/shared';
import { v5 as uuidv5 } from 'uuid';
import { z } from 'zod';

/*
 * Two shapes of the same thing.
 *
 * A `Graph` is how content is written down: the demo fixture and the drafted
 * storylines, with nodes named by position (`russia-ukraine-war#3`).
 *
 * `Content` is how it is stored and served: every storyline, node and link
 * has an id, and every counter the API reports is already worked out.
 */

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
  /** Overrides the graph's provenance for this node, such as one a person has reviewed. */
  provenance?: 'reviewed';
}

export interface GraphBranch {
  slug: string;
  title: string;
  /** The realm the storyline lives in: a key of `REALMS`. Left out, it lives in none. */
  realm?: string;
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

/** A whole graph as written: the demo fixture, or the drafted content. */
export interface Graph {
  provenance: 'demo' | 'ai_draft';
  /** Handles of the people the content names as authors. Nobody else may claim them. */
  users: string[];
  tags: { slug: string; name: string }[];
  branches: GraphBranch[];
  influences: GraphInfluence[];
}

const instant = z.iso.datetime();
const day = z.iso.date();
const count = z.number().int().nonnegative();

const questionSchema = z.object({
  id: z.uuid(),
  body: z.string(),
  authorHandle: z.string(),
  upvotes: count,
  answerCount: count,
  createdAt: instant,
});

/** One moment in a storyline: the content of exactly one overlay. */
export const nodeSchema = z.object({
  id: z.uuid(),
  /** Position in the storyline: 1 is the oldest node, the highest is the head. */
  seq: z.number().int().positive(),
  headline: z.string().min(1),
  occurredOn: day,
  occurredUntil: day.nullable(),
  tags: z.array(z.string()),
  points: z.array(pointSchema),
  media: z.array(mediaSchema),
  provenance: provenanceSchema,
  upvotes: count,
  questions: z.array(questionSchema),
  updatedAt: instant,
});
export type ContentNode = z.infer<typeof nodeSchema>;

/** One storyline: a chain of nodes running back in time from its head. */
export const storylineSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  title: z.string().min(1),
  /**
   * The one realm the storyline lives in. Null when it has none, which is
   * also how a storyline stored before realms existed is read: it stays on the
   * "Now" tree and under its tags until it is stored again with a realm.
   */
  realm: z.string().nullable().default(null),
  color: z.string(),
  status: branchStatusSchema,
  watcherCount: count,
  updates7d: count,
  lastActivityAt: instant,
  /** Oldest first, numbered from 1 without gaps; the last one is the head. */
  nodes: z.array(nodeSchema).min(1),
});
export type Storyline = z.infer<typeof storylineSchema>;

/**
 * A cause in one storyline that shaped a node in another: the merge the tree
 * draws as a thread joining a node. A cause never postdates its effect, which
 * keeps the whole graph free of loops.
 */
export const influenceSchema = z.object({
  id: z.uuid(),
  fromNodeId: z.uuid(),
  toNodeId: z.uuid(),
  /** Share of the target node's overlay given to the cause. */
  weight: z.number().gt(0).max(1),
  summary: z.string(),
});
export type ContentInfluence = z.infer<typeof influenceSchema>;

export const tagNameSchema = z.object({ slug: z.string().min(1), name: z.string() });
export type TagName = z.infer<typeof tagNameSchema>;

/** Everything the site shows that is not an account. */
export interface Content {
  tags: TagName[];
  storylines: Storyline[];
  influences: ContentInfluence[];
  /** Handles the content names as authors. */
  authors: string[];
}

const NAMESPACE = '6f1c2d0e-8a4b-5c7d-9e3f-0a1b2c3d4e5f';

/**
 * Ids are derived from names, so they stay the same however often the content
 * is loaded again: links to a node keep working.
 */
const id = (kind: string, key: string) => uuidv5(`${kind}:${key}`, NAMESPACE);

const noon = (date: string) => `${date}T12:00:00.000Z`;

/**
 * Gives a written graph its ids and counters. Throws on a graph that does not
 * hold together, because nothing downstream checks again.
 */
export function toContent(graph: Graph): Content {
  const tagSlugs = new Set(graph.tags.map((tag) => tag.slug));
  const nodeIds = new Map<string, string>();
  const slugs = new Set<string>();

  const storylines = graph.branches.map((branch): Storyline => {
    if (slugs.has(branch.slug)) throw new Error(`Two storylines are called "${branch.slug}"`);
    slugs.add(branch.slug);
    const head = branch.nodes.at(-1);
    if (!head) throw new Error(`Storyline "${branch.slug}" has no nodes`);
    if (branch.realm !== undefined && !Object.hasOwn(REALMS, branch.realm)) {
      throw new Error(`Storyline "${branch.slug}" names the unknown realm "${branch.realm}"`);
    }

    return {
      id: id('branch', branch.slug),
      slug: branch.slug,
      title: branch.title,
      realm: branch.realm ?? null,
      color: branch.color,
      status: branch.status ?? 'active',
      watcherCount: branch.watchers,
      updates7d: branch.updates7d,
      lastActivityAt: noon(branch.lastActivityOn ?? head.on),
      nodes: branch.nodes.map((node, index): ContentNode => {
        const ref = `${branch.slug}#${index + 1}`;
        const unknown = node.tags.find((slug) => !tagSlugs.has(slug));
        if (unknown) throw new Error(`Node "${ref}" uses the unknown tag "${unknown}"`);
        const lastPointDate = node.points.findLast((point) => point.date)?.date ?? node.on;
        nodeIds.set(ref, id('node', ref));

        return {
          id: id('node', ref),
          seq: index + 1,
          headline: node.headline,
          occurredOn: node.on,
          occurredUntil: node.until ?? null,
          tags: node.tags,
          points: node.points,
          media: node.media ?? [],
          provenance: node.provenance ?? graph.provenance,
          upvotes: node.upvotes ?? 0,
          questions: (node.questions ?? []).map((question, q) => ({
            id: id('question', `${ref}:${q}`),
            body: question.body,
            authorHandle: question.by,
            upvotes: question.upvotes,
            answerCount: question.answers,
            createdAt: `${lastPointDate}T15:00:00.000Z`,
          })),
          updatedAt: noon(node.updatedOn ?? lastPointDate),
        };
      }),
    };
  });

  const pairs = new Set<string>();
  const influences = graph.influences.map((influence): ContentInfluence => {
    const pair = `${influence.from}>${influence.to}`;
    const fromNodeId = nodeIds.get(influence.from);
    const toNodeId = nodeIds.get(influence.to);
    if (!fromNodeId) throw new Error(`An influence starts at "${influence.from}", which does not exist`);
    if (!toNodeId) throw new Error(`An influence ends at "${influence.to}", which does not exist`);
    if (fromNodeId === toNodeId) throw new Error(`"${influence.from}" cannot influence itself`);
    if (pairs.has(pair)) throw new Error(`The influence ${pair} is listed twice`);
    if (!(influence.weight > 0 && influence.weight <= 1)) {
      throw new Error(`The influence ${pair} needs a weight above 0 and at most 1`);
    }
    pairs.add(pair);
    return {
      id: id('influence', pair),
      fromNodeId,
      toNodeId,
      weight: influence.weight,
      summary: influence.summary,
    };
  });

  return { tags: graph.tags, storylines, influences, authors: graph.users };
}

const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 20);

/**
 * A storyline's revision: a short fingerprint that differs whenever anything
 * in it differs. Readers compare revisions to know what to load again.
 */
export const revisionOf = (storyline: Storyline) => fingerprint(storyline);

/** One fingerprint for everything, from the storylines' revisions and the rest. */
export function versionOf(
  revisions: ReadonlyMap<string, string>,
  rest: Pick<Content, 'tags' | 'influences' | 'authors'>,
): string {
  return fingerprint([
    [...revisions].sort(([a], [b]) => (a < b ? -1 : 1)),
    rest.tags,
    rest.influences,
    rest.authors,
  ]);
}
