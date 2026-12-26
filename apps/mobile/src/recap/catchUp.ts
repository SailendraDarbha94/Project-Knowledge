/**
 * Asks the API for "Catch me up": a short recap of a storyline. It reads the
 * same for everybody and needs no sign-in. The first request for a storyline
 * has the recap written, so it is asked for only when a reader wants it.
 */
import { awaitRecap, recapStateSchema, type BranchRecap, type RecapState } from '@yggdrasil/shared';

/** Thrown with a sentence a reader can be shown. */
export class RecapError extends Error {}

async function ask(base: string, slug: string): Promise<RecapState> {
  let response: Response;
  try {
    response = await fetch(`${base}/v1/branches/${encodeURIComponent(slug)}/recap`, {
      method: 'POST',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new RecapError('Could not reach Yggdrasil. Check your connection and try again.');
  }
  if (response.status === 404) throw new RecapError('There is no recap of this storyline.');
  if (response.status === 429) {
    // A limit says in its own words when to come back.
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    throw new RecapError(
      typeof body?.message === 'string' ? `${body.message}.` : 'Try again in a moment.',
    );
  }
  const state = response.ok
    ? recapStateSchema.safeParse(await response.json().catch(() => null))
    : null;
  if (!state?.success) throw new RecapError('The recap could not be fetched. Try again in a moment.');
  return state.data;
}

/**
 * The recap of a storyline, waiting while it is written. `base` is where the
 * API is. Resolves to null once `stopped` says the reader has gone elsewhere.
 */
export async function catchUp(
  base: string,
  slug: string,
  stopped: () => boolean,
): Promise<BranchRecap | null> {
  const state = await awaitRecap(() => ask(base, slug), stopped);
  if (state === null) return null;
  if (state.status === 'failed') throw new RecapError(state.message);
  return state.recap;
}
