import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CommunityTreeScope } from '@/components/community/CommunityTreeScope';
import { getTree } from '@/lib/api';

type Props = LayoutProps<'/c/[treeId]'>;

// Nobody reviews what is published here, so search engines are asked to leave it out.
export const metadata: Metadata = { title: 'Published tree', robots: { index: false } };

/**
 * Around every page of one published tree: the tree, the storylines written
 * on it, and their entries. It stays while the reader moves between them, so
 * the tree is fetched once.
 */
export default function CommunityTreeLayout({ params, children }: Props) {
  return (
    <Suspense fallback={null}>
      <CommunityTreeShell params={params}>{children}</CommunityTreeShell>
    </Suspense>
  );
}

async function CommunityTreeShell({ params, children }: Pick<Props, 'params' | 'children'>) {
  const { treeId } = await params;
  // What stands behind the page when there is no such tree.
  const fallback = await getTree();
  // Keyed by tree: stepping from one to another starts afresh.
  return (
    <CommunityTreeScope key={treeId} id={treeId} fallback={fallback}>
      {children}
    </CommunityTreeScope>
  );
}
