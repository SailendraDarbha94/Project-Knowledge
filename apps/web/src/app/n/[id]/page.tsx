import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { NodeOverlay } from '@/components/overlay/NodeOverlay';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getNode, getTreeOf } from '@/lib/api';

type Props = PageProps<'/n/[id]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const node = await getNode(id);
  return node
    ? { title: node.headline, description: node.points[0]?.text }
    : {};
}

export default function NodePage({ params }: Props) {
  // No fallback: the camera is already flying to the node while its content loads.
  return (
    <Suspense fallback={null}>
      <NodeView params={params} />
    </Suspense>
  );
}

async function NodeView({ params }: Pick<Props, 'params'>) {
  const { id } = await params;
  const node = await getNode(id);
  if (!node) notFound();
  // Shown on the tree already on screen when it has this storyline; otherwise on its realm's.
  const tree = await getTreeOf(node.branch.realm);
  return (
    <>
      <TreeAnchor tree={tree} keep={{ branch: node.branch.slug }} />
      <NodeOverlay node={node} />
    </>
  );
}
