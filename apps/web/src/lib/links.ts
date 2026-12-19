import type { RealmSlug } from '@yggdrasil/shared';

/** A realm's own tree, or the Now tree. */
export const treeHref = (realm: RealmSlug | null) => (realm ? `/r/${realm}` : '/');

/** A tree a signed-in reader put together. Only its owner can open it. */
export const personalTreeHref = (id: string) => `/y/${id}`;

/**
 * A tag's page. Reached from a realm, it keeps that realm's tree behind it
 * and lists the realm's storylines first.
 */
export const tagHref = (slug: string, realm: RealmSlug | null, sort?: string) => {
  const query = new URLSearchParams();
  if (realm) query.set('realm', realm);
  if (sort) query.set('sort', sort);
  const text = query.toString();
  return `/t/${slug}${text ? `?${text}` : ''}`;
};
