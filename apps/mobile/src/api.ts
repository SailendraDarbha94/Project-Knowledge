/**
 * Readers for the public graph API: the same endpoints the website reads,
 * checked against the same schemas.
 */
import {
  branchDetailSchema,
  branchListSchema,
  nodeDetailSchema,
  searchResultsSchema,
  tagBranchesSchema,
  treeSnapshotSchema,
  type BranchDetail,
  type BranchSort,
  type BranchStats,
  type NodeDetail,
  type RealmSlug,
  type SearchResults,
  type TagBranches,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import Constants from 'expo-constants';

const API_PORT = 4000;

/**
 * Where the API is.
 *
 * `EXPO_PUBLIC_API_URL` wins when set; a published app must set it, to the
 * address the API is hosted at. Without it the app assumes it is being
 * developed: the phone loaded its code from a computer on the same network
 * (`expo start`), and the API runs on that computer too, so the app asks
 * there. In a browser preview that computer is `localhost`.
 */
export function apiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const devServer = Constants.expoConfig?.hostUri;
  const host = devServer ? devServer.split(':')[0] : 'localhost';
  return `http://${host}:${API_PORT}`;
}

/** Thrown when the API cannot be reached at all, as opposed to answering with an error. */
export class UnreachableError extends Error {
  constructor(readonly url: string) {
    super(`Could not reach the API at ${url}`);
  }
}

/** Reads what anybody may read. Resolves to `null` when the API says the resource does not exist. */
export async function read(path: string): Promise<unknown> {
  const base = apiUrl();
  let response: Response;
  try {
    response = await fetch(`${base}/v1${path}`, { headers: { accept: 'application/json' } });
  } catch {
    throw new UnreachableError(base);
  }
  // A malformed id or slug cannot name anything either.
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`);
  return response.json();
}

/** One realm's tree, or the "Now" tree for `null`. Null when the realm has no storylines. */
export async function getTree(realm: RealmSlug | null): Promise<TreeSnapshot | null> {
  const body = await read(realm ? `/realms/${realm}/tree` : '/tree');
  return body === null ? null : treeSnapshotSchema.parse(body);
}

/** A storyline with its newest entries: the first page of them, or as many as `limit` says. */
export async function getBranch(slug: string, limit?: number): Promise<BranchDetail | null> {
  const query = limit ? `?limit=${limit}` : '';
  const body = await read(`/branches/${encodeURIComponent(slug)}${query}`);
  return body === null ? null : branchDetailSchema.parse(body);
}

export async function getNode(id: string): Promise<NodeDetail | null> {
  const body = await read(`/nodes/${encodeURIComponent(id)}`);
  return body === null ? null : nodeDetailSchema.parse(body);
}

export async function getTagBranches(
  slug: string,
  sort: BranchSort,
  /** Lists this realm's storylines first. */
  realm: RealmSlug | null,
  cursor?: string,
): Promise<TagBranches | null> {
  const query = [`sort=${sort}`];
  if (realm) query.push(`realm=${realm}`);
  if (cursor) query.push(`cursor=${encodeURIComponent(cursor)}`);
  const body = await read(`/tags/${encodeURIComponent(slug)}/branches?${query.join('&')}`);
  return body === null ? null : tagBranchesSchema.parse(body);
}

/** Every storyline that can be pinned to a tree of the reader's own, realm by realm. */
export async function getBranches(): Promise<BranchStats[]> {
  const body = await read('/branches');
  return body === null ? [] : branchListSchema.parse(body).items;
}

/** Storylines, tags and entries that say what was typed. Null when it was too little to search for. */
export async function search(query: string): Promise<SearchResults | null> {
  const body = await read(`/search?q=${encodeURIComponent(query.trim())}`);
  return body === null ? null : searchResultsSchema.parse(body);
}
