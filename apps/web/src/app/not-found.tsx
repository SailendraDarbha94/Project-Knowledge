import Link from 'next/link';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

export default async function NotFound() {
  const tree = await getTree();
  return (
    <div className="notice">
      {/* Whatever tree is on screen stays; arriving here directly, the Now tree stands in. */}
      <TreeAnchor tree={tree} keep={{ any: true }} />
      <h1>Nothing grows here</h1>
      <p>That realm, branch, node or tag isn’t part of the tree.</p>
      <Link href="/">Back to the world tree</Link>
    </div>
  );
}
