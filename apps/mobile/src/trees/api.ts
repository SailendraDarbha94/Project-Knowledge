/**
 * Calls for the signed-in reader's own trees. Each carries their sign-in
 * token; the API answers for nobody else's trees.
 */
import {
  personalTreeListSchema,
  personalTreeSchema,
  personalTreeSummarySchema,
  type PersonalTree,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';
import { authed } from '../account/api';
import { ApiError } from '../account/messages';

export async function listTrees(token: string): Promise<PersonalTreeSummary[]> {
  return personalTreeListSchema.parse(await authed(token, '/me/trees')).items;
}

export async function createTree(token: string, title: string): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, '/me/trees', { method: 'POST', body: { title } }),
  );
}

/** One tree with everything its scene draws. Null when there is no such tree of this person's. */
export async function fetchTree(token: string, id: string): Promise<PersonalTree | null> {
  try {
    return personalTreeSchema.parse(await authed(token, `/me/trees/${id}`));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

export async function renameTree(
  token: string,
  id: string,
  title: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}`, { method: 'PATCH', body: { title } }),
  );
}

export async function deleteTree(token: string, id: string): Promise<void> {
  await authed(token, `/me/trees/${id}`, { method: 'DELETE' });
}

export async function pinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}/branches/${slug}`, { method: 'PUT' }),
  );
}

export async function unpinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await authed(token, `/me/trees/${id}/branches/${slug}`, { method: 'DELETE' }),
  );
}

/** Turns a refusal from the server into a sentence a person can act on. */
export function explainTreeError(error: unknown): Error {
  if (error instanceof ApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) return new Error('Give the tree a name of up to 60 characters.');
    if (error.status >= 500) {
      return new Error('The server could not take it just now. Try again in a moment.');
    }
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}
