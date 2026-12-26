import {
  FieldValue,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import { digestFrequencySchema } from '@yggdrasil/shared';
import { z } from 'zod';
import {
  followedOnlyIn,
  followingNothing,
  FollowStore,
  type Following,
} from './follow-store.js';

/*
 * How follows are laid out in Firestore:
 *
 *   follows/{account id}   everything one account follows: for each storyline
 *                          since when, and how it stood when they last looked;
 *                          how often they want a digest, in which time zone,
 *                          and when the next one is due
 *   meta/followers         how many accounts follow each storyline
 *
 * One document per account, so that asking what somebody follows, and what
 * grew there, is one read. The accounts whose digest is due are found by
 * `dueAt`, which Firestore answers from its automatic single-field index.
 *
 * The counts change in the same transaction as the record they count, so the
 * two cannot drift apart. They sit in one document because the API reads
 * them all at once, every few minutes. Firestore writes one document about
 * once a second without trouble; a site where people follow faster than that
 * needs the counts spread over several documents.
 *
 * A record at the limit, 50 storylines of 30 entries each, is about 10 KB.
 */

const followDocSchema = z.object({
  since: z.iso.datetime(),
  seen: z.array(z.number().int().nonnegative()),
  mailed: z.array(z.number().int().nonnegative()).optional(),
});

const followingDocSchema = z.object({
  storylines: z.record(z.string(), followDocSchema).default({}),
  frequency: digestFrequencySchema.default('off'),
  timeZone: z.string().default('UTC'),
  dueAt: z.iso.datetime().nullable().default(null),
  sentAt: z.iso.datetime().nullable().default(null),
  mailKey: z.string().nullable().default(null),
});

const countsDocSchema = z.object({
  counts: z.record(z.string(), z.number()).default({}),
});

export class FirestoreFollowStore extends FollowStore {
  private readonly follows: CollectionReference;
  private readonly followers: DocumentReference;

  constructor(private readonly db: Firestore) {
    super();
    this.follows = db.collection('follows');
    this.followers = db.collection('meta').doc('followers');
  }

  async find(accountId: string): Promise<Following | null> {
    const snapshot = await this.follows.doc(accountId).get();
    return snapshot.exists ? fromDoc(snapshot) : null;
  }

  async change(
    accountId: string,
    change: (following: Following) => Following,
  ): Promise<Following> {
    const ref = this.follows.doc(accountId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const before = snapshot.exists ? fromDoc(snapshot) : followingNothing(accountId);
      const after = change(before);
      if (after === before) return before;
      tx.set(ref, toDoc(after));
      this.count(tx, followedOnlyIn(after, before), followedOnlyIn(before, after));
      return after;
    });
  }

  async counts(): Promise<Map<string, number>> {
    const snapshot = await this.followers.get();
    if (!snapshot.exists) return new Map();
    const { counts } = countsDocSchema.parse(snapshot.data());
    return new Map(Object.entries(counts).filter(([, count]) => count > 0));
  }

  async due(by: string, limit: number): Promise<Following[]> {
    // An ISO time sorts as text the way it sorts as a time. Records with no digest hold null, which no text is before.
    const snapshot = await this.follows.where('dueAt', '<=', by).orderBy('dueAt').limit(limit).get();
    return snapshot.docs.map(fromDoc);
  }

  async deleteAllOf(accountId: string): Promise<void> {
    const ref = this.follows.doc(accountId);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return;
      this.count(tx, [], Object.keys(fromDoc(snapshot).storylines));
      tx.delete(ref);
    });
  }

  /** One follower more for some storylines and one fewer for others, as part of a transaction. */
  private count(tx: Transaction, gained: readonly string[], lost: readonly string[]): void {
    if (gained.length + lost.length === 0) return;
    const counts = Object.fromEntries([
      ...gained.map((slug) => [slug, FieldValue.increment(1)]),
      ...lost.map((slug) => [slug, FieldValue.increment(-1)]),
    ]);
    // Merged, so that the storylines not named keep their counts and the first follow ever makes the document.
    tx.set(this.followers, { counts }, { merge: true });
  }
}

function toDoc({ accountId: _accountId, storylines, ...following }: Following) {
  return {
    ...following,
    // Firestore refuses a field that is undefined, so `mailed` is either there or left out.
    storylines: Object.fromEntries(
      Object.entries(storylines).map(([slug, { since, seen, mailed }]) => [
        slug,
        mailed ? { since, seen, mailed } : { since, seen },
      ]),
    ),
  };
}

function fromDoc(snapshot: DocumentSnapshot): Following {
  return { accountId: snapshot.id, ...followingDocSchema.parse(snapshot.data()) };
}
