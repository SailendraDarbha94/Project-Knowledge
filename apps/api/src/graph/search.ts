import {
  REALMS,
  SEARCH_LIMITS,
  answers,
  searchTerms,
  singulars,
  wordsOf,
  type Tag,
} from '@yggdrasil/shared';
import { ascending, descending, type ContentIndex } from '../db/content-index.js';
import type { ContentNode, Storyline } from '../db/content.js';

/*
 * Finding things by what they say. A storyline is found by its title, a tag
 * by its name, an entry by its headline and its points.
 *
 * The content is held in memory, so the words of all of it are listed once,
 * each with the things it stands in, and a search only looks words up. That
 * list is made again when the content changes, and not before.
 */

/** Something a search can find. */
type Found =
  | { kind: 'branch'; storyline: Storyline }
  | { kind: 'tag'; tag: Tag }
  | { kind: 'node'; storyline: Storyline; node: ContentNode };

/**
 * How much a word counts for, by where it stands. A word in a title says
 * more about a thing than one in the middle of a point.
 *
 * `about` is the text around a thing and not its own: a storyline's tags and
 * realm, an entry's storyline. It lets "ukraine drones" find the entries of
 * the Ukraine storyline that speak of drones without naming the country, but
 * nothing is found by it alone, or a storyline's name would list its every entry.
 */
const WEIGHT = { title: 8, name: 8, headline: 6, point: 2, about: 1 } as const;

/** A word that only begins with what was typed counts for less than the word itself. */
const BEGINS_WITH = 0.6;
/** So does the one of which it is the plural, though not by much. */
const SINGULAR = 0.9;

/** One word in one thing: the most it counts for there, and whether it is the thing's own. */
interface Standing {
  weight: number;
  own: boolean;
}

interface Match {
  found: Found;
  score: number;
}

export interface SearchMatches {
  terms: string[];
  branches: Storyline[];
  tags: Tag[];
  nodes: { storyline: Storyline; node: ContentNode; excerpt: string | null }[];
  nodeCount: number;
}

/** Where a tie is broken the same way on every request, newest first. */
function inOrder(a: Match, b: Match): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.found.kind === 'branch' && b.found.kind === 'branch') {
    return (
      descending(a.found.storyline.lastActivityAt, b.found.storyline.lastActivityAt) ||
      descending(a.found.storyline.id, b.found.storyline.id)
    );
  }
  if (a.found.kind === 'tag' && b.found.kind === 'tag') {
    return b.found.tag.branchCount - a.found.tag.branchCount || ascending(a.found.tag.slug, b.found.tag.slug);
  }
  if (a.found.kind === 'node' && b.found.kind === 'node') {
    return (
      descending(a.found.node.occurredOn, b.found.node.occurredOn) ||
      descending(a.found.node.id, b.found.node.id)
    );
  }
  return 0;
}

/**
 * The part of a text around the first word a search looked for, cut at
 * spaces, with an ellipsis where something was left off.
 */
export function excerptOf(text: string, terms: readonly string[]): string {
  const most = SEARCH_LIMITS.excerptChars;
  if (text.length <= most) return text;
  const first = wordsOf(text).find((word) => terms.some((term) => answers(word.folded, term)));
  // A third of the room goes to what leads up to the word, the rest to what follows.
  let start = Math.max(0, (first?.start ?? 0) - Math.floor(most / 3));
  if (start + most >= text.length) start = text.length - most;
  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space !== -1 && space < (first?.start ?? text.length)) start = space + 1;
  }
  let end = Math.min(text.length, start + most);
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > (first?.end ?? start)) end = space;
  }
  return `${start > 0 ? '… ' : ''}${text.slice(start, end)}${end < text.length ? ' …' : ''}`;
}

/** The words of everything that can be found, each with where it stands. */
export class SearchIndex {
  private readonly things: Found[] = [];
  /** Every word in the content, in alphabetical order, so the ones that begin alike sit together. */
  private readonly words: string[];
  private readonly standings = new Map<string, Map<number, Standing>>();

