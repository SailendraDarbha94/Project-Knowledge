import {
  hasGrown,
  type DigestFrequency,
  type FollowedStoryline,
  type FollowList,
} from '@yggdrasil/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { explainTreeError } from '../trees/api';
import {
  followStoryline,
  listFollows,
  markFollowsSeen,
  setDigest,
  unfollowStoryline,
} from './api';
import { deviceTimeZone } from './words';

interface FollowsState {
  /** What the signed-in person follows. Null while signed out or still loading. */
  follows: FollowList | null;
  /** The list could not be fetched. */
  failed: boolean;
  reload(): void;
  follow(slug: string): Promise<void>;
  unfollow(slug: string): Promise<void>;
  /** They have been told what grew on these storylines, so none of it is new any more. */
  markSeen(slugs: readonly string[]): void;
  /** How often what grew is emailed. It goes out by this phone's clock. */
  chooseDigest(frequency: DigestFrequency): Promise<void>;
}

const FollowsContext = createContext<FollowsState | null>(null);

/** How long somebody has to have been away for their return to be worth asking what grew. */
const AWAY_MS = 5 * 60 * 1000;

const UNFILLED = 'That storyline cannot be followed.';

/**
 * The storylines the signed-in person follows and what grew on each since
 * they last looked: the same list as on the website. The button on a
 * storyline, the card under the header and the screen that lists them all
 * read the same copy.
 */
export function FollowsProvider({ children }: { children: ReactNode }) {
  const { account, idToken } = useAccount();
  // Changes when somebody else signs in, not only when someone signs out.
  const who = account.status === 'signedIn' ? account.email : null;
  const [follows, setFollows] = useState<FollowList | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /**
   * Counts the answers that came back from following, unfollowing and the
   * digest choice. Each carries the whole list, so a list that was asked for
   * before one of them and arrives after it is the older of the two.
   */
  const changes = useRef(0);

  useEffect(() => setFollows(null), [who]);
  useEffect(() => {
    setFailed(false);
    if (who === null) return;
    let cancelled = false;
    const asked = changes.current;
    idToken()
      .then(listFollows)
      .then(
        (list) => {
          if (!cancelled && asked === changes.current) setFollows(list);
        },
        () => {
          if (!cancelled) setFailed(true);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [who, idToken, attempt]);
  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  // The app can stay open for days. Somebody who comes back to it hears what grew meanwhile.
  useEffect(() => {
    if (who === null) return;
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      else if (state === 'active' && leftAt !== null && Date.now() - leftAt > AWAY_MS) reload();
    });
    return () => subscription.remove();
  }, [who, reload]);

  const actions = useMemo(() => {
    const run = async (work: (token: string) => Promise<FollowList>): Promise<void> => {
      try {
        const list = await work(await idToken());
        changes.current += 1;
        setFollows(list);
      } catch (error) {
        throw explainTreeError(error, UNFILLED);
      }
    };
    return {
      follow: (slug: string) => run((token) => followStoryline(token, slug)),
      unfollow: (slug: string) => run((token) => unfollowStoryline(token, slug)),
      chooseDigest: (frequency: DigestFrequency) =>
        run((token) => setDigest(token, frequency, deviceTimeZone())),
      markSeen: (slugs: readonly string[]) => {
        setFollows(
          (all) =>
            all && {
              ...all,
              items: all.items.map((item) =>
                slugs.includes(item.slug) ? { ...item, newEntries: [], grownEntries: [] } : item,
              ),
            },
        );
        // When this does not arrive, they hear about it once more another time.
        idToken()
          .then((token) => markFollowsSeen(token, slugs))
          .catch(() => {});
      },
    };
  }, [idToken]);

  const state = useMemo(
    () => ({ follows, failed, reload, ...actions }),
    [follows, failed, reload, actions],
  );
  return <FollowsContext value={state}>{children}</FollowsContext>;
}

export function useFollows(): FollowsState {
  const state = useContext(FollowsContext);
  if (!state) throw new Error('useFollows must be used inside <FollowsProvider>');
  return state;
}

/** The followed storylines that have something the reader has not been told about. */
export const grownAmong = (follows: FollowList | null): FollowedStoryline[] =>
  (follows?.items ?? []).filter(hasGrown);
