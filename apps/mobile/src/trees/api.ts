/**
 * Calls for the signed-in reader's own trees and the ones shared with them.
 * Each carries their sign-in token; the API answers for nobody else's trees.
 */
import {
  blockedListSchema,
  branchDetailSchema,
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
import { authed } from '../account/api';
import { ApiError } from '../account/messages';
import { read } from '../api';

export async function listTrees(token: string): Promise<PersonalTreeSummary[]> {
  return personalTreeListSchema.parse(await authed(token, '/me/trees')).items;
}

export async function createTree(token: string, title: string): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, '/me/trees', { method: 'POST', body: { title } }),
  );
}

/** Null when the server says there is no such thing for this person to see. */
async function orNull<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

/** One tree with everything its scene draws. Null when it is neither theirs nor shared with them. */
export async function fetchTree(token: string, id: string): Promise<PersonalTree | null> {
  const body = await orNull(authed(token, `/me/trees/${id}`));
  return body === null ? null : personalTreeSchema.parse(body);
}

/** How the calls below get the reader's token. A published copy is there for anybody, and needs none. */
type IdToken = () => Promise<string>;

async function readWritten(idToken: IdToken, tree: TreeRef, path: string): Promise<unknown> {
  return tree.published
    ? read(`/community/${tree.id}/${path}`)
    : orNull(authed(await idToken(), `/me/trees/${tree.id}/${path}`));
}

/** A storyline written on a tree, with all its entries. */
export async function fetchStoryline(
  idToken: IdToken,
  tree: TreeRef,
  storylineId: string,
): Promise<BranchDetail | null> {
  const body = await readWritten(idToken, tree, `storylines/${storylineId}`);
  return body === null ? null : branchDetailSchema.parse(body);
}

/** A written entry, whole. */
export async function fetchEntry(
  idToken: IdToken,
  tree: TreeRef,
  nodeId: string,
): Promise<NodeDetail | null> {
  const body = await readWritten(idToken, tree, `nodes/${nodeId}`);
  return body === null ? null : nodeDetailSchema.parse(body);
}

export async function renameTree(
  token: string,
  id: string,
  title: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}`, { method: 'PATCH', body: { title } }),
  );
}

export async function deleteTree(token: string, id: string): Promise<void> {
  await authed(token, `/me/trees/${id}`, { method: 'DELETE' });
}

export async function pinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}/branches/${slug}`, { method: 'PUT' }),
  );
}

export async function unpinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}/branches/${slug}`, { method: 'DELETE' }),
  );
}

export async function createStoryline(
  token: string,
  treeId: string,
  body: NewStoryline,
): Promise<WrittenEntrySaved> {
  return writtenEntrySavedSchema.parse(
    await authed(token, `/me/trees/${treeId}/storylines`, { method: 'POST', body }),
  );
}

export async function updateStoryline(
  token: string,
  treeId: string,
  storylineId: string,
  body: UpdateStoryline,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${treeId}/storylines/${storylineId}`, { method: 'PATCH', body }),
  );
}

export async function deleteStoryline(
  token: string,
  treeId: string,
  storylineId: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${treeId}/storylines/${storylineId}`, { method: 'DELETE' }),
  );
}

export async function createEntry(
  token: string,
  treeId: string,
  storylineId: string,
  body: WrittenNode,
): Promise<WrittenEntrySaved> {
  return writtenEntrySavedSchema.parse(
    await authed(token, `/me/trees/${treeId}/storylines/${storylineId}/nodes`, {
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
    await authed(token, `/me/trees/${treeId}/nodes/${nodeId}`, { method: 'PUT', body }),
  );
}

export async function deleteEntry(
  token: string,
  treeId: string,
  nodeId: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${treeId}/nodes/${nodeId}`, { method: 'DELETE' }),
  );
}

/** Who a tree is shared with. */
export async function listReaders(token: string, treeId: string): Promise<TreeReaders> {
  return treeReadersSchema.parse(await authed(token, `/me/trees/${treeId}/readers`));
}

export async function shareTree(
  token: string,
  treeId: string,
  handle: string,
): Promise<TreeReaders> {
  return treeReadersSchema.parse(
    await authed(token, `/me/trees/${treeId}/readers/${encodeURIComponent(handle)}`, {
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
    await authed(token, `/me/trees/${treeId}/readers/${encodeURIComponent(handle)}`, {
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
    await authed(token, `/me/trees/${treeId}/invites`, { method: 'POST', body: { email } }),
  );
}

export async function takeInviteBack(
  token: string,
  treeId: string,
  inviteId: string,
): Promise<TreeReaders> {
  return treeReadersSchema.parse(
    await authed(token, `/me/trees/${treeId}/invites/${inviteId}`, { method: 'DELETE' }),
  );
}

/** The trees others share with this person, and the ones they are invited to. */
export async function listSharedTrees(token: string): Promise<SharedTreeList> {
  return sharedTreeListSchema.parse(await authed(token, '/me/shared-trees'));
}

export async function acceptInvitation(token: string, treeId: string): Promise<SharedTree> {
  return sharedTreeSchema.parse(
    await authed(token, `/me/shared-trees/${treeId}`, { method: 'PUT' }),
  );
}

/** Tells the server that this person has heard about these trees and invitations. */
export async function markTreesSeen(token: string, ids: readonly string[]): Promise<void> {
  await authed(token, '/me/shared-trees/seen', { method: 'POST', body: { ids } });
}

/** Takes a shared tree off this person's list, or turns down the invitation to it. */
export async function leaveSharedTree(token: string, treeId: string): Promise<void> {
  await authed(token, `/me/shared-trees/${treeId}`, { method: 'DELETE' });
}

export async function reportSharedTree(
  token: string,
  treeId: string,
  reason: string,
): Promise<void> {
  await authed(token, `/me/shared-trees/${treeId}/report`, { method: 'POST', body: { reason } });
}

/** The people this person blocked. */
export async function listBlocked(token: string): Promise<BlockedList> {
  return blockedListSchema.parse(await authed(token, '/me/blocks'));
}

export async function blockPerson(token: string, handle: string): Promise<BlockedList> {
  return blockedListSchema.parse(
    await authed(token, `/me/blocks/${encodeURIComponent(handle)}`, { method: 'PUT' }),
  );
}

export async function unblockPerson(token: string, handle: string): Promise<BlockedList> {
  return blockedListSchema.parse(
    await authed(token, `/me/blocks/${encodeURIComponent(handle)}`, { method: 'DELETE' }),
  );
}

/**
 * Turns a refusal from the server into a sentence a person can act on.
 * `unfilled` is what to say when it did not accept what was typed.
 */
export function explainTreeError(error: unknown, unfilled: string): Error {
  if (error instanceof ApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) return new Error(unfilled);
    if (error.status >= 500) {
      return new Error('The server could not take it just now. Try again in a moment.');
    }
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}
