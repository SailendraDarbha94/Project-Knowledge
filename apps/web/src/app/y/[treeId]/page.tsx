import { OnceShown } from '@/components/trees/PersonalTreeScope';
import { TreeBar } from '@/components/trees/TreeBar';

/** A personal tree. Its layout fetches it and puts it on screen; this says what it is. */
export default function PersonalTreePage() {
  return (
    <OnceShown>
      <TreeBar />
    </OnceShown>
  );
}
