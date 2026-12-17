import { useCallback, useEffect, useState } from 'react';

/** What has been read from the API, by key, and when. */
const cache = new Map<string, { value: unknown; at: number }>();

/** A copy this fresh is shown without asking again. */
const FRESH_MS = 60_000;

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
 */
export function useResource<T>(key: string | null, load: () => Promise<T>): Resource<T> {
  const [, setVersion] = useState(0);
  const [state, setState] = useState<{ key: string | null; error?: Error; loading: boolean }>({
    key,
    loading: false,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < FRESH_MS) {
      setState({ key, loading: false });
      return;
    }
    let cancelled = false;
    setState({ key, loading: true });
    load().then(
      (value) => {
        cache.set(key, { value, at: Date.now() });
        if (cancelled) return;
        setState({ key, loading: false });
        setVersion((version) => version + 1);
      },
      (error: unknown) => {
        if (cancelled) return;
        setState({
          key,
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
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const current = state.key === key;

  return {
    data: key === null ? undefined : (cache.get(key)?.value as T | undefined),
    error: current ? state.error : undefined,
    // Before the effect has run for a new key, nothing is cached and nothing has failed: it is loading.
    loading: key !== null && (current ? state.loading : !cache.has(key)),
    retry,
  };
}
