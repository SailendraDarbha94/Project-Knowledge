import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CommunityList } from '@/components/community/CommunityList';
import { ListingTrees, TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

// Nobody reviews what is published here, so search engines are asked to leave it out.
export const metadata: Metadata = { title: 'Community', robots: { index: false } };

/** The trees people chose to publish. The list is fetched in the browser: it changes with every like. */
export default async function CommunityPage() {
  const tree = await getTree();
  return (
    <>
      <TreeAnchor tree={tree} keep={{ any: true }} />
      <ListingTrees />
      <Suspense fallback={null}>
        <CommunityList />
      </Suspense>
    </>
  );
}
