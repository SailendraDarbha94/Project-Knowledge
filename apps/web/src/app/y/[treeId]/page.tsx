import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PersonalTreeView } from '@/components/trees/PersonalTreeView';
import { getTree } from '@/lib/api';

type Props = PageProps<'/y/[treeId]'>;

// The page is the same for everyone and says nothing about the tree: whose it
// is and what is on it are fetched in the browser, with the owner's sign-in.
export const metadata: Metadata = {
  title: 'Your tree',
  robots: { index: false },
};

/** One of a reader's own trees. Only its owner can open it. */
export default function PersonalTreePage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <PersonalTreeShell params={params} />
    </Suspense>
  );
}

async function PersonalTreeShell({ params }: Pick<Props, 'params'>) {
  const { treeId } = await params;
  // What stands behind the page when the tree cannot be shown: signed out, or no such tree.
  const fallback = await getTree();
  // Keyed by tree: stepping from one of a reader's trees to another starts afresh.
  return <PersonalTreeView key={treeId} id={treeId} fallback={fallback} />;
}
