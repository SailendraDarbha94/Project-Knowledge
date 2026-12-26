/**
 * Server-side readers for the public graph API. Each result carries a cache
 * lifetime, so it is prerendered into the page shell and refreshed in the
 * background: a reader in Sydney never waits on the origin database.
 */
import {
  branchDetailSchema,
  communityTreeSchema,
  nodeDetailSchema,
  tagBranchesSchema,
  treeSnapshotSchema,
  type BranchDetail,
  type BranchSort,
  type CommunityTree,
  type NodeDetail,
  type RealmSlug,
  type TagBranches,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import { cacheLife, cacheTag } from 'next/cache';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

/** Resolves to `null` when the API says the resource does not exist. */
async function read(path: string): Promise<unknown> {
  const response = await fetch(`${API_URL}/v1${path}`, {
    headers: { accept: 'application/json' },
  });
  // A malformed id or slug cannot name anything either.
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) {
    throw new Error(`Graph API responded ${response.status} for ${path}`);
  }
  return response.json();
}

/** The "Now" tree: the most recently active storylines of every realm. */
export async function getTree(): Promise<TreeSnapshot> {
  'use cache';
  cacheLife('minutes');
  cacheTag('tree');
  return treeSnapshotSchema.parse(await read('/tree'));
}

/** One realm's tree. Null when no storylines live in the realm. */
export async function getRealmTree(realm: RealmSlug): Promise<TreeSnapshot | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('tree', `realm:${realm}`);
  const body = await read(`/realms/${realm}/tree`);
  return body === null ? null : treeSnapshotSchema.parse(body);
}

/**
 * The tree a storyline is at home on: its realm's, or the Now tree for a
 * storyline that lives in none.
 */
export async function getTreeOf(realm: RealmSlug | null): Promise<TreeSnapshot> {
  return (realm ? await getRealmTree(realm) : null) ?? getTree();
}

export async function getBranch(slug: string): Promise<BranchDetail | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(`branch:${slug}`);
  const body = await read(`/branches/${encodeURIComponent(slug)}`);
  return body === null ? null : branchDetailSchema.parse(body);
}

export async function getNode(id: string): Promise<NodeDetail | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(`node:${id}`);
  const body = await read(`/nodes/${encodeURIComponent(id)}`);
  return body === null ? null : nodeDetailSchema.parse(body);
}

export async function getTagBranches(
  slug: string,
  sort: BranchSort,
  cursor?: string,
  /** Lists this realm's storylines first. */
  realm?: RealmSlug,
): Promise<TagBranches | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(`tag:${slug}`);
  const query = new URLSearchParams({ sort });
  if (cursor) query.set('cursor', cursor);
  if (realm) query.set('realm', realm);
  const body = await read(
    `/tags/${encodeURIComponent(slug)}/branches?${query.toString()}`,
  );
  return body === null ? null : tagBranchesSchema.parse(body);
}

/**
 * A tree somebody published, for the picture beside a link to it. Not cached:
 * its owner may take it back, or a moderator take it down, at any moment. The
 * pages themselves fetch it in the browser.
 */
export async function getCommunityTree(id: string): Promise<CommunityTree | null> {
  const body = await read(`/community/${encodeURIComponent(id)}`);
  return body === null ? null : communityTreeSchema.parse(body);
}
