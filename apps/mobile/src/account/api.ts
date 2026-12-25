/**
 * Calls for the signed-in account. Each carries the person's sign-in token,
 * which is all the API needs: it keeps no cookies, so a phone signs in the
 * same way a browser does.
 */
import { meSchema, type Me, type UpdateMe } from '@yggdrasil/shared';
import { apiUrl, UnreachableError } from '../api';
import { ApiError } from './messages';

/**
 * One signed-in request to the API. Resolves to the parsed body, or to null
 * for an answer that has none.
 */
export async function authed(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<unknown> {
  const base = apiUrl();
  let response: Response;
  try {
    response = await fetch(`${base}/v1${path}`, {
      method: init.method ?? 'GET',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new UnreachableError(base);
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : `The server responded ${response.status}`;
    throw new ApiError(response.status, message);
  }
  return response.status === 204 ? null : response.json();
}

export async function fetchMe(token: string): Promise<Me> {
  return meSchema.parse(await authed(token, '/me'));
}

export async function updateMe(token: string, change: UpdateMe): Promise<Me> {
  return meSchema.parse(await authed(token, '/me', { method: 'PATCH', body: change }));
}

/** Deletes the account, the sign-in included. The token must come from a password typed just now. */
export async function deleteMe(token: string): Promise<void> {
  await authed(token, '/me', { method: 'DELETE' });
}
