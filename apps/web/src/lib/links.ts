import type { BranchRef, RealmSlug } from '@yggdrasil/shared';

/** A realm's own tree, or the Now tree. */
export const treeHref = (realm: RealmSlug | null) => (realm ? `/r/${realm}` : '/');

/** A tree a signed-in reader put together. Only they and the people they share it with can open it. */
export const personalTreeHref = (id: string) => `/y/${id}`;

/**
 * A storyline's page. One that a person wrote has no public page: it is read
 * through the tree it is on, `treeId`.
 */
export const storylineHref = (
  branch: Pick<BranchRef, 'slug' | 'written'>,
  treeId: string | null = null,
) =>
  branch.written && treeId ? `${personalTreeHref(treeId)}/b/${branch.slug}` : `/b/${branch.slug}`;

/** The page of one entry of a storyline, public or written. */
export const entryHref = (
  id: string,
  branch: Pick<BranchRef, 'slug' | 'written'>,
  treeId: string | null = null,
) => (branch.written && treeId ? `${storylineHref(branch, treeId)}/n/${id}` : `/n/${id}`);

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
