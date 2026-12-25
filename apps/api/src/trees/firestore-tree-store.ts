import type { CollectionReference, DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { oldestFirst, TreeStore, type StoredTree } from './tree-store.js';

/*
 * How personal trees are laid out in Firestore:
 *
 *   trees/{id}   one tree: its owner's account id, its title and the slugs pinned to it
 *
 * A tree with its pins is one document, so listing an account's trees costs
 * one read each and drawing one costs one read. Finding an account's trees
 * filters on one field by equality, which Firestore answers from its
 * automatic single-field index.
 */

const treeDocSchema = z.object({
  ownerId: z.uuid(),
  title: z.string(),
  slugs: z.array(z.string()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export class FirestoreTreeStore extends TreeStore {
  private readonly trees: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.trees = db.collection('trees');
  }

  async listByOwner(ownerId: string): Promise<StoredTree[]> {
    const snapshot = await this.trees.where('ownerId', '==', ownerId).get();
    return snapshot.docs.map(fromDoc).sort(oldestFirst);
  }

  async find(id: string): Promise<StoredTree | null> {
    const snapshot = await this.trees.doc(id).get();
    return snapshot.exists ? fromDoc(snapshot) : null;
  }

  async create(tree: StoredTree, limit: number): Promise<StoredTree | null> {
    const { id, ...doc } = tree;
    return this.db.runTransaction(async (tx) => {
      // Read inside the transaction: a tree made by a request running beside
      // this one makes Firestore run this again, so the count is never stale.
      const owned = await tx.get(this.trees.where('ownerId', '==', tree.ownerId));
      if (owned.size >= limit) return null;
      tx.create(this.trees.doc(id), doc);
      return tree;
    });
  }

  async update(
    id: string,
    change: (tree: StoredTree) => StoredTree,
  ): Promise<StoredTree | null> {
    const ref = this.trees.doc(id);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return null;
      const before = fromDoc(snapshot);
      const after = change(before);
      // Handed back untouched: nothing to write.
      if (after === before) return before;
      const { id: _id, ...doc } = after;
      tx.set(ref, doc);
      return { id, ...doc };
    });
  }

  async delete(id: string): Promise<void> {
    await this.trees.doc(id).delete();
  }

  async deleteAllOf(ownerId: string): Promise<void> {
    const owned = await this.trees.where('ownerId', '==', ownerId).get();
    const batch = this.db.batch();
    for (const tree of owned.docs) batch.delete(tree.ref);
    await batch.commit();
  }
}

function fromDoc(snapshot: DocumentSnapshot): StoredTree {
  return { id: snapshot.id, ...treeDocSchema.parse(snapshot.data()) };
}
