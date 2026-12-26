import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TREE_CROSS_LINKS, outletCountOf } from '@yggdrasil/shared';
import type {
  BranchDetail,
  BranchList,
  BranchNodesQuery,
  BranchRef,
  BranchSort,
  BranchStats,
  BranchSummary,
  Crossing,
  CrossLink,
  NodeDetail,
  NodeSummary,
  PersonalMark,
  Point,
  Realm,
  RealmSlug,
  SearchResults,
  Tag,
  TagBranch,
  TagBranches,
  TagBranchesQuery,
  TreeSnapshot,
  WrittenStatus,
} from '@yggdrasil/shared';
import { v5 as uuidv5 } from 'uuid';
import { z } from 'zod';
import { ascending, descending, type ContentIndex } from '../db/content-index.js';
import type { ContentNode, Storyline } from '../db/content.js';
import { ContentService } from '../db/content.service.js';
import { FollowerCounts } from '../follows/follower-counts.js';
import { RecapsService } from '../recaps/recaps.service.js';
import { SearchIndex } from './search.js';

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

/** A storyline a person wrote on their own tree, ready to be drawn beside the public ones. */
export interface WrittenBranch {
  id: string;
  title: string;
  color: string;
  status: WrittenStatus;
  /** Oldest first and numbered from 1. `causes` are the ids of the entries that led to each. */
  nodes: (NodeSummary & { causes: readonly string[] })[];
}

const head = (storyline: Storyline) => storyline.nodes.at(-1)!;

/** Stored nodes are never changed in place, so each one's outlets are counted once. */
const outletCounts = new WeakMap<ContentNode, number>();

function outletCount(node: ContentNode): number {
  let count = outletCounts.get(node);
  if (count === undefined) {
    count = outletCountOf(node.points);
    outletCounts.set(node, count);
  }
  return count;
}

const summary = (node: ContentNode): NodeSummary => ({
  id: node.id,
  seq: node.seq,
  headline: node.headline,
  occurredOn: node.occurredOn,
  outletCount: outletCount(node),
});

const ref = (index: ContentIndex, storyline: Storyline): BranchRef => ({
  id: storyline.id,
  slug: storyline.slug,
  title: storyline.title,
  color: storyline.color,
  realm: index.realmOf(storyline),
  written: false,
});

/** The newest few nodes of a storyline, newest first. */
const recent = (storyline: Storyline) =>
  storyline.nodes.slice(-TREE_NODES_PER_BRANCH).reverse();

/** The day of a storyline's first entry. Entries are kept oldest first, but two may swap days. */
const startOf = (nodes: readonly Pick<NodeSummary, 'occurredOn'>[]) =>
  nodes.reduce((first, node) => (node.occurredOn < first ? node.occurredOn : first), nodes[0].occurredOn);

function sortValue(storyline: Storyline, sort: BranchSort, watchers: number): number {
  if (sort === 'entries') return storyline.nodes.length;
  if (sort === 'watchers') return watchers;
  return storyline.updates7d;
}

/** `watchers` is how many follow the storyline: that is counted apart from the content. */
function statsOf(index: ContentIndex, storyline: Storyline, watchers: number) {
  return {
    ...ref(index, storyline),
    status: storyline.status,
    tags: index.tagsOf(storyline),
    nodeCount: storyline.nodes.length,
    watcherCount: watchers,
    updates7d: storyline.updates7d,
    lastActivityAt: storyline.lastActivityAt,
    headNodeId: head(storyline).id,
  };
}

/** Strongest first, and no more than a tree may send out; the id breaks ties so the order never wobbles. */
const strongest = (links: CrossLink[]): CrossLink[] =>
  links
    .sort((a, b) => b.weight - a.weight || ascending(a.id, b.id))
    .slice(0, TREE_CROSS_LINKS);

/** The share of an entry's overlay that one cause its owner named takes. */
const CAUSE_WEIGHT = 0.25;

/** The namespace of the ids of links a person drew, so that one link keeps one id. */
const CAUSE_LINKS = '1f0b7a52-3c86-4d19-9a54-6e2d8c07b3f1';

