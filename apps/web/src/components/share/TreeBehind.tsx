'use client';

import { treeSnapshotSchema, type TreeSnapshot } from '@yggdrasil/shared';
import { draws, focusFromPath, readOn, type TreeAt } from '@yggdrasil/tree';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useAccount } from '@/components/account/AccountProvider';
import { useShowTree } from '@/components/universe/TreeProvider';
import { fetchCommunityTree } from '@/lib/community/api';
import { call, fetchTree } from '@/lib/trees/api';

/** Fetches the tree a link names. Null for a personal one while nobody is signed in to read it. */
async function fetchNamed(
  on: TreeAt,
  idToken: (() => Promise<string>) | null,
): Promise<TreeSnapshot | null> {
  if (on.kind === 'personal') {
    if (on.published) return (await fetchCommunityTree(on.id)).tree;
    return idToken ? (await fetchTree(await idToken(), on.id)).tree : null;
  }
  const path = on.kind === 'realm' ? `realms/${on.realm}/tree` : 'tree';
  return treeSnapshotSchema.parse(await call(path, null));
}

/**
 * Puts the tree a shared link names behind the page (`on` in `share.ts` of
 * `packages/tree`). A storyline's address opens it on its own realm's tree;
 * somebody who shared it from the Now tree, or from a tree of their own,
 * meant it to be seen there.
 *
 * The page has named its own tree by the time this one arrives, and the scene
 * swaps to it. When it cannot be had (a personal tree the reader may not see,
 * or one that no longer draws the storyline) the page's own tree stays.
 * Draws nothing.
 */
export function TreeBehind() {
  const pathname = usePathname();
  const on = readOn(useSearchParams());
  const show = useShowTree();
  const { account, idToken } = useAccount();
  const signedIn = account.status === 'signedIn';
  const kind = on?.kind;
  const name = on?.kind === 'realm' ? on.realm : on?.kind === 'personal' ? on.id : null;
  const published = on?.kind === 'personal' && on.published;

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    fetchNamed(on, signedIn ? idToken : null).then(
      (tree) => {
        if (!cancelled && tree && draws(tree, focusFromPath(pathname))) show(tree);
      },
      // The page's own tree is behind it already.
      () => {},
    );
    return () => {
      cancelled = true;
    };
    // `on` is a new object on every render; what it names is in the three values after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, kind, name, published, signedIn, idToken, show]);

  return null;
}
