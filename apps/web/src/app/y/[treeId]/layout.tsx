import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PersonalTreeScope } from '@/components/trees/PersonalTreeScope';
import { getTree } from '@/lib/api';

type Props = LayoutProps<'/y/[treeId]'>;

// These pages are the same for everyone and say nothing about the tree: whose
// it is and what is on it are fetched in the browser, with the reader's sign-in.
export const metadata: Metadata = {
  title: 'Personal tree',
  robots: { index: false },
};

/**
 * Around every page of one personal tree: the tree itself, the storylines
 * written on it, and their entries. It stays while the reader moves between
 * them, so the tree is fetched once.
 */
export default function PersonalTreeLayout({ params, children }: Props) {
  return (
    <Suspense fallback={null}>
      <PersonalTreeShell params={params}>{children}</PersonalTreeShell>
    </Suspense>
  );
}

async function PersonalTreeShell({ params, children }: Pick<Props, 'params' | 'children'>) {
  const { treeId } = await params;
  // What stands behind the page when the tree cannot be shown: signed out, or no such tree.
  const fallback = await getTree();
  // Keyed by tree: stepping from one personal tree to another starts afresh.
  return (
    <PersonalTreeScope key={treeId} id={treeId} fallback={fallback}>
      {children}
    </PersonalTreeScope>
  );
}
