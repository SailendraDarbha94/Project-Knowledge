/**
 * Browser-side calls for "Catch me up". A recap reads the same for everybody
 * and needs no sign-in. It is asked for when a reader wants it, never while a
 * page is rendered: the first request for a storyline has it written.
 */
import { awaitRecap, recapStateSchema, type BranchRecap } from '@yggdrasil/shared';
import { TreeApiError, call } from '../trees/api';

/** Thrown with a sentence a reader can be shown. */
export class RecapError extends Error {}

/**
 * The recap of a storyline, waiting while it is written. Resolves to null
 * once `stopped` says the reader has gone elsewhere.
 */
export async function catchUp(slug: string, stopped: () => boolean): Promise<BranchRecap | null> {
  let state;
  try {
    state = await awaitRecap(
      async () => recapStateSchema.parse(await call(`branches/${slug}/recap`, null, { method: 'POST' })),
      stopped,
    );
  } catch (error) {
    if (error instanceof TreeApiError && error.status === 404) {
      throw new RecapError('There is no recap of this storyline.');
    }
    // A limit says in its own words when to come back.
    if (error instanceof TreeApiError && error.status === 429) throw new RecapError(`${error.message}.`);
    throw new RecapError('The recap could not be fetched. Check your connection and try again.');
  }
  if (state === null) return null;
  if (state.status === 'failed') throw new RecapError(state.message);
  return state.recap;
}

/** `https://www.example.com/a/b` → `example.com`: what a source is called on the page. */
export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}
