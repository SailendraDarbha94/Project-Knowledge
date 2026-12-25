import {
  FieldValue,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
} from 'firebase-admin/firestore';
import { restrictionSchema, writtenPointSchema, writtenStatusSchema } from '@yggdrasil/shared';
import { z } from 'zod';
import {
  oldestFirst,
  removedNodeIds,
  TreeStore,
  type StoredNodeText,
  type StoredTree,
} from './tree-store.js';

/*
 * How personal trees are laid out in Firestore:
 *
 *   trees/{id}                 one tree: its owner's account id, its title, the
 *                              slugs pinned to it, the account ids it is shared
 *                              with, the email addresses invited to it, and of
 *                              each written storyline all that the scene draws
 *   trees/{id}/nodes/{nodeId}  the points and sources of one written entry
 *
 * So listing an account's trees costs one read each, drawing one costs one
 * read, and opening a written entry one more. An account's own trees, the
 * trees shared with it and the trees it is invited to are each found by one
 * field, which Firestore answers from its automatic single-field indexes. For
 * the invitations that field is `invitedEmails`: the addresses in `invites`
 * once more, because Firestore cannot search inside a list of objects.
 *
 * A tree at every limit, 16 written storylines of 30 entries with the longest
 * headlines, stays under half of the 1 MiB a document may hold.
 */

/** How many trees are changed in one go when an account is taken off all that are shared with it. */
const TREES_PER_BATCH = 200;

/** A written storyline as the scene draws it. A published copy keeps the same shape. */
export const storylineDocSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  color: z.string(),
  status: writtenStatusSchema,
  nodes: z.array(
    z.object({
      id: z.uuid(),
      headline: z.string(),
      occurredOn: z.iso.date(),
      occurredUntil: z.iso.date().nullable(),
      causes: z.array(z.uuid()),
    }),
  ),
});

const treeDocSchema = z.object({
  ownerId: z.uuid(),
  title: z.string(),
  slugs: z.array(z.string()),
  // Trees made before one of these existed have no such field.
  storylines: z.array(storylineDocSchema).default([]),
  readerIds: z.array(z.uuid()).default([]),
  unseenBy: z.array(z.uuid()).default([]),
  invites: z
    .array(
      z.object({
        id: z.uuid(),
        email: z.string(),
        invitedAt: z.iso.datetime(),
        seen: z.boolean(),
        declined: z.boolean(),
      }),
    )
    .default([]),
  takenDown: restrictionSchema.nullable().default(null),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const nodeTextDocSchema = z.object({
  points: z.array(writtenPointSchema),
  causeNotes: z.array(z.object({ nodeId: z.uuid(), note: z.string() })),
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

  async listSharedWith(readerId: string, limit: number): Promise<StoredTree[]> {
    const snapshot = await this.trees
      .where('readerIds', 'array-contains', readerId)
      .limit(limit)
      .get();
    return snapshot.docs.map(fromDoc);
  }

  async listInviting(email: string, limit: number): Promise<StoredTree[]> {
    const snapshot = await this.inviting(email).limit(limit).get();
    return snapshot.docs.map(fromDoc);
  }

  async find(id: string): Promise<StoredTree | null> {
    const snapshot = await this.trees.doc(id).get();
    return snapshot.exists ? fromDoc(snapshot) : null;
  }

  async findNodeText(treeId: string, nodeId: string): Promise<StoredNodeText | null> {
    const snapshot = await this.text(treeId, nodeId).get();
    return snapshot.exists ? textFromDoc(snapshot) : null;
  }

  async listNodeTexts(treeId: string): Promise<StoredNodeText[]> {
    return (await this.trees.doc(treeId).collection('nodes').get()).docs.map(textFromDoc);
  }

  async create(tree: StoredTree, limit: number): Promise<StoredTree | null> {
    return this.db.runTransaction(async (tx) => {
      // Read inside the transaction: a tree made by a request running beside
      // this one makes Firestore run this again, so the count is never stale.
      const owned = await tx.get(this.trees.where('ownerId', '==', tree.ownerId));
      if (owned.size >= limit) return null;
      tx.create(this.trees.doc(tree.id), toDoc(tree));
      return tree;
    });
  }

  async update(
    id: string,
    change: (tree: StoredTree) => StoredTree,
    text?: StoredNodeText,
  ): Promise<StoredTree | null> {
    const ref = this.trees.doc(id);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return null;
      const before = fromDoc(snapshot);
      const after = change(before);
      if (text) {
        const { id: nodeId, ...doc } = text;
        tx.set(this.text(id, nodeId), doc);
      }
      // Handed back untouched: nothing to write to the tree itself.
      if (after === before) return before;
      for (const gone of removedNodeIds(before, after)) tx.delete(this.text(id, gone));
      tx.set(ref, toDoc(after));
      return after;
    });
  }

  async delete(id: string): Promise<void> {
    const ref = this.trees.doc(id);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return;
      // Deleting a document leaves the ones beneath it, so they are named one by one.
      const texts = await tx.get(ref.collection('nodes'));
      for (const text of texts.docs) tx.delete(text.ref);
      tx.delete(ref);
    });
  }

  async deleteAllOf(ownerId: string): Promise<void> {
    const owned = await this.trees.where('ownerId', '==', ownerId).get();
    for (const tree of owned.docs) await this.delete(tree.id);
  }

  async removeReader(readerId: string): Promise<void> {
    // Anybody can share a tree with an account, so there is no telling how many there are.
    const shared = this.trees.where('readerIds', 'array-contains', readerId).limit(TREES_PER_BATCH);
    for (let page = await shared.get(); !page.empty; page = await shared.get()) {
      const batch = this.db.batch();
      for (const tree of page.docs) {
        batch.update(tree.ref, {
          readerIds: FieldValue.arrayRemove(readerId),
          unseenBy: FieldValue.arrayRemove(readerId),
        });
      }
      await batch.commit();
    }
  }

  async removeInvites(email: string): Promise<void> {
    const inviting = this.inviting(email).limit(TREES_PER_BATCH);
    for (let page = await inviting.get(); !page.empty; page = await inviting.get()) {
      // One by one, unlike readers: an invitation can only be taken out of a list that was just read.
      for (const tree of page.docs) {
        await this.update(tree.id, (stored) => ({
          ...stored,
          invites: stored.invites.filter((invite) => invite.email !== email),
        }));
      }
    }
  }

  private inviting(email: string): Query {
    return this.trees.where('invitedEmails', 'array-contains', email);
  }

  private text(treeId: string, nodeId: string): DocumentReference {
    return this.trees.doc(treeId).collection('nodes').doc(nodeId);
  }
}

function toDoc({ id: _id, ...tree }: StoredTree) {
  return { ...tree, invitedEmails: tree.invites.map((invite) => invite.email) };
}

function textFromDoc(snapshot: DocumentSnapshot): StoredNodeText {
  return { id: snapshot.id, ...nodeTextDocSchema.parse(snapshot.data()) };
}

function fromDoc(snapshot: DocumentSnapshot): StoredTree {
  return { id: snapshot.id, ...treeDocSchema.parse(snapshot.data()) };
}
