/**
 * Browser-side calls for personal trees. Like the account calls, they go
 * through this site's own `/api`, carry the person's sign-in token, and are
 * never cached: a personal tree is fetched after the page has painted and is
 * never rendered into the shared HTML.
 */
import {
  blockedListSchema,
  branchDetailSchema,
  branchListSchema,
  nodeDetailSchema,
  personalTreeListSchema,
  personalTreeSchema,
  personalTreeSummarySchema,
  sharedTreeListSchema,
  sharedTreeSchema,
  treeInvitedSchema,
  treeReadersSchema,
  writtenEntrySavedSchema,
  type BlockedList,
  type BranchDetail,
  type BranchStats,
  type NewStoryline,
  type NodeDetail,
  type PersonalTree,
  type PersonalTreeSummary,
  type SharedTree,
  type SharedTreeList,
  type TreeInvited,
  type TreeReaders,
  type UpdateStoryline,
  type WrittenEntrySaved,
  type WrittenNode,
} from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';

export class TreeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * One call to the API. `token` is null for what anybody may read. Resolves to
 * the parsed body, or to null for an answer that has none.
 */
export async function call(
  path: string,
  token: string | null,
  init: { method?: string; body?: unknown } = {},
): Promise<unknown> {
  const response = await fetch(`/api/v1/${path}`, {
    method: init.method ?? 'GET',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : `The server responded ${response.status}`;
    throw new TreeApiError(response.status, message);
  }
  return response.status === 204 ? null : response.json();
}

/**
 * Turns a refusal from the server into a sentence a person can act on.
 * `unfilled` is what to say when it did not accept what was typed.
 */
export function explainTreeError(error: unknown, unfilled: string): Error {
  if (error instanceof TreeApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) return new Error(unfilled);
    if (error.status >= 500) {
      return new Error('The server could not take it just now. Try again in a moment.');
    }
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}

export async function listTrees(token: string): Promise<PersonalTreeSummary[]> {
  return personalTreeListSchema.parse(await call('me/trees', token)).items;
}

export async function createTree(token: string, title: string): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call('me/trees', token, { method: 'POST', body: { title } }),
  );
}

/** One tree with everything its scene draws. */
export async function fetchTree(token: string, id: string): Promise<PersonalTree> {
  return personalTreeSchema.parse(await call(`me/trees/${id}`, token));
}

export async function renameTree(
  token: string,
  id: string,
  title: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}`, token, { method: 'PATCH', body: { title } }),
  );
}

export async function deleteTree(token: string, id: string): Promise<void> {
  await call(`me/trees/${id}`, token, { method: 'DELETE' });
}

export async function pinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}/branches/${slug}`, token, { method: 'PUT' }),
  );
}

export async function unpinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}/branches/${slug}`, token, { method: 'DELETE' }),
  );
}

/** Every storyline that can be pinned. Public, so it needs no token. */
export async function listBranches(): Promise<BranchStats[]> {
  return branchListSchema.parse(await call('branches', null)).items;
}

/** A public storyline with its entries, to choose from what led to a written one. Needs no token. */
export async function fetchPublicStoryline(slug: string): Promise<BranchDetail> {
  return branchDetailSchema.parse(await call(`branches/${slug}?limit=100`, null));
}

/** Where a tree is read: a published copy has an address of its own, for anybody. */
const readingPath = ({ id, published }: TreeRef) => (published ? `community/${id}` : `me/trees/${id}`);

/** A storyline written on a tree, with all its entries. */
export async function fetchStoryline(
  token: string | null,
  tree: TreeRef,
  storylineId: string,
): Promise<BranchDetail> {
  return branchDetailSchema.parse(
    await call(`${readingPath(tree)}/storylines/${storylineId}`, token),
  );
}

/** A written entry, whole. */
export async function fetchEntry(
  token: string | null,
  tree: TreeRef,
  nodeId: string,
): Promise<NodeDetail> {
  return nodeDetailSchema.parse(await call(`${readingPath(tree)}/nodes/${nodeId}`, token));
}

export async function createStoryline(
  token: string,
  treeId: string,
  body: NewStoryline,
): Promise<WrittenEntrySaved> {
  return writtenEntrySavedSchema.parse(
    await call(`me/trees/${treeId}/storylines`, token, { method: 'POST', body }),
  );
}

export async function updateStoryline(
  token: string,
  treeId: string,
  storylineId: string,
  body: UpdateStoryline,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${treeId}/storylines/${storylineId}`, token, { method: 'PATCH', body }),
  );
}

