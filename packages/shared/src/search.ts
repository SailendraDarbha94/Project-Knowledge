/**
 * How search reads text. The API uses it to find things and the website and
 * the app use it to mark what was found, so the three never disagree about
 * what a match is. Nothing here knows about storylines: it is words only.
 */

/** What one search may ask for and what it gets back. */
export const SEARCH_LIMITS = {
  /** Shorter than this, what was typed matches too much to be worth asking. */
  queryMin: 2,
  queryChars: 80,
  /** Words of what was typed that count; any more are ignored. */
  terms: 6,
  /** How many of each kind one answer lists. */
  branches: 5,
  tags: 5,
  nodes: 12,
  /** How much of a point an entry's result quotes. */
  excerptChars: 150,
} as const;

/** A run of letters and digits in a text, and where it stands there. */
export interface Word {
  start: number;
  end: number;
  /** The word as it is compared: see `fold`. */
  folded: string;
}

const WORD = /[\p{L}\p{N}]+/gu;

/**
 * A word as search compares it: lower case, accents taken off. So "Élysée"
 * is found by "elysee", and "KYIV" by "kyiv".
 */
export function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
}

/** The words of a text, in order. Anything that is not a letter or a digit only separates them. */
export function wordsOf(text: string): Word[] {
  return Array.from(text.matchAll(WORD), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
    folded: fold(match[0]),
  }));
}

/** What a search looks for: the words that were typed, each once. */
export function searchTerms(query: string): string[] {
  return [...new Set(wordsOf(query).map((word) => word.folded))].slice(0, SEARCH_LIMITS.terms);
}

/**
 * What a plural would be as one: "missiles" is also looked for as "missile",
 * "strikes" as "strike", "countries" as "country". English only, and only the
 * plain endings, so some are no words at all; those simply find nothing.
 */
export function singulars(term: string): string[] {
  if (term.length < 4 || !term.endsWith('s')) return [];
  if (term.endsWith('ies')) return [`${term.slice(0, -3)}y`, term.slice(0, -1)];
  return term.endsWith('es') ? [term.slice(0, -1), term.slice(0, -2)] : [term.slice(0, -1)];
}

/**
 * Whether a word answers a term: it is the term, begins with it, or is the
 * one of which the term is the plural. "iran" finds "Iranian", and somebody
 * still typing "ukr" already finds "Ukraine".
 */
export const answers = (folded: string, term: string): boolean =>
  folded.startsWith(term) || singulars(term).includes(folded);

/** A piece of a text, and whether it is something the search looked for. */
export interface Marked {
  text: string;
  hit: boolean;
}

/**
 * A text cut into the pieces that answer the terms and the pieces between
 * them, in order, for showing what was found. Of a longer word only the part
 * that was typed is marked.
 */
export function markTerms(text: string, terms: readonly string[]): Marked[] {
  const parts: Marked[] = [];
  let at = 0;
  for (const word of wordsOf(text)) {
    // The longest term a word begins with is the one it was found by.
    const length = Math.max(
      0,
      ...terms.filter((term) => answers(word.folded, term)).map((term) => term.length),
    );
    if (length === 0) continue;
    // Folding can change a word's length; the mark never runs past the word.
    const end = Math.min(word.start + length, word.end);
    if (word.start > at) parts.push({ text: text.slice(at, word.start), hit: false });
    parts.push({ text: text.slice(word.start, end), hit: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false });
  return parts;
}
