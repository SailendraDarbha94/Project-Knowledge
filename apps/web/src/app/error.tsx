'use client';

import { useEffect } from 'react';

export default function RouteError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="notice">
      <h1>This part of the tree didn’t load</h1>
      <p>The knowledge graph couldn’t be reached. It may be back in a moment.</p>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
