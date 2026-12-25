/**
 * Calls for the community tab. What is published reads the same for everybody
 * and needs no token; what a person does there carries theirs.
 */
import {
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
import { authed } from '../account/api';
import { read } from '../api';

export async function listCommunity(
  sort: CommunitySort,
  realm: RealmSlug | null,
  cursor: string | null = null,
): Promise<CommunityPage> {
  const query = [`sort=${sort}`];
  if (realm) query.push(`realm=${realm}`);
  if (cursor) query.push(`cursor=${encodeURIComponent(cursor)}`);
  return communityPageSchema.parse(await read(`/community?${query.join('&')}`));
}

/** A published tree with everything its scene draws. Null when there is none, or no longer. */
export async function fetchCommunityTree(id: string): Promise<CommunityTree | null> {
  const body = await read(`/community/${id}`);
  return body === null ? null : communityTreeSchema.parse(body);
}

export async function listComments(id: string, cursor: string | null = null): Promise<CommentPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return commentPageSchema.parse(await read(`/community/${id}/comments${query}`));
}

/** The public copy of one's own tree, if there is one. */
export async function fetchPublication(token: string, treeId: string): Promise<Publication> {
  return publicationSchema.parse(await authed(token, `/me/trees/${treeId}/publication`));
}

export async function publishTree(
  token: string,
  treeId: string,
  body: PublishTree,
): Promise<Publication> {
  return publicationSchema.parse(
    await authed(token, `/me/trees/${treeId}/publication`, { method: 'PUT', body }),
  );
}

export async function withdrawTree(token: string, treeId: string): Promise<void> {
  await authed(token, `/me/trees/${treeId}/publication`, { method: 'DELETE' });
}

/** Whether this person likes a published tree. */
export async function fetchLike(token: string, id: string): Promise<CommunityLike> {
  return communityLikeSchema.parse(await authed(token, `/me/community/${id}/like`));
}

export async function setLike(token: string, id: string, liked: boolean): Promise<CommunityLike> {
  return communityLikeSchema.parse(
    await authed(token, `/me/community/${id}/like`, { method: liked ? 'PUT' : 'DELETE' }),
  );
}

export async function addComment(token: string, id: string, text: string): Promise<Comment> {
  return commentSchema.parse(
    await authed(token, `/me/community/${id}/comments`, { method: 'POST', body: { text } }),
  );
}

export async function deleteComment(token: string, id: string, commentId: string): Promise<void> {
  await authed(token, `/me/community/${id}/comments/${commentId}`, { method: 'DELETE' });
}

/** This person's own comments on a tree that a moderator took down. */
export async function listTakenDownComments(token: string, id: string): Promise<TakenDownComments> {
  return takenDownCommentsSchema.parse(
    await authed(token, `/me/community/${id}/taken-down-comments`),
  );
}

/** Reports a published tree, or with `commentId` a comment on it. */
export async function reportToModerators(
  token: string,
  id: string,
  commentId: string | null,
  reason: string,
): Promise<void> {
  const path = commentId ? `/me/community/${id}/comments/${commentId}` : `/me/community/${id}`;
  await authed(token, `${path}/report`, { method: 'POST', body: { reason } });
}
