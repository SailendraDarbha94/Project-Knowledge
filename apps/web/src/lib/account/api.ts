/**
 * Browser-side calls for the signed-in account. They go to this site's own
 * `/api`, which forwards to the API, so the browser never makes a
 * cross-origin request. Personal data is fetched here, after the page has
 * painted, and never rendered into the shared, cached HTML.
 */
import { meSchema, type Me, type UpdateMe } from '@yggdrasil/shared';

export class AccountApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request(token: string, init: RequestInit = {}): Promise<Me> {
  const response = await fetch('/api/v1/me', {
    ...init,
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body
        ? String(body.message)
        : `The server responded ${response.status}`;
    throw new AccountApiError(response.status, message);
  }
  return meSchema.parse(await response.json());
}

export function fetchMe(token: string): Promise<Me> {
  return request(token);
}

export function updateMe(token: string, change: UpdateMe): Promise<Me> {
  return request(token, { method: 'PATCH', body: JSON.stringify(change) });
}
