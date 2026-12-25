import {
  FieldPath,
  FieldValue,
  type CollectionReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type Transaction,
} from 'firebase-admin/firestore';
import {
  realmSlugSchema,
  restrictionSchema,
  writtenStatusSchema,
  type CommunitySort,
  type RealmSlug,
  type Restriction,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { nodeTextDocSchema, storylineDocSchema } from '../trees/firestore-tree-store.js';
import type { StoredNodeText, StoredStoryline } from '../trees/tree-store.js';
import {
  CommunityStore,
  isPublic,
  replacing,
  type CommentCursor,
  type PublicationCursor,
  type StoredComment,
  type StoredCopy,
  type StoredPublication,
} from './community-store.js';

/*
 * How the community tab is laid out in Firestore:
 *
 *   community/{id}                     one published tree as it is listed: its
 *                                      author's account id, its title, what is
 *                                      on it by name, and how many like and
 *                                      answered it
 *   community/{id}/parts/scene         what the scene draws of the storylines
 *                                      written on it
 *   community/{id}/texts/{storyline}   the text of one written storyline's entries
 *   communityLikes/{id}_{account id}   one like
 *   communityComments/{id}             one comment
 *
 * So a page of the tab costs one read per tree, opening a tree two, and
 * opening a written entry one or two more. The texts are kept by storyline
 * and not by entry so that publishing a tree writes at most 18 documents.
 *
 * Every query here sorts and filters on one field, which Firestore answers
 * from the indexes it makes by itself. A sort with a filter on another field
 * would need an index that somebody has to set up in the project first, and
 * the emulator does not say so when one is missing. Three fields exist only
 * for that:
 *
 *   rank       on a tree, what it is sorted by, once under `all` and once
 *              under its realm. Asking for the trees of a realm is then
 *              sorting by a field that only those have. A tree that is not
 *              public has no `rank`, so no list finds it.
 *   thread     on a comment, the tree it is on, its time and its id in one
 *              text. A comment that was taken down has none.
 *   hidden     on a comment that was taken down, the tree it is on and its
 *              writer, who is told about it.
 */

/** How many likes or comments are removed in one go. */
const PER_BATCH = 200;

const publicationDocSchema = z.object({
  authorId: z.uuid(),
  title: z.string(),
  about: z.string(),
  realm: realmSlugSchema.nullable(),
  slugs: z.array(z.string()),
  written: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      color: z.string(),
      status: writtenStatusSchema,
      nodeCount: z.number().int(),
    }),
  ),
  takenDown: restrictionSchema.nullable(),
  withdrawing: z.boolean(),
  likeCount: z.number().int(),
  commentCount: z.number().int(),
  publishedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const sceneDocSchema = z.object({ storylines: z.array(storylineDocSchema) });
const textsDocSchema = z.object({
  texts: z.array(nodeTextDocSchema.extend({ id: z.uuid() })),
});

const commentDocSchema = z.object({
  publicationId: z.uuid(),
  authorId: z.uuid(),
  text: z.string(),
  takenDown: restrictionSchema.nullable(),
  createdAt: z.iso.datetime(),
});

/** What lists sort a public tree by. None for one that is not public. */
function rankOf(publication: StoredPublication) {
  if (!isPublic(publication)) return {};
  const under = <T>(value: T) => ({
    all: value,
    ...(publication.realm ? { [publication.realm]: value } : {}),
  });
  return {
    rank: { newest: under(publication.publishedAt), likes: under(publication.likeCount) },
  };
}

function publicationDoc(publication: StoredPublication) {
  const { id: _id, ...doc } = publication;
  return { ...doc, ...rankOf(publication) };
}

const threadOf = (comment: StoredComment) =>
  `${comment.publicationId}/${comment.createdAt}/${comment.id}`;

const hiddenOf = (publicationId: string, accountId: string) => `${publicationId}/${accountId}`;

function commentDoc(comment: StoredComment) {
  const { id: _id, ...doc } = comment;
  return {
    ...doc,
    ...(comment.takenDown
      ? { hidden: hiddenOf(comment.publicationId, comment.authorId) }
      : { thread: threadOf(comment) }),
  };
}

