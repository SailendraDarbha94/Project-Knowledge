'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { stopDigest } from '@/lib/follows/api';
import { TreeApiError } from '@/lib/trees/api';

/**
 * Where the link at the foot of a digest email leads: one button that stops
 * them, with no sign-in. Opening the page stops nothing, because mail
 * programs and virus scanners open links by themselves.
 */
export function StopDigest() {
  const key = useSearchParams().get('key');
  const [state, setState] = useState<'asking' | 'busy' | 'stopped' | 'stale' | 'failed'>('asking');

  const stop = async () => {
    if (!key) return;
    setState('busy');
    try {
      await stopDigest(key);
      setState('stopped');
    } catch (error) {
      setState(error instanceof TreeApiError && error.status === 404 ? 'stale' : 'failed');
    }
  };

  return (
    <div className="notice">
      <h1>Digest emails</h1>
      {state === 'stopped' ? (
        <p role="status">
          Stopped. No more digests are sent to you. The storylines you follow are still followed,
          and you can choose a digest again on the Following page.
        </p>
      ) : !key || state === 'stale' ? (
        <p role="alert">
          This link no longer stops anything: it is incomplete, or the digests were already
          stopped. Sign in and open Following to see what is chosen.
        </p>
      ) : (
        <>
          <p>Stop the emails about what grew on the storylines you follow?</p>
          <button type="button" disabled={state === 'busy'} onClick={() => void stop()}>
            {state === 'busy' ? 'Stopping…' : 'Stop the digests'}
          </button>
          {state === 'failed' && (
            <p role="alert">That did not work. Check your connection and try again.</p>
          )}
        </>
      )}
      <Link href="/following">Following</Link>
    </div>
  );
}
