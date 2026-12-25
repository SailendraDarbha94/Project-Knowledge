import type { Metadata } from 'next';
import { Moderation } from '@/components/moderation/Moderation';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Reports',
  robots: { index: false },
};

/**
 * Where moderators decide about what people report. The page itself is the
 * same for everyone and says nothing: what was reported is fetched in the
 * browser, and the API hands it only to a moderator.
 */
export default async function ModerationPage() {
  const tree = await getTree();
  return (
    <>
      <TreeAnchor tree={tree} keep={{ any: true }} />
      <Moderation />
    </>
  );
}
