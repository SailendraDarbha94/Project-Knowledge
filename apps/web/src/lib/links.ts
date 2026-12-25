import type { BranchRef, CommunitySort, RealmSlug } from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';

/** A realm's own tree, or the Now tree. */
export const treeHref = (realm: RealmSlug | null) => (realm ? `/r/${realm}` : '/');

/**
 * A tree a signed-in reader put together. Only they and the people they share
 * it with can open it. A copy they published has a page of its own, for anybody.
 */
export const personalTreeHref = ({ id, published }: TreeRef) => (published ? `/c/${id}` : `/y/${id}`);

/** The trees people made public. */
export const communityHref = (sort: CommunitySort = 'newest', realm: RealmSlug | null = null) => {
  const query = new URLSearchParams();
  if (sort !== 'newest') query.set('sort', sort);
  if (realm) query.set('realm', realm);
  const text = query.toString();
  return `/c${text ? `?${text}` : ''}`;
};

/**
 * A storyline's page. One that a person wrote is not among the public ones:
 * it is read through the tree it is on, `tree`.
 */
export const storylineHref = (
  branch: Pick<BranchRef, 'slug' | 'written'>,
  tree: TreeRef | null = null,
) => (branch.written && tree ? `${personalTreeHref(tree)}/b/${branch.slug}` : `/b/${branch.slug}`);

/** The page of one entry of a storyline, public or written. */
export const entryHref = (
  id: string,
  branch: Pick<BranchRef, 'slug' | 'written'>,
  tree: TreeRef | null = null,
) => (branch.written && tree ? `${storylineHref(branch, tree)}/n/${id}` : `/n/${id}`);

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
