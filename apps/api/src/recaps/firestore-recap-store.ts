import { branchRecapSchema } from '@yggdrasil/shared';
import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { RecapStore, type StoredRecap } from './recap-store.js';

const storedSchema = z.object({
  slug: z.string(),
  fingerprint: z.string(),
  model: z.string(),
  recap: branchRecapSchema,
});

/*
 * How recaps are laid out in Firestore:
 *
 *   recaps/{storyline slug}   the latest recap of that storyline, and the
 *                             fingerprint of what it was written from
 *
 * One document per storyline, written over when the storyline changes, so
 * they do not pile up. A recap is a few hundred words: far below a document's
 * limit.
 */
export class FirestoreRecapStore extends RecapStore {
  private readonly recaps: CollectionReference;

  constructor(db: Firestore) {
    super();
    this.recaps = db.collection('recaps');
  }

  async get(slug: string): Promise<StoredRecap | null> {
    const snapshot = await this.recaps.doc(slug).get();
    if (!snapshot.exists) return null;
    // One that an older version of this code stored in another shape is simply written again.
    const stored = storedSchema.safeParse(snapshot.data());
    return stored.success ? stored.data : null;
  }

  async put(recap: StoredRecap): Promise<void> {
    await this.recaps.doc(recap.slug).set(recap);
  }
}