  constructor(private readonly index: ContentIndex) {
    for (const storyline of index.storylines) {
      const realm = index.realmOf(storyline);
      const branch = this.add({ kind: 'branch', storyline });
      this.read(branch, storyline.title, WEIGHT.title, true);
      for (const slug of index.tagsOf(storyline)) {
        this.read(branch, index.tag(slug)?.name ?? slug, WEIGHT.about, false);
      }
      if (realm) this.read(branch, REALMS[realm].name, WEIGHT.about, false);

      for (const node of storyline.nodes) {
        const entry = this.add({ kind: 'node', storyline, node });
        this.read(entry, node.headline, WEIGHT.headline, true);
        for (const point of node.points) this.read(entry, point.text, WEIGHT.point, true);
        this.read(entry, storyline.title, WEIGHT.about, false);
      }
    }
    // Only tags in use: one that no storyline carries leads nowhere.
    for (const tag of index.topTags(Infinity)) {
      this.read(this.add({ kind: 'tag', tag }), tag.name, WEIGHT.name, true);
    }
    this.words = [...this.standings.keys()].sort(ascending);
  }

  private add(found: Found): number {
    return this.things.push(found) - 1;
  }

  private read(thing: number, text: string, weight: number, own: boolean): void {
    for (const { folded } of wordsOf(text)) {
      const where = this.standings.get(folded) ?? new Map<number, Standing>();
      const before = where.get(thing);
      where.set(thing, {
        weight: Math.max(before?.weight ?? 0, weight),
        own: own || (before?.own ?? false),
      });
      this.standings.set(folded, where);
    }
  }

  /**
   * The words that answer a term, each with how much of its weight it keeps.
   * Those that begin with it follow one another from the first that is not
   * before it.
   */
  private *answering(term: string): Generator<[word: string, factor: number]> {
    let low = 0;
    let high = this.words.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.words[middle] < term) low = middle + 1;
      else high = middle;
    }
    for (let at = low; at < this.words.length && this.words[at].startsWith(term); at++) {
      yield [this.words[at], this.words[at] === term ? 1 : BEGINS_WITH];
    }
    for (const word of singulars(term)) {
      if (this.standings.has(word)) yield [word, SINGULAR];
    }
  }

  /** Everything in which each term is answered by some word, and at least one by a word of its own. */
  private matches(terms: readonly string[]): Match[] {
    let all: Map<number, { score: number; own: boolean }> | null = null;
    for (const term of terms) {
      const here = new Map<number, Standing>();
      for (const [word, factor] of this.answering(term)) {
        for (const [thing, standing] of this.standings.get(word)!) {
          const before = here.get(thing);
          here.set(thing, {
            weight: Math.max(before?.weight ?? 0, standing.weight * factor),
            own: standing.own || (before?.own ?? false),
          });
        }
      }
      const next = new Map<number, { score: number; own: boolean }>();
      for (const [thing, standing] of here) {
        const before: { score: number; own: boolean } | undefined = all
          ? all.get(thing)
          : { score: 0, own: false };
        if (!before) continue;
        next.set(thing, { score: before.score + standing.weight, own: before.own || standing.own });
      }
      all = next;
      if (all.size === 0) break;
    }
    return [...(all ?? [])]
      .filter(([, match]) => match.own)
      .map(([thing, match]) => ({ found: this.things[thing], score: match.score }))
      .sort(inOrder);
  }

  search(query: string): SearchMatches {
    const terms = searchTerms(query);
    const matches = terms.length > 0 ? this.matches(terms) : [];
    const nodes = matches.filter((match) => match.found.kind === 'node');
    return {
      terms,
      branches: matches
        .flatMap(({ found }) => (found.kind === 'branch' ? [found.storyline] : []))
        .slice(0, SEARCH_LIMITS.branches),
      tags: matches
        .flatMap(({ found }) => (found.kind === 'tag' ? [{ ...found.tag }] : []))
        .slice(0, SEARCH_LIMITS.tags),
      nodes: nodes.slice(0, SEARCH_LIMITS.nodes).flatMap(({ found }) =>
        found.kind === 'node'
          ? [{ storyline: found.storyline, node: found.node, excerpt: excerpt(found.node, terms) }]
          : [],
      ),
      nodeCount: nodes.length,
    };
  }
}

/**
 * What to quote of an entry: nothing when its headline answers every term,
 * otherwise the point that answers the most of the terms the headline does not.
 */
function excerpt(node: ContentNode, terms: readonly string[]): string | null {
  const answered = (text: string, wanted: readonly string[]) => {
    const words = wordsOf(text);
    return wanted.filter((term) => words.some((word) => answers(word.folded, term)));
  };
  const inHeadline = answered(node.headline, terms);
  const missing = terms.filter((term) => !inHeadline.includes(term));
  if (missing.length === 0) return null;

  let best: { text: string; count: number } | null = null;
  for (const point of node.points) {
    const count = answered(point.text, missing).length;
    if (count > (best?.count ?? 0)) best = { text: point.text, count };
  }
  return best ? excerptOf(best.text, missing) : null;
}
