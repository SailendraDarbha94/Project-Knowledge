import { Suspense } from 'react';
import { OnceShown } from '@/components/trees/PersonalTreeScope';
import { StorylinePanel } from '@/components/trees/StorylinePanel';

type Props = PageProps<'/c/[treeId]/b/[storylineId]'>;

/** A storyline written on a published tree. */
export default function PublishedStorylinePage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Panel params={params} />
    </Suspense>
  );
}

async function Panel({ params }: Pick<Props, 'params'>) {
  const { storylineId } = await params;
  return (
    <OnceShown>
      <StorylinePanel key={storylineId} id={storylineId} />
    </OnceShown>
  );
}
