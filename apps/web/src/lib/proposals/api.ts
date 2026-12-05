/**
 * Browser-side calls for proposals. Like the account calls, they go through
 * this site's own `/api` and carry the person's sign-in token.
 */
import {
  proposalSchema,
  type NewInfo,
  type NodeEdit,
  type Proposal,
} from '@yggdrasil/shared';

export class ProposalApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function post(path: string, token: string, body: unknown): Promise<Proposal> {
  const response = await fetch(`/api/v1/${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : `The server responded ${response.status}`;
    throw new ProposalApiError(response.status, message);
  }
  return proposalSchema.parse(await response.json());
}

/** Submits "Add new info" on a storyline's newest entry. */
export function submitNewInfo(token: string, nodeId: string, change: NewInfo): Promise<Proposal> {
  return post(`nodes/${nodeId}/new-info`, token, change);
}

/** Submits "Suggest edit" on any entry. */
export function submitEdit(token: string, nodeId: string, change: NodeEdit): Promise<Proposal> {
  return post(`nodes/${nodeId}/edits`, token, change);
}
