import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { ProposalStore, type StoredProposal } from './proposal-store.js';

/*
 * How proposals are laid out in Firestore:
 *
 *   proposals/{id}   one proposal, with its author's account id and status
 *
 * Counting an author's open proposals filters on two fields by equality,
 * which Firestore answers from its automatic single-field indexes.
 */
export class FirestoreProposalStore extends ProposalStore {
  private readonly proposals: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.proposals = db.collection('proposals');
  }

  async create(proposal: StoredProposal): Promise<void> {
    await this.proposals.doc(proposal.id).create(proposal);
  }

  async countOpenBy(authorId: string): Promise<number> {
    const snapshot = await this.proposals
      .where('authorId', '==', authorId)
      .where('status', '==', 'open')
      .count()
      .get();
    return snapshot.data().count;
  }

  async deleteAllBy(authorId: string): Promise<void> {
    const made = await this.proposals.where('authorId', '==', authorId).get();
    const batch = this.db.batch();
    for (const proposal of made.docs) batch.delete(proposal.ref);
    await batch.commit();
  }
}
