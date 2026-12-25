import type { ProposalChange, ProposalStatus } from '@yggdrasil/shared';

/** A proposal as it is kept. Review and merging are not built yet, so nothing changes one after it is made. */
export interface StoredProposal {
  id: string;
  status: ProposalStatus;
  /** The account's own id, not the sign-in provider's. */
  authorId: string;
  /** The handle when the proposal was made; a later rename does not follow it here. */
  authorHandle: string;
  storylineSlug: string;
  /** The node it was made against: the head at the time for new information, the edited node for an edit. */
  baseNodeId: string;
  baseUpdatedAt: string;
  change: ProposalChange;
  createdAt: string;
}

/**
 * Where proposals are kept. They change with every submission, so they live
 * in their own collection and are read directly, never put in the content.
 */
export abstract class ProposalStore {
  abstract create(proposal: StoredProposal): Promise<void>;

  /** How many of this account's proposals are still waiting for review. */
  abstract countOpenBy(authorId: string): Promise<number>;

  /** Removes every proposal the account made, for when the account itself is deleted. */
  abstract deleteAllBy(authorId: string): Promise<void>;
}

/** Keeps proposals in this process. They are gone on restart. */
export class MemoryProposalStore extends ProposalStore {
  private readonly byId = new Map<string, StoredProposal>();

  async create(proposal: StoredProposal): Promise<void> {
    if (this.byId.has(proposal.id)) throw new Error(`Proposal ${proposal.id} already exists`);
    this.byId.set(proposal.id, structuredClone(proposal));
  }

  async countOpenBy(authorId: string): Promise<number> {
    let count = 0;
    for (const proposal of this.byId.values()) {
      if (proposal.authorId === authorId && proposal.status === 'open') count++;
    }
    return count;
  }

  async deleteAllBy(authorId: string): Promise<void> {
    for (const proposal of this.byId.values()) {
      if (proposal.authorId === authorId) this.byId.delete(proposal.id);
    }
  }
}
