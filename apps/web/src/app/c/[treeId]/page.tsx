import { CommunityBar } from '@/components/community/CommunityBar';
import { OnceShown } from '@/components/trees/PersonalTreeScope';

/** A published tree. Its layout fetches it and puts it on screen; this says what it is. */
export default function CommunityTreePage() {
  return (
    <OnceShown>
      <CommunityBar />
    </OnceShown>
  );
}
