/**
 * Browser-side calls for the community tab. What is published reads the same
 * for everybody and needs no token; what a person does there carries theirs.
 */
import {
  blockedListSchema,
  commentPageSchema,
  commentSchema,
  communityLikeSchema,
  communityPageSchema,
  communityTreeSchema,
  publicationSchema,
  takenDownCommentsSchema,
  type Comment,
  type CommentPage,
  type CommunityLike,
  type CommunityPage,
  type CommunitySort,
  type CommunityTree,
  type Publication,
  type PublishTree,
  type RealmSlug,
  type TakenDownComments,
} from '@yggdrasil/shared';
import { call } from '@/lib/trees/api';

export async function listCommunity(
  sort: CommunitySort,
  realm: RealmSlug | null,
  cursor: string | null = null,
): Promise<CommunityPage> {
  const query = new URLSearchParams({ sort });
  if (realm) query.set('realm', realm);
  if (cursor) query.set('cursor', cursor);
  return communityPageSchema.parse(await call(`community?${query}`, null));
}

/** A published tree with everything its scene draws. */
export async function fetchCommunityTree(id: string): Promise<CommunityTree> {
  return communityTreeSchema.parse(await call(`community/${id}`, null));
}

export async function listComments(id: string, cursor: string | null = null): Promise<CommentPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return commentPageSchema.parse(await call(`community/${id}/comments${query}`, null));
}

/** The public copy of one's own tree, if there is one. */
export async function fetchPublication(token: string, treeId: string): Promise<Publication> {
  return publicationSchema.parse(await call(`me/trees/${treeId}/publication`, token));
}

export async function publishTree(
  token: string,
  treeId: string,
  body: PublishTree,
): Promise<Publication> {
  return publicationSchema.parse(
    await call(`me/trees/${treeId}/publication`, token, { method: 'PUT', body }),
  );
}

export async function withdrawTree(token: string, treeId: string): Promise<void> {
  await call(`me/trees/${treeId}/publication`, token, { method: 'DELETE' });
}

/** Whether this person likes a published tree. */
export async function fetchLike(token: string, id: string): Promise<CommunityLike> {
  return communityLikeSchema.parse(await call(`me/community/${id}/like`, token));
}

export async function setLike(token: string, id: string, liked: boolean): Promise<CommunityLike> {
  return communityLikeSchema.parse(
    await call(`me/community/${id}/like`, token, { method: liked ? 'PUT' : 'DELETE' }),
  );
}

export async function addComment(token: string, id: string, text: string): Promise<Comment> {
  return commentSchema.parse(
    await call(`me/community/${id}/comments`, token, { method: 'POST', body: { text } }),
  );
}

export async function deleteComment(token: string, id: string, commentId: string): Promise<void> {
  await call(`me/community/${id}/comments/${commentId}`, token, { method: 'DELETE' });
}

/** This person's own comments on a tree that a moderator took down. */
export async function listTakenDownComments(token: string, id: string): Promise<TakenDownComments> {
  return takenDownCommentsSchema.parse(
    await call(`me/community/${id}/taken-down-comments`, token),
  );
}

/** Reports a published tree, or with `commentId` a comment on it. */
export async function reportToModerators(
  token: string,
  id: string,
  commentId: string | null,
  reason: string,
): Promise<void> {
  const path = commentId ? `me/community/${id}/comments/${commentId}` : `me/community/${id}`;
  await call(`${path}/report`, token, { method: 'POST', body: { reason } });
}

/** The handles of the people this person blocked. */
export async function listBlocked(token: string): Promise<string[]> {
  return blockedListSchema.parse(await call('me/blocks', token)).items.map(({ handle }) => handle);
}
