/**
 * Server-side readers for the public graph API. Each result carries a cache
 * lifetime, so it is prerendered into the page shell and refreshed in the
 * background: a reader in Sydney never waits on the origin database.
 */
import {
  branchDetailSchema,
  nodeDetailSchema,
  tagBranchesSchema,
  treeSnapshotSchema,
  type BranchDetail,
  type BranchSort,
  type NodeDetail,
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

export async function getTree(): Promise<TreeSnapshot> {
  'use cache';
  cacheLife('minutes');
  cacheTag('tree');
  return treeSnapshotSchema.parse(await read('/tree'));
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
): Promise<TagBranches | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(`tag:${slug}`);
  const query = new URLSearchParams({ sort });
  if (cursor) query.set('cursor', cursor);
  const body = await read(
    `/tags/${encodeURIComponent(slug)}/branches?${query.toString()}`,
  );
  return body === null ? null : tagBranchesSchema.parse(body);
}
