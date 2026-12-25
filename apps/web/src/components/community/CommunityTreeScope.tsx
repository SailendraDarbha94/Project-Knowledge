'use client';

import type { CommunityCard, CommunityTree, TreeSnapshot } from '@yggdrasil/shared';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  isGone,
  PersonalTreeContext,
  type PersonalTreeState,
} from '@/components/trees/PersonalTreeScope';
import { useShowTree } from '@/components/universe/TreeProvider';
import { fetchCommunityTree } from '@/lib/community/api';
import { communityHref } from '@/lib/links';

type Counts = Partial<Pick<CommunityCard, 'likeCount' | 'commentCount'>>;

/** The published tree that a page is about, beside what any personal tree has. */
interface CommunityTreeState {
  card: CommunityCard;
  /** Keeps the counts in step with what the reader does. */
  count(change: (card: CommunityCard) => Counts): void;
}

const CommunityTreeContext = createContext<CommunityTreeState | null>(null);

type Loaded =
  | { status: 'loading' | 'missing' | 'failed' }
  | { status: 'ready'; published: CommunityTree };

/**
 * Fetches a published tree in the browser and hands it to the scene and to
 * the page. Anybody may read it, signed in or not. What is written on it is
 * then shown by the same parts that show a reader's own tree.
 */
export function CommunityTreeScope({
  id,
  fallback,
  children,
}: {
  id: string;
  fallback: TreeSnapshot;
  children: ReactNode;
}) {
  const show = useShowTree();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });

  // Fetched again whenever the reader comes back to it: its owner may have
  // published a newer copy, or taken it back.
  useEffect(() => {
    let cancelled = false;
    fetchCommunityTree(id).then(
      (published) => {
        if (!cancelled) setLoaded({ status: 'ready', published });
      },
      (error: unknown) => {
        if (cancelled) return;
        setLoaded((current) =>
          isGone(error)
            ? { status: 'missing' }
            : // A copy that could not be refreshed is better than none.
              current.status === 'ready'
              ? current
              : { status: 'failed' },
        );
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const published = loaded.status === 'ready' ? loaded.published : null;
  const scene = published?.tree ?? null;
  const cannotShow = loaded.status === 'missing' || loaded.status === 'failed';
  // Runs again each time the reader comes back to a page of this tree, which
  // Next keeps mounted out of sight: another tree may be on screen by then.
  useEffect(() => {
    if (scene) show(scene);
    else if (cannotShow) show(fallback);
  }, [scene, cannotShow, fallback, show]);

  const count = useCallback<CommunityTreeState['count']>(
    (change) =>
      setLoaded((current) => {
        if (current.status !== 'ready') return current;
        const { card } = current.published;
        const published = { ...current.published, card: { ...card, ...change(card) } };
        return { status: 'ready', published };
      }),
    [],
  );

  const card = published?.card ?? null;
  const state = useMemo(() => card && { card, count }, [card, count]);
  const title = card?.title;
  const author = card?.authorHandle;
  const tree = useMemo<PersonalTreeState | null>(
    () =>
      scene && title !== undefined && author !== undefined
        ? { at: { id, published: true }, title, scene, sharedBy: author, tree: null }
        : null,
    [id, title, author, scene],
  );

  return (
    <CommunityTreeContext value={state}>
      <PersonalTreeContext value={tree}>
        {cannotShow && (
          <div className="tree-bar" role="alert">
            <span>
              {loaded.status === 'missing'
                ? 'This tree is not in the community tab. Whoever published it may have taken it back.'
                : 'This tree could not be loaded. Reload the page to try again.'}
            </span>
            <Link href={communityHref()}>To the community tab</Link>
          </div>
        )}
        {children}
      </PersonalTreeContext>
    </CommunityTreeContext>
  );
}

/** The published tree around this page. For what is inside `<OnceShown>`. */
export function useCommunityTree(): CommunityTreeState {
  const state = useContext(CommunityTreeContext);
  if (!state) throw new Error('useCommunityTree must be used inside <CommunityTreeScope>');
  return state;
}
