import { useCallback, useEffect, useState } from 'react';

/** What has been read from the API, by key, and when. */
const cache = new Map<string, { value: unknown; at: number; revision: string }>();

/** A copy this fresh is shown without asking again. */
const FRESH_MS = 60_000;

const isFresh = (key: string, revision: string) => {
  const cached = cache.get(key);
  return cached?.revision === revision && Date.now() - cached.at < FRESH_MS;
};

export interface Resource<T> {
  /** Undefined until the first answer. An older copy stays while a newer one loads. */
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  retry: () => void;
}

/**
 * Reads something from the API and remembers it. Opening a storyline a second
 * time shows it at once, and asks again in the background if the copy is over
 * a minute old. A null `key` reads nothing.
 *
 * A new `revision` says that what the key names has changed: it is asked for
 * again however new the copy is, which stays on screen in the meantime.
 */
export function useResource<T>(
  key: string | null,
  load: () => Promise<T>,
  revision = '',
): Resource<T> {
  const [, setVersion] = useState(0);
  const [state, setState] = useState<{
    /** What the last request was for. Null before the first. */
    asked: { key: string; revision: string } | null;
    error?: Error;
    loading: boolean;
  }>({ asked: null, loading: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return;
    const asked = { key, revision };
    if (isFresh(key, revision)) {
      setState({ asked, loading: false });
      return;
    }
    let cancelled = false;
    setState({ asked, loading: true });
    load().then(
      (value) => {
        cache.set(key, { value, at: Date.now(), revision });
        if (cancelled) return;
        setState({ asked, loading: false });
        setVersion((version) => version + 1);
      },
      (error: unknown) => {
        if (cancelled) return;
        setState({
          asked,
          loading: false,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      },
    );
    return () => {
      cancelled = true;
    };
    // `load` is a new function on every render; the key says what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const current = state.asked?.key === key && state.asked.revision === revision;

  return {
    data: key === null ? undefined : (cache.get(key)?.value as T | undefined),
    error: current ? state.error : undefined,
    // Until the effect has run for a new key or revision, it is about to be asked for.
    loading: key !== null && (current ? state.loading : !isFresh(key, revision)),
    retry,
  };
}
