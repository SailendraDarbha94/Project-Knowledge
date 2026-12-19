/**
 * Browser-side calls for personal trees. Like the account calls, they go
 * through this site's own `/api`, carry the person's sign-in token, and are
 * never cached: a personal tree is fetched after the page has painted and is
 * never rendered into the shared HTML.
 */
import {
  branchListSchema,
  personalTreeListSchema,
  personalTreeSchema,
  personalTreeSummarySchema,
  type BranchStats,
  type PersonalTree,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';

export class TreeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(
  path: string,
  token: string | null,
  init: { method?: string; body?: unknown } = {},
): Promise<unknown> {
  const response = await fetch(`/api/v1/${path}`, {
    method: init.method ?? 'GET',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : `The server responded ${response.status}`;
    throw new TreeApiError(response.status, message);
  }
  return response.status === 204 ? null : response.json();
}

/** Turns a refusal from the server into a sentence a person can act on. */
export function explainTreeError(error: unknown): Error {
  if (error instanceof TreeApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) return new Error('Give the tree a name of up to 60 characters.');
    if (error.status >= 500) {
      return new Error('The server could not take it just now. Try again in a moment.');
    }
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}

export async function listTrees(token: string): Promise<PersonalTreeSummary[]> {
  return personalTreeListSchema.parse(await call('me/trees', token)).items;
}

export async function createTree(token: string, title: string): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call('me/trees', token, { method: 'POST', body: { title } }),
  );
}

/** One tree with everything its scene draws. */
export async function fetchTree(token: string, id: string): Promise<PersonalTree> {
  return personalTreeSchema.parse(await call(`me/trees/${id}`, token));
}

export async function renameTree(
  token: string,
  id: string,
  title: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}`, token, { method: 'PATCH', body: { title } }),
  );
}

export async function deleteTree(token: string, id: string): Promise<void> {
  await call(`me/trees/${id}`, token, { method: 'DELETE' });
}

export async function pinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}/branches/${slug}`, token, { method: 'PUT' }),
  );
}

export async function unpinBranch(
  token: string,
  id: string,
  slug: string,
): Promise<PersonalTreeSummary> {
  return personalTreeSummarySchema.parse(
    await call(`me/trees/${id}/branches/${slug}`, token, { method: 'DELETE' }),
  );
}

/** Every storyline that can be pinned. Public, so it needs no token. */
export async function listBranches(): Promise<BranchStats[]> {
  return branchListSchema.parse(await call('branches', null)).items;
}