export async function deleteStoryline(
  token: string,
  treeId: string,
  storylineId: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${treeId}/storylines/${storylineId}`, token, { method: 'DELETE' }),
  );
}

export async function createEntry(
  token: string,
  treeId: string,
  storylineId: string,
  body: WrittenNode,
): Promise<WrittenEntrySaved> {
  return writtenEntrySavedSchema.parse(
    await call(`me/trees/${treeId}/storylines/${storylineId}/nodes`, token, {
      method: 'POST',
      body,
    }),
  );
}

export async function updateEntry(
  token: string,
  treeId: string,
  nodeId: string,
  body: WrittenNode,
): Promise<WrittenEntrySaved> {
  return writtenEntrySavedSchema.parse(
    await call(`me/trees/${treeId}/nodes/${nodeId}`, token, { method: 'PUT', body }),
  );
}

export async function deleteEntry(
  token: string,
  treeId: string,
  nodeId: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${treeId}/nodes/${nodeId}`, token, { method: 'DELETE' }),
  );
}

/** Who a tree is shared with. */
export async function listReaders(token: string, treeId: string): Promise<TreeReaders> {
  return treeReadersSchema.parse(await call(`me/trees/${treeId}/readers`, token));
}

export async function shareTree(
  token: string,
  treeId: string,
  handle: string,
): Promise<TreeReaders> {
  return treeReadersSchema.parse(
    await call(`me/trees/${treeId}/readers/${encodeURIComponent(handle)}`, token, {
      method: 'PUT',
    }),
  );
}

export async function unshareTree(
  token: string,
  treeId: string,
  handle: string,
): Promise<TreeReaders> {
  return treeReadersSchema.parse(
    await call(`me/trees/${treeId}/readers/${encodeURIComponent(handle)}`, token, {
      method: 'DELETE',
    }),
  );
}

/** Invites whoever an email address belongs to. */
export async function inviteToTree(
  token: string,
  treeId: string,
  email: string,
): Promise<TreeInvited> {
  return treeInvitedSchema.parse(
    await call(`me/trees/${treeId}/invites`, token, { method: 'POST', body: { email } }),
  );
}

export async function takeInviteBack(
  token: string,
  treeId: string,
  inviteId: string,
): Promise<TreeReaders> {
  return treeReadersSchema.parse(
    await call(`me/trees/${treeId}/invites/${inviteId}`, token, { method: 'DELETE' }),
  );
}

/** The trees others share with this person, and the ones they are invited to. */
export async function listSharedTrees(token: string): Promise<SharedTreeList> {
  return sharedTreeListSchema.parse(await call('me/shared-trees', token));
}

export async function acceptInvitation(token: string, treeId: string): Promise<SharedTree> {
  return sharedTreeSchema.parse(await call(`me/shared-trees/${treeId}`, token, { method: 'PUT' }));
}

/** Tells the server that this person has heard about these trees and invitations. */
export async function markTreesSeen(token: string, ids: readonly string[]): Promise<void> {
  await call('me/shared-trees/seen', token, { method: 'POST', body: { ids } });
}

/** Takes a shared tree off this person's list, or turns down the invitation to it. */
export async function leaveSharedTree(token: string, treeId: string): Promise<void> {
  await call(`me/shared-trees/${treeId}`, token, { method: 'DELETE' });
}

export async function reportSharedTree(
  token: string,
  treeId: string,
  reason: string,
): Promise<void> {
  await call(`me/shared-trees/${treeId}/report`, token, { method: 'POST', body: { reason } });
}

/** The people this person blocked. */
export async function listBlocked(token: string): Promise<BlockedList> {
  return blockedListSchema.parse(await call('me/blocks', token));
}

export async function blockPerson(token: string, handle: string): Promise<BlockedList> {
  return blockedListSchema.parse(
    await call(`me/blocks/${encodeURIComponent(handle)}`, token, { method: 'PUT' }),
  );
}

export async function unblockPerson(token: string, handle: string): Promise<BlockedList> {
  return blockedListSchema.parse(
    await call(`me/blocks/${encodeURIComponent(handle)}`, token, { method: 'DELETE' }),
  );
}
