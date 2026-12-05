/**
 * Browser-side calls for proposals. Like the account calls, they go through
 * this site's own `/api` and carry the person's sign-in token.
 */
import { proposalSchema, type NewInfo, type Proposal } from '@yggdrasil/shared';

export class ProposalApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Submits "Add new info" on a storyline's newest entry. */
export async function submitNewInfo(
  token: string,
  nodeId: string,
  change: NewInfo,
): Promise<Proposal> {
  const response = await fetch(`/api/v1/nodes/${nodeId}/new-info`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(change),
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