/** A link from a cause to a written entry. The owner's note on it is read with the entry, not with the tree. */
export const causeLink = (fromNodeId: string, toNodeId: string) => ({
  id: uuidv5(`${fromNodeId}>${toNodeId}`, CAUSE_LINKS),
  fromNodeId,
  toNodeId,
  weight: CAUSE_WEIGHT,
  summary: '',
});

export const writtenRef = (storyline: Omit<WrittenBranch, 'nodes'>): BranchRef => ({
  id: storyline.id,
  slug: storyline.id,
  title: storyline.title,
  color: storyline.color,
  realm: null,
  written: true,
});

/** The same facts as `stats`, for a storyline nobody but its owner and their readers can watch. */
export function writtenStats(storyline: WrittenBranch): BranchStats {
  const last = storyline.nodes.at(-1)!;
  return {
    ...writtenRef(storyline),
    status: storyline.status,
    tags: [],
    nodeCount: storyline.nodes.length,
    watcherCount: 0,
    updates7d: 0,
    lastActivityAt: `${last.occurredOn}T12:00:00.000Z`,
    headNodeId: last.id,
  };
}

/**
 * Every public read. Each is worked out from the content held in memory, so
 * none of them touches the database; the methods are async only because the
 * callers should not have to care.
 */
@Injectable()
export class GraphService {
  /** The words of the content, listed once for each state of it; see `search.ts`. */
  private readonly searchable = new WeakMap<ContentIndex, SearchIndex>();

  constructor(
    private readonly content: ContentService,
    private readonly followers: FollowerCounts,
    private readonly recaps: RecapsService,
  ) {}

  /**
   * How many watch a storyline: the accounts that follow it, on top of what
   * the content itself claims, which is nothing except in the demo fixture.
   */
  private watchers(storyline: Storyline): number {
    return storyline.watcherCount + this.followers.of(storyline.slug);
  }

  private stats(index: ContentIndex, storyline: Storyline) {
    return statsOf(index, storyline, this.watchers(storyline));
  }

  /** One storyline as a list shows it: its numbers and its newest entry. Null for one that is not there. */
  card(slug: string): TagBranch | null {
    const index = this.content.current();
    const storyline = index.storyline(slug);
    return storyline
      ? { ...this.stats(index, storyline), headNode: summary(head(storyline)) }
      : null;
  }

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
   * A tree of the storylines a person pinned, in the order they pinned them,
   * followed by the ones they wrote. Slugs that no longer name a storyline
   * rising from the trunk are skipped: content can be withdrawn after it was
   * pinned. Written storylines carry no tags, so they add no roots.
   */
  personalTree(
    slugs: readonly string[],
    written: readonly WrittenBranch[],
    personal: PersonalMark,
  ): TreeSnapshot {
    const index = this.content.current();
    const listed = this.pinnable(slugs);
    const tree = this.snapshot(index, listed, {
      realm: null,
      personal,
      tags: index.rootsOf(listed, TREE_TAGS),
    });
    if (written.length === 0) return tree;

    const branches = [
      ...tree.branches,
      ...written.map(
        (storyline): BranchSummary => ({
          ...writtenStats(storyline),
          attachToNodeId: null,
          nodes: storyline.nodes
            .slice(-TREE_NODES_PER_BRANCH)
            .reverse()
            .map(({ causes: _causes, ...node }) => node),
          startedOn: startOf(storyline.nodes),
        }),
      ),
    ];
    const shown = new Set(branches.flatMap((branch) => branch.nodes.map((node) => node.id)));
    const influences = [...tree.influences];
    const crossings = [...tree.crossings];
    const crossLinks = [...tree.crossLinks];
    for (const node of written.flatMap((storyline) => storyline.nodes)) {
      if (!shown.has(node.id)) continue;
      for (const cause of node.causes) {
        if (shown.has(cause)) influences.push(causeLink(cause, node.id));
      }
      // A cause whose storyline is not on the tree marks the entry and is
      // linked to where it lives, as a link between realms is.
      const elsewhere = node.causes.flatMap((cause) => {
        const from = index.locate(cause);
        const realm = from && index.realmOf(from.storyline);
        if (!realm || tree.branches.some((branch) => branch.slug === from.storyline.slug)) {
          return [];
        }
        const { id, weight, summary: note } = causeLink(cause, node.id);
        return {
          id,
          nodeId: node.id,
          direction: 'in' as const,
          weight,
          summary: note,
          realm,
          branch: ref(index, from.storyline),
          node: summary(from.node),
        };
      });
      if (elsewhere.length > 0) crossings.push({ nodeId: node.id, realm: elsewhere[0].realm });
      crossLinks.push(...elsewhere);
    }
    return {
      ...tree,
      branches,
      influences,
      crossings,
      crossLinks: strongest(crossLinks),
      provenance: [...new Set([...tree.provenance, 'personal' as const])].sort(),
    };
  }

