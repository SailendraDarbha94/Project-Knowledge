/**
 * Browser-side search of the public storylines. It goes through this site's
 * own `/api` like the other calls a page makes after it has painted, and
 * needs no sign-in: what it finds reads the same for everybody.
 */
import { searchResultsSchema, type SearchResults } from '@yggdrasil/shared';

/** How many answers are kept. Somebody typing a long word asks for a dozen. */
const KEPT = 60;

/**
 * What was already found while the page has been open, by what was typed.
 * Deleting a letter then shows the answer of a moment ago without asking.
 */
const found = new Map<string, SearchResults>();

/** Two ways of typing the same thing are one question. */
const keyOf = (query: string) => query.trim().toLowerCase();

/** An answer from earlier, if this was asked before. */
export function remembered(query: string): SearchResults | undefined {
  return found.get(keyOf(query));
}

/** Storylines, tags and entries that say what was typed. `signal` gives up on an answer nobody waits for. */
export async function search(query: string, signal?: AbortSignal): Promise<SearchResults> {
  const response = await fetch(`/api/v1/search?q=${encodeURIComponent(query.trim())}`, {
    headers: { accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`The server responded ${response.status}`);
  const results = searchResultsSchema.parse(await response.json());
  found.set(keyOf(query), results);
  // The oldest goes first: a Map keeps the order things were put in.
  if (found.size > KEPT) found.delete(found.keys().next().value!);
  return results;
}
