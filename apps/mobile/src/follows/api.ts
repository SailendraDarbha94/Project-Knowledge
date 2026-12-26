/**
 * Calls for the storylines the signed-in reader follows: the same ones as on
 * the website. Each carries their sign-in token, and all but one answer with
 * the whole list as it now stands.
 */
import { followListSchema, type DigestFrequency, type FollowList } from '@yggdrasil/shared';
import { authed } from '../account/api';

export async function listFollows(token: string): Promise<FollowList> {
  return followListSchema.parse(await authed(token, '/me/follows'));
}

export async function followStoryline(token: string, slug: string): Promise<FollowList> {
  return followListSchema.parse(await authed(token, `/me/follows/${slug}`, { method: 'PUT' }));
}

export async function unfollowStoryline(token: string, slug: string): Promise<FollowList> {
  return followListSchema.parse(await authed(token, `/me/follows/${slug}`, { method: 'DELETE' }));
}

/** The person has been told what grew on these storylines. */
export async function markFollowsSeen(token: string, slugs: readonly string[]): Promise<void> {
  await authed(token, '/me/follows/seen', { method: 'POST', body: { slugs } });
}

export async function setDigest(
  token: string,
  frequency: DigestFrequency,
  timeZone: string,
): Promise<FollowList> {
  return followListSchema.parse(
    await authed(token, '/me/follows/digest', { method: 'PATCH', body: { frequency, timeZone } }),
  );
}
