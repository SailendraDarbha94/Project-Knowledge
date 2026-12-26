import type { Metadata } from 'next';
import { Following } from '@/components/follows/Following';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Following',
  robots: { index: false },
};

/**
 * The storylines a reader follows and what grew on them. The page itself is
 * the same for everyone and says nothing: the list is fetched in the browser,
 * for whoever is signed in. The digest email links here.
 */
export default async function FollowingPage() {
  const tree = await getTree();
  return (
    <>
      <TreeAnchor tree={tree} keep={{ any: true }} />
      <Following />
    </>
  );
}