export class FirestoreCommunityStore extends CommunityStore {
  private readonly publications: CollectionReference;
  private readonly likes: CollectionReference;
  private readonly comments: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.publications = db.collection('community');
    this.likes = db.collection('communityLikes');
    this.comments = db.collection('communityComments');
  }

  async publish(
    publication: StoredPublication,
    copy: StoredCopy,
  ): Promise<StoredPublication | null> {
    const ref = this.publications.doc(publication.id);
    return this.db.runTransaction(async (tx) => {
      const [snapshot, texts] = await Promise.all([tx.get(ref), tx.get(ref.collection('texts'))]);
      const earlier = snapshot.exists ? toPublication(snapshot) : null;
      if (earlier && !isPublic(earlier)) return null;
      const stored = replacing(earlier, publication);

      const written = new Set(copy.storylines.map((storyline) => storyline.id));
      for (const old of texts.docs) if (!written.has(old.id)) tx.delete(old.ref);
      const textById = new Map(copy.texts.map((text) => [text.id, text]));
      for (const storyline of copy.storylines) {
        tx.set(ref.collection('texts').doc(storyline.id), {
          texts: storyline.nodes.flatMap((node) => textById.get(node.id) ?? []),
        });
      }
      tx.set(this.scene(publication.id), { storylines: copy.storylines });
      tx.set(ref, publicationDoc(stored));
      return stored;
    });
  }

  async find(id: string): Promise<StoredPublication | null> {
    const snapshot = await this.publications.doc(id).get();
    return snapshot.exists ? toPublication(snapshot) : null;
  }

  async findStorylines(id: string): Promise<StoredStoryline[]> {
    const snapshot = await this.scene(id).get();
    return snapshot.exists ? sceneDocSchema.parse(snapshot.data()).storylines : [];
  }

  async findTexts(id: string, storylineId: string): Promise<StoredNodeText[]> {
    const snapshot = await this.publications.doc(id).collection('texts').doc(storylineId).get();
    return snapshot.exists ? textsDocSchema.parse(snapshot.data()).texts : [];
  }

  async list({
    sort,
    realm,
    after,
    limit,
  }: {
    sort: CommunitySort;
    realm: RealmSlug | null;
    after: PublicationCursor | null;
    limit: number;
  }): Promise<StoredPublication[]> {
    let query: Query = this.publications
      .orderBy(new FieldPath('rank', sort, realm ?? 'all'), 'desc')
      .orderBy(FieldPath.documentId(), 'desc');
    if (after) query = query.startAfter(...after);
    return (await query.limit(limit).get()).docs.map(toPublication);
  }

  async delete(id: string): Promise<void> {
    const ref = this.publications.doc(id);
    // Off every list first, and closed to new likes and comments. The tree
    // itself goes last: until then, asking again finds it and carries on.
    const closed = await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return false;
      tx.set(ref, publicationDoc({ ...toPublication(snapshot), withdrawing: true }));
      return true;
    });
    if (!closed) return;
    await this.deleteAll(this.likes.where('publicationId', '==', id));
    await this.deleteAll(this.comments.where('publicationId', '==', id));
    await this.db.runTransaction(async (tx) => {
      const texts = await tx.get(ref.collection('texts'));
      // Deleting a document leaves the ones beneath it, so they are named one by one.
      for (const text of texts.docs) tx.delete(text.ref);
      tx.delete(this.scene(id));
      tx.delete(ref);
    });
  }

  async setTakenDown(id: string, takenDown: Restriction | null): Promise<void> {
    await this.change(id, (publication) => ({ ...publication, takenDown }));
  }

  async hasLiked(id: string, accountId: string): Promise<boolean> {
    return (await this.likes.doc(`${id}_${accountId}`).get()).exists;
  }

  setLike(id: string, accountId: string, liked: boolean): Promise<StoredPublication | null> {
    return this.like(id, accountId, liked, isPublic);
  }

  /** Likes a tree or takes the like back, on one that `allowed` lets it be done to. */
  private async like(
    id: string,
    accountId: string,
    liked: boolean,
    allowed: (publication: StoredPublication) => boolean,
  ): Promise<StoredPublication | null> {
    const like = this.likes.doc(`${id}_${accountId}`);
    return this.db.runTransaction(async (tx) => {
      const [snapshot, before] = await Promise.all([
        tx.get(this.publications.doc(id)),
        tx.get(like),
      ]);
      const publication = snapshot.exists ? toPublication(snapshot) : null;
      if (!publication || !allowed(publication)) return null;
      if (before.exists === liked) return publication;
      if (liked) {
        tx.create(like, {
          publicationId: id,
          accountId,
          createdAt: new Date().toISOString(),
        });
      } else {
        tx.delete(like);
      }
      const changed = { ...publication, likeCount: publication.likeCount + (liked ? 1 : -1) };
      tx.set(snapshot.ref, publicationDoc(changed));
      return changed;
    });
  }

  async addComment(comment: StoredComment): Promise<boolean> {
    const ref = this.publications.doc(comment.publicationId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || !isPublic(toPublication(snapshot))) return false;
      tx.create(this.comments.doc(comment.id), commentDoc(comment));
      tx.update(ref, { commentCount: FieldValue.increment(1) });
      return true;
    });
  }

  async findComment(id: string): Promise<StoredComment | null> {
    const snapshot = await this.comments.doc(id).get();
    return snapshot.exists ? toComment(snapshot) : null;
  }

  async listComments(
    publicationId: string,
    after: CommentCursor | null,
    limit: number,
  ): Promise<StoredComment[]> {
    // Everything that starts with the tree's id: `0` is the character after `/`.
    const before = after ? `${publicationId}/${after.join('/')}` : `${publicationId}0`;
    const found = await this.comments
      .where('thread', '>', `${publicationId}/`)
      .where('thread', '<', before)
      .orderBy('thread', 'desc')
      .limit(limit)
      .get();
    return found.docs.map(toComment);
  }

  async listTakenDownComments(
    publicationId: string,
    accountId: string,
    limit: number,
  ): Promise<StoredComment[]> {
    const found = await this.comments
      .where('hidden', '==', hiddenOf(publicationId, accountId))
      .limit(limit)
      .get();
    return found.docs.map(toComment).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async setCommentTakenDown(id: string, takenDown: Restriction | null): Promise<void> {
    await this.changeComment(id, (tx, comment, snapshot) => {
      tx.set(snapshot.ref, commentDoc({ ...comment, takenDown }));
      return (takenDown ? 0 : 1) - (comment.takenDown ? 0 : 1);
    });
  }

  async deleteComment(id: string): Promise<void> {
    await this.changeComment(id, (tx, comment, snapshot) => {
      tx.delete(snapshot.ref);
      return comment.takenDown ? 0 : -1;
    });
  }

  async deleteAllOf(accountId: string): Promise<void> {
    const published = await this.publications.where('authorId', '==', accountId).get();
    for (const publication of published.docs) await this.delete(publication.id);

    // One at a time, because each changes the count on the tree it is on.
    const written = this.comments.where('authorId', '==', accountId).limit(PER_BATCH);
    for (let page = await written.get(); !page.empty; page = await written.get()) {
      for (const comment of page.docs) await this.deleteComment(comment.id);
    }
    const liked = this.likes.where('accountId', '==', accountId).limit(PER_BATCH);
    for (let page = await liked.get(); !page.empty; page = await liked.get()) {
      for (const like of page.docs) {
        // Also from a tree that is taken down, whose count must be right if it comes back.
        await this.like(like.get('publicationId') as string, accountId, false, () => true);
        // In case the tree is gone, and with it nobody to count it off from.
        await like.ref.delete();
      }
    }
  }

  private scene(id: string) {
    return this.publications.doc(id).collection('parts').doc('scene');
  }

  private async change(
    id: string,
    change: (publication: StoredPublication) => StoredPublication,
  ): Promise<void> {
    const ref = this.publications.doc(id);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (snapshot.exists) tx.set(ref, publicationDoc(change(toPublication(snapshot))));
    });
  }

  /** Changes a comment, and by as much as `change` says the count on the tree it is on. */
  private async changeComment(
    id: string,
    change: (tx: Transaction, comment: StoredComment, snapshot: DocumentSnapshot) => number,
  ): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(this.comments.doc(id));
      if (!snapshot.exists) return;
      const comment = toComment(snapshot);
      const publication = await tx.get(this.publications.doc(comment.publicationId));
      const by = change(tx, comment, snapshot);
      if (by !== 0 && publication.exists) {
        tx.update(publication.ref, { commentCount: FieldValue.increment(by) });
      }
    });
  }

  private async deleteAll(query: Query): Promise<void> {
    const some = query.limit(PER_BATCH);
    for (let page = await some.get(); !page.empty; page = await some.get()) {
      const batch = this.db.batch();
      for (const found of page.docs) batch.delete(found.ref);
      await batch.commit();
    }
  }
}

function toPublication(snapshot: DocumentSnapshot): StoredPublication {
  return { id: snapshot.id, ...publicationDocSchema.parse(snapshot.data()) };
}

function toComment(snapshot: DocumentSnapshot): StoredComment {
  return { id: snapshot.id, ...commentDocSchema.parse(snapshot.data()) };
}
