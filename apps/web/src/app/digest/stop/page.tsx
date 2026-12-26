import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StopDigest } from '@/components/follows/StopDigest';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Stop the digest emails',
  robots: { index: false },
};

/** Where the "stop these emails" link of a digest leads. */
export default async function StopDigestPage() {
  const tree = await getTree();
  return (
    <>
      <TreeAnchor tree={tree} keep={{ any: true }} />
      {/* It reads the key from the address, which is not known while the page is prerendered. */}
      <Suspense fallback={null}>
        <StopDigest />
      </Suspense>
    </>
  );
}
