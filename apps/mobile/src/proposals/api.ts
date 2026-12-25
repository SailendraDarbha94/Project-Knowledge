/**
 * Calls that propose a change to an entry. Each carries the person's sign-in
 * token. What is sent waits for review: nothing on the tree changes.
 */
import { proposalSchema, type NewInfo, type NodeEdit, type Proposal } from '@yggdrasil/shared';
import { authed } from '../account/api';

/** Submits "Add new info" on a storyline's newest entry. */
export async function submitNewInfo(
  token: string,
  nodeId: string,
  change: NewInfo,
): Promise<Proposal> {
  return proposalSchema.parse(
    await authed(token, `/nodes/${nodeId}/new-info`, { method: 'POST', body: change }),
  );
}

/** Submits "Suggest edit" on any entry. */
export async function submitEdit(
  token: string,
  nodeId: string,
  change: NodeEdit,
): Promise<Proposal> {
  return proposalSchema.parse(
    await authed(token, `/nodes/${nodeId}/edits`, { method: 'POST', body: change }),
  );
}