  /** A public entry with the storyline it is in, for a written entry that names it as a cause. */
  publicEntry(id: string): { branch: BranchRef; node: NodeSummary & { points: Point[] } } | null {
    const index = this.content.current();
    const located = index.locate(id);
    if (!located) return null;
    return {
      branch: ref(index, located.storyline),
      node: {
        ...summary(located.node),
        points: located.node.points.slice(0, INFLUENCE_POINTS),
      },
    };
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
        .map((storyline) => this.stats(index, storyline)),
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
        ...this.stats(index, storyline),
        attachToNodeId,
        nodes: recent(storyline).map(summary),
        startedOn: startOf(storyline.nodes),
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
      crossLinks: this.crossLinks(
        index,
        shown,
        new Set(placed.map(({ storyline }) => storyline.slug)),
      ),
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

  /**
   * The links that leave a tree for another realm's. One end is a node the
   * tree shows; the other is an event of a storyline that lives in a
   * different realm and is not on the tree at all, so there is a tree of its
   * own to lead to. A link to an older entry of a storyline that is on the
   * tree is only marked: see `crossings`.
   */
  private crossLinks(
    index: ContentIndex,
    shown: ReadonlyMap<string, ContentNode>,
    onTree: ReadonlySet<string>,
  ): CrossLink[] {
    const links: CrossLink[] = [];
    for (const node of shown.values()) {
      const home = index.realmOf(index.locate(node.id)!.storyline);
      const ends = [
        ...index.outgoing(node.id).map((link) => ({ link, direction: 'out' as const, other: link.toNodeId })),
        ...index.incoming(node.id).map((link) => ({ link, direction: 'in' as const, other: link.fromNodeId })),
      ];
      for (const { link, direction, other } of ends) {
        if (shown.has(other)) continue;
        const far = index.locate(other)!;
        const realm = index.realmOf(far.storyline);
        if (realm === null || realm === home || onTree.has(far.storyline.slug)) continue;
        links.push({
          id: link.id,
          nodeId: node.id,
          direction,
          weight: link.weight,
          summary: link.summary,
          realm,
          branch: ref(index, far.storyline),
          node: summary(far.node),
        });
      }
    }
    return strongest(links);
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
      ...this.stats(index, storyline),
      nodes: page.map(summary),
      nextBefore: rows.length > limit ? page.at(-1)!.seq : null,
      recap: this.recaps.offered(storyline),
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
   * Storylines, tags and entries that say what was typed, in every realm.
   * Only the public content: nothing written on a personal tree is in it.
   */
  async search(query: string): Promise<SearchResults> {
    const index = this.content.current();
    let searchable = this.searchable.get(index);
    if (!searchable) {
      searchable = new SearchIndex(index);
      this.searchable.set(index, searchable);
    }
    const found = searchable.search(query);
    return {
      terms: found.terms,
      branches: found.branches.map((storyline) => this.stats(index, storyline)),
      tags: found.tags,
      nodes: found.nodes.map(({ storyline, node, excerpt }) => ({
        ...summary(node),
        branch: ref(index, storyline),
        excerpt,
      })),
      nodeCount: found.nodeCount,
    };
  }

  /**
   * Storylines under a tag, running or concluded, in every realm, paged on
   * the chosen counter. Asked from a realm's tree, that realm's come first.
   */
  async getTagBranches(slug: string, query: TagBranchesQuery): Promise<TagBranches> {
    const index = this.content.current();
    const tag = index.tag(slug);
    if (!tag) throw new NotFoundException(`No tag "${slug}"`);

    const value = (storyline: Storyline) =>
      sortValue(storyline, query.sort, this.watchers(storyline));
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
        ...this.stats(index, storyline),
        headNode: summary(head(storyline)),
      })),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor([rank(last), value(last), last.id])
          : null,
    };
  }
}
