import { Suspense } from 'react';
import { OnceShown } from '@/components/trees/PersonalTreeScope';
import { WrittenEntry } from '@/components/trees/WrittenEntry';

type Props = PageProps<'/c/[treeId]/b/[storylineId]/n/[nodeId]'>;

/** One entry of a storyline written on a published tree. */
export default function PublishedEntryPage({ params }: Props) {
  // No fallback: the camera is already flying to the entry while it loads.
  return (
    <Suspense fallback={null}>
      <Entry params={params} />
    </Suspense>
  );
}

async function Entry({ params }: Pick<Props, 'params'>) {
  const { storylineId, nodeId } = await params;
  return (
    <OnceShown>
      <WrittenEntry key={nodeId} storylineId={storylineId} id={nodeId} />
    </OnceShown>
  );
}
