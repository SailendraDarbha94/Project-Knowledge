import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { LimitStore, use, type Allowance } from './limit-store.js';

/*
 * How the limits that outlive a restart are laid out in Firestore:
 *
 *   limits/{account id}_{limit}   when everything that account used of that
 *                                 limit will have come back
 *
 * One document per account and limit, written over each time, so they do not
 * pile up. They go with the account.
 */
export class FirestoreLimitStore extends LimitStore {
  private readonly limits: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.limits = db.collection('limits');
  }

  async take(name: string, who: string, allowance: Allowance): Promise<number> {
    const ref = this.limits.doc(`${who}_${name}`);
    return this.db.runTransaction(async (tx) => {
      const stored: unknown = (await tx.get(ref)).get('backAt');
      const { backAt, waitMs } = use(
        typeof stored === 'number' ? stored : undefined,
        Date.now(),
        allowance,
      );
      if (waitMs === 0) tx.set(ref, { accountId: who, backAt });
      return waitMs;
    });
  }

  async deleteAllOf(accountId: string): Promise<void> {
    const used = await this.limits.where('accountId', '==', accountId).get();
    const batch = this.db.batch();
    for (const limit of used.docs) batch.delete(limit.ref);
    await batch.commit();
  }
}
