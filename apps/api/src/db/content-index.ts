import type { Tag } from '@yggdrasil/shared';
import type {
  Content,
  ContentInfluence,
  ContentNode,
  Storyline,
} from './content.js';

export interface Located {
  storyline: Storyline;
  node: ContentNode;
}

/** Ids and slugs sort the way the database used to sort them: by character code. */
export const ascending = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const descending = (a: string, b: string) => ascending(b, a);

/** Strongest link first; the id breaks ties so the order never wobbles. */
const byWeight = (a: ContentInfluence, b: ContentInfluence) =>
  b.weight - a.weight || descending(a.id, b.id);

/**
 * The content arranged for looking things up: by slug, by node id, by tag.
 * Built once each time the content is loaded and never changed afterwards,
 * so a request sees one consistent picture from start to finish.
 */
export class ContentIndex {
  readonly storylines: readonly Storyline[];
  /** Links whose two ends both exist. */
  readonly influences: readonly ContentInfluence[];
  /** Links the content lists whose node is missing, by link id. */
  readonly dangling: readonly string[];

  private readonly bySlug = new Map<string, Storyline>();
  private readonly byNodeId = new Map<string, Located>();
  private readonly tagSlugs = new Map<string, string[]>();
  private readonly tagged = new Map<string, Storyline[]>();
  private readonly tags = new Map<string, Tag>();
  private readonly into = new Map<string, ContentInfluence[]>();
  private readonly outOf = new Map<string, ContentInfluence[]>();

  constructor(content: Content) {
    this.storylines = content.storylines;
    for (const tag of content.tags) this.tags.set(tag.slug, { ...tag, branchCount: 0 });

    for (const storyline of content.storylines) {
      this.bySlug.set(storyline.slug, storyline);
      for (const node of storyline.nodes) this.byNodeId.set(node.id, { storyline, node });

      // A storyline carries every tag any of its nodes carries.
      const slugs = [...new Set(storyline.nodes.flatMap((node) => node.tags))].sort(ascending);
      this.tagSlugs.set(storyline.id, slugs);
      // A merged thread is listed under the storyline it flowed into, not on its own.
      if (storyline.status === 'merged') continue;
      for (const slug of slugs) {
        const tag = this.tags.get(slug) ?? { slug, name: slug, branchCount: 0 };
        tag.branchCount += 1;
        this.tags.set(slug, tag);
        this.tagged.set(slug, [...(this.tagged.get(slug) ?? []), storyline]);
      }
    }

    const sound: ContentInfluence[] = [];
    const dangling: string[] = [];
    for (const influence of content.influences) {
      if (!this.byNodeId.has(influence.fromNodeId) || !this.byNodeId.has(influence.toNodeId)) {
        dangling.push(influence.id);
        continue;
      }
      sound.push(influence);
      this.into.set(influence.toNodeId, [...(this.into.get(influence.toNodeId) ?? []), influence]);
      this.outOf.set(influence.fromNodeId, [
        ...(this.outOf.get(influence.fromNodeId) ?? []),
        influence,
      ]);
    }
    for (const list of [...this.into.values(), ...this.outOf.values()]) list.sort(byWeight);
    this.influences = sound;
    this.dangling = dangling;
  }

  storyline(slug: string): Storyline | undefined {
    return this.bySlug.get(slug);
  }

  locate(nodeId: string): Located | undefined {
    return this.byNodeId.get(nodeId);
  }

  /** The tags a storyline carries, in alphabetical order of slug. */
  tagsOf(storyline: Storyline): string[] {
    return this.tagSlugs.get(storyline.id) ?? [];
  }

  tag(slug: string): Tag | undefined {
    return this.tags.get(slug);
  }

  /** Tags in use, most used first. */
  topTags(limit: number): Tag[] {
    return [...this.tags.values()]
      .filter((tag) => tag.branchCount > 0)
      .sort((a, b) => b.branchCount - a.branchCount || ascending(a.slug, b.slug))
      .slice(0, limit)
      .map((tag) => ({ ...tag }));
  }

  /** Storylines carrying a tag, running or concluded. */
  storylinesTagged(slug: string): readonly Storyline[] {
    return this.tagged.get(slug) ?? [];
  }

  /** What shaped this node, strongest first. */
  incoming(nodeId: string): readonly ContentInfluence[] {
    return this.into.get(nodeId) ?? [];
  }

  /** What this node went on to shape, strongest first. */
  outgoing(nodeId: string): readonly ContentInfluence[] {
    return this.outOf.get(nodeId) ?? [];
  }
}
