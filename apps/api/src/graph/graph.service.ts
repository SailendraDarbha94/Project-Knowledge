import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BranchDetail,
  BranchList,
  BranchNodesQuery,
  BranchRef,
  BranchSort,
  Crossing,
  NodeDetail,
  NodeSummary,
  PersonalMark,
  Realm,
  RealmSlug,
  Tag,
  TagBranches,
  TagBranchesQuery,
  TreeSnapshot,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { ascending, descending, type ContentIndex } from '../db/content-index.js';
import type { ContentNode, Storyline } from '../db/content.js';
import { ContentService } from '../db/content.service.js';

/**
 * Every tree is capped so its payload and draw calls stay bounded however
 * large the graph grows. The crown is full at about 13 threads, so a realm's
 * tree stops at 16 and the "Now" tree, which draws on every realm, at 12.
 */
const REALM_TREE_BRANCHES = 16;
const NOW_TREE_BRANCHES = 12;
const TREE_TWIGS = 48;
const TREE_NODES_PER_BRANCH = 8;
const TREE_TAGS = 12;
/** How many storylines the list to choose from holds. Past this it needs search and paging. */
const BRANCH_LIST = 200;
const NODE_QUESTIONS = 5;
const INFLUENCE_POINTS = 3;

/** Where a page of a tag's storylines ended: [0 in the asked-for realm or 1 outside it, sort value, id]. */
const cursorSchema = z.tuple([z.literal([0, 1]), z.number().int(), z.uuid()]);
type Cursor = z.infer<typeof cursorSchema>;

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeCursor(cursor: string): Cursor {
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

const ref = (index: ContentIndex, storyline: Storyline): BranchRef => ({
  id: storyline.id,
  slug: storyline.slug,
  title: storyline.title,
  color: storyline.color,
  realm: index.realmOf(storyline),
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
    ...ref(index, storyline),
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

  /** Every realm that has storylines. */
  async listRealms(): Promise<Realm[]> {
    return this.content.current().realms();
  }

  /**
   * One tree. With a realm: the storylines that live in it, most recently
   * active first, and the tags that tell them apart as roots. Without: the
   * "Now" tree, the most recently active storylines of every realm.
   */
  async getTree(realm?: RealmSlug): Promise<TreeSnapshot> {
    const index = this.content.current();
    if (realm && index.storylinesIn(realm).length === 0) {
      throw new NotFoundException(`No storylines live in the realm "${realm}"`);
    }

    const listed = (realm
      ? [...index.storylinesIn(realm)]
      : index.storylines.filter((storyline) => storyline.status !== 'merged')
    )
      .sort(
        (a, b) => descending(a.lastActivityAt, b.lastActivityAt) || descending(a.id, b.id),
      )
      .slice(0, realm ? REALM_TREE_BRANCHES : NOW_TREE_BRANCHES);

    return this.snapshot(index, listed, {
      realm: realm ?? null,
      personal: null,
      tags: realm ? index.roots(realm, TREE_TAGS) : index.topTags(TREE_TAGS),
    });
  }

  /**
   * A tree of the storylines a person pinned, in the order they pinned them.
   * Slugs that no longer name a storyline rising from the trunk are skipped:
   * content can be withdrawn after it was pinned.
   */
  personalTree(slugs: readonly string[], personal: PersonalMark): TreeSnapshot {
    const index = this.content.current();
    const listed = this.pinnable(slugs);
    return this.snapshot(index, listed, {
      realm: null,
      personal,
      tags: index.rootsOf(listed, TREE_TAGS),
    });
  }

  /** The storylines these slugs name that can be pinned: ones that exist and rise from the trunk. */
  pinnable(slugs: readonly string[]): Storyline[] {
    const index = this.content.current();
    return slugs
      .map((slug) => index.storyline(slug))
      .filter(
        (storyline): storyline is Storyline =>
          storyline !== undefined && storyline.status !== 'merged',
      );
  }

  /** Every storyline a person can pin, grouped by realm in the site's order, then by title. */
  async listBranches(): Promise<BranchList> {
    const index = this.content.current();
    const realmOrder = index.realms().map((realm) => realm.slug as string);
    const place = (storyline: Storyline) => {
      const at = realmOrder.indexOf(index.realmOf(storyline) ?? '');
      return at === -1 ? realmOrder.length : at;
    };
    return {
      items: index.storylines
        .filter((storyline) => storyline.status !== 'merged')
        .sort((a, b) => place(a) - place(b) || ascending(a.title, b.title) || ascending(a.id, b.id))
        .slice(0, BRANCH_LIST)
        .map((storyline) => stats(index, storyline)),
    };
  }

  /**
   * The snapshot of a tree that lists these storylines. It also carries the
   * merged threads that flow into what it shows (drawn as twigs, wherever
   * they came from) and the links between everything on it.
   */
  private snapshot(
    index: ContentIndex,
    listed: readonly Storyline[],
    about: Pick<TreeSnapshot, 'realm' | 'personal' | 'tags'>,
  ): TreeSnapshot {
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
      realm: about.realm,
      personal: about.personal,
      realms: index.realms(),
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
      crossings: this.crossings(index, shown),
      tags: about.tags,
      provenance: [...new Set([...shown.values()].map((node) => node.provenance))].sort(),
    };
  }

  /**
   * The nodes on a tree with a link into another realm that the tree cannot
   * draw, because the storyline at the other end is not on it. Each is named
   * once, with the realm of its strongest such link.
   */
  private crossings(index: ContentIndex, shown: ReadonlyMap<string, ContentNode>): Crossing[] {
    const crossings: Crossing[] = [];
    for (const node of shown.values()) {
      const home = index.realmOf(index.locate(node.id)!.storyline);
      const elsewhere = [
        ...index.incoming(node.id).map((link) => ({ weight: link.weight, other: link.fromNodeId })),
        ...index.outgoing(node.id).map((link) => ({ weight: link.weight, other: link.toNodeId })),
      ]
        .filter(({ other }) => !shown.has(other))
        .map(({ weight, other }) => ({ weight, realm: index.realmOf(index.locate(other)!.storyline) }))
        .filter((link): link is { weight: number; realm: RealmSlug } =>
          link.realm !== null && link.realm !== home,
        )
        .sort((a, b) => b.weight - a.weight || ascending(a.realm, b.realm));
      if (elsewhere.length > 0) crossings.push({ nodeId: node.id, realm: elsewhere[0].realm });
    }
    return crossings;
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
      branch: ref(index, storyline),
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
          fromBranch: ref(index, from.storyline),
          fromNode: {
            ...summary(from.node),
            points: from.node.points.slice(0, INFLUENCE_POINTS),
          },
        };
      }),
      outgoing: index.outgoing(id).map((influence) => {
        const to = index.locate(influence.toNodeId)!;
        return { id: influence.id, toBranch: ref(index, to.storyline), toNode: summary(to.node) };
      }),
      // Nodes are numbered from 1 without gaps, so a node's neighbours sit beside it.
      olderNodeId: storyline.nodes[node.seq - 2]?.id ?? null,
      newerNodeId: storyline.nodes[node.seq]?.id ?? null,
    };
  }

  async listTags(): Promise<Tag[]> {
    return this.content.current().topTags(TREE_TAGS);
  }

  /**
   * Storylines under a tag, running or concluded, in every realm, paged on
   * the chosen counter. Asked from a realm's tree, that realm's come first.
   */
  async getTagBranches(slug: string, query: TagBranchesQuery): Promise<TagBranches> {
    const index = this.content.current();
    const tag = index.tag(slug);
    if (!tag) throw new NotFoundException(`No tag "${slug}"`);

    const value = (storyline: Storyline) => sortValue(storyline, query.sort);
    const rank = (storyline: Storyline): 0 | 1 =>
      query.realm && index.realmOf(storyline) !== query.realm ? 1 : 0;
    const after = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = [...index.storylinesTagged(slug)]
      .sort(
        (a, b) => rank(a) - rank(b) || value(b) - value(a) || descending(a.id, b.id),
      )
      // The cursor names the last storyline already sent: carry on after it.
      .filter((storyline) => {
        if (!after) return true;
        const [afterRank, afterValue, afterId] = after;
        if (rank(storyline) !== afterRank) return rank(storyline) > afterRank;
        if (value(storyline) !== afterValue) return value(storyline) < afterValue;
        return storyline.id < afterId;
      });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);

    return {
      tag: { ...tag },
      realm: query.realm ?? null,
      sort: query.sort,
      items: page.map((storyline) => ({
        ...stats(index, storyline),
        headNode: summary(head(storyline)),
      })),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor([rank(last), value(last), last.id])
          : null,
    };
  }
}
