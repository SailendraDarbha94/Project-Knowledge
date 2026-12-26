/**
 * Browser-side calls for the storylines a reader follows. Like the calls for
 * personal trees, they go through this site's own `/api`, carry the person's
 * sign-in token and are never cached. All but one answer with the whole list
 * as it now stands.
 */
import { followListSchema, type DigestFrequency, type FollowList } from '@yggdrasil/shared';
import { call } from '@/lib/trees/api';

export async function listFollows(token: string): Promise<FollowList> {
  return followListSchema.parse(await call('me/follows', token));
}

export async function followStoryline(token: string, slug: string): Promise<FollowList> {
  return followListSchema.parse(await call(`me/follows/${slug}`, token, { method: 'PUT' }));
}

export async function unfollowStoryline(token: string, slug: string): Promise<FollowList> {
  return followListSchema.parse(await call(`me/follows/${slug}`, token, { method: 'DELETE' }));
}

/** The person has been told what grew on these storylines. */
export async function markFollowsSeen(token: string, slugs: readonly string[]): Promise<void> {
  await call('me/follows/seen', token, { method: 'POST', body: { slugs } });
}

export async function setDigest(
  token: string,
  frequency: DigestFrequency,
  timeZone: string,
): Promise<FollowList> {
  return followListSchema.parse(
    await call('me/follows/digest', token, { method: 'PATCH', body: { frequency, timeZone } }),
  );
}

/** Stops the digests with the key from the foot of one. Needs no sign-in. */
export async function stopDigest(key: string): Promise<void> {
  await call(`digests/stop?key=${encodeURIComponent(key)}`, null, { method: 'POST' });
}

/** The time zone this browser keeps, such as `Asia/Kolkata`: a digest goes out by the reader's clock. */
export function deviceTimeZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
