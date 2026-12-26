import {
  FieldValue,
  type CollectionReference,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  DEFAULT_NODE_ORDER,
  DEFAULT_SPARKLES,
  nodeOrderSchema,
  restrictionSchema,
  type NodeOrder,
  type Restriction,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { AccountStore, DELETED_SIGN_IN_MS, type Account } from './account-store.js';

/*
 * How accounts are laid out in Firestore:
 *
 *   users/{firebase uid}   the account
 *   handles/{handle}       who holds that handle (`uid: null` for a reserved one)
 *   deletedSignIns/{uid}   when that sign-in's account was deleted, kept for about a day
 *   suspendedAddresses/{mark}   the suspension of an account that was deleted while it was
 *                          suspended, under a mark of its email address (`address-mark.ts`),
 *                          until somebody signs up with that address again
 *
 * Firestore has no "this field must be unique" rule. A handle is unique
 * because claiming it means creating `handles/{handle}`, inside a transaction
 * that first checks the document is not there.
 *
 * Nothing runs on a timer here, so old `deletedSignIns` are cleared by the
 * next deletion. They hold a time and nothing else about the person.
 */

/** The most values Firestore takes in one `in` filter. */
const IDS_PER_QUERY = 30;

/** How many accounts are changed in one go when a deleted one is taken off their lists. */
const ACCOUNTS_PER_BATCH = 200;

const accountDocSchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  emailVerified: z.boolean(),
  trustPoints: z.number().int(),
  // Accounts made before one of these existed have no such field.
  nodeOrder: nodeOrderSchema.default(DEFAULT_NODE_ORDER),
  sparkles: z.boolean().default(DEFAULT_SPARKLES),
  suspension: restrictionSchema.nullable().default(null),
  blockedIds: z.array(z.uuid()).default([]),
  createdAt: z.iso.datetime(),
});

export class FirestoreAccountStore extends AccountStore {
  private readonly users: CollectionReference;
  private readonly handles: CollectionReference;
  private readonly deletedSignIns: CollectionReference;
  private readonly suspendedAddresses: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.users = db.collection('users');
    this.handles = db.collection('handles');
    this.deletedSignIns = db.collection('deletedSignIns');
    this.suspendedAddresses = db.collection('suspendedAddresses');
  }

  async findByUid(uid: string): Promise<Account | null> {
    const snapshot = await this.users.doc(uid).get();
    return snapshot.exists ? fromDoc(snapshot) : null;
  }

  async findByHandle(handle: string): Promise<Account | null> {
    const held = await this.handles.doc(handle).get();
    const uid: unknown = held.get('uid');
    return typeof uid === 'string' ? this.findByUid(uid) : null;
  }

  async findByIds(ids: readonly string[]): Promise<Account[]> {
    const wanted = [...new Set(ids)];
    const pages = [];
    for (let i = 0; i < wanted.length; i += IDS_PER_QUERY) {
      pages.push(this.users.where('id', 'in', wanted.slice(i, i + IDS_PER_QUERY)).get());
    }
    return (await Promise.all(pages)).flatMap((page) => page.docs.map(fromDoc));
  }

  async create(account: Account, addressMark?: string | null): Promise<Account | null> {
    const user = this.users.doc(account.firebaseUid);
    const handle = this.handles.doc(account.handle);
    const left = addressMark ? this.suspendedAddresses.doc(addressMark) : null;
    return this.db.runTransaction(async (tx) => {
      const [existing, taken, kept] = await Promise.all([
        tx.get(user),
        tx.get(handle),
        left && tx.get(left),
      ]);
      if (existing.exists) return fromDoc(existing);
      if (taken.exists) return null;
      // A damaged note suspends nobody: better one person back than nobody able to sign up.
      const carried = kept?.exists ? restrictionSchema.safeParse(kept.data()) : null;
      const suspension = carried?.success ? carried.data : account.suspension;
      tx.create(user, {
        id: account.id,
        handle: account.handle,
        emailVerified: account.emailVerified,
        trustPoints: account.trustPoints,
        nodeOrder: account.nodeOrder,
        sparkles: account.sparkles,
        suspension,
        blockedIds: account.blockedIds,
        createdAt: account.createdAt.toISOString(),
      });
      tx.create(handle, { uid: account.firebaseUid });
      if (kept?.exists) tx.delete(kept.ref);
      return { ...account, suspension };
    });
  }

  async rename(uid: string, handle: string): Promise<Account | null> {
    const user = this.users.doc(uid);
    const wanted = this.handles.doc(handle);
    return this.db.runTransaction(async (tx) => {
      const [snapshot, taken] = await Promise.all([tx.get(user), tx.get(wanted)]);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      const account = fromDoc(snapshot);
      if (account.handle === handle) return account;
      if (taken.exists) return null;
      tx.create(wanted, { uid });
      tx.delete(this.handles.doc(account.handle));
      tx.update(user, { handle });
      return { ...account, handle };
    });
  }

  async setEmailVerified(uid: string, emailVerified: boolean): Promise<Account> {
    const user = this.users.doc(uid);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(user);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      tx.update(user, { emailVerified });
      return { ...fromDoc(snapshot), emailVerified };
    });
  }

  async setNodeOrder(uid: string, nodeOrder: NodeOrder): Promise<Account> {
    const user = this.users.doc(uid);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(user);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      tx.update(user, { nodeOrder });
      return { ...fromDoc(snapshot), nodeOrder };
    });
  }

  async setSparkles(uid: string, sparkles: boolean): Promise<Account> {
    const user = this.users.doc(uid);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(user);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      tx.update(user, { sparkles });
      return { ...fromDoc(snapshot), sparkles };
    });
  }

  async setSuspension(uid: string, suspension: Restriction | null): Promise<Account> {
    const user = this.users.doc(uid);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(user);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      tx.update(user, { suspension });
      return { ...fromDoc(snapshot), suspension };
    });
  }

  async changeBlocked(uid: string, change: (ids: string[]) => string[]): Promise<Account> {
    const user = this.users.doc(uid);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(user);
      if (!snapshot.exists) throw new Error(`No account for sign-in "${uid}"`);
      const account = fromDoc(snapshot);
      const blockedIds = change(account.blockedIds);
      tx.update(user, { blockedIds });
      return { ...account, blockedIds };
    });
  }

  async forgetBlocked(accountId: string): Promise<void> {
    const blocking = this.users
      .where('blockedIds', 'array-contains', accountId)
      .limit(ACCOUNTS_PER_BATCH);
    for (let page = await blocking.get(); !page.empty; page = await blocking.get()) {
      const batch = this.db.batch();
      for (const user of page.docs) {
        batch.update(user.ref, { blockedIds: FieldValue.arrayRemove(accountId) });
      }
      await batch.commit();
    }
  }

  async delete(uid: string, addressMark?: string | null): Promise<void> {
    const user = this.users.doc(uid);
    await this.db.runTransaction(async (tx) => {
      const now = Date.now();
      const [snapshot, outdated] = await Promise.all([
        tx.get(user),
        tx.get(
          this.deletedSignIns.where(
            'deletedAt',
            '<',
            new Date(now - DELETED_SIGN_IN_MS).toISOString(),
          ),
        ),
      ]);
      if (!snapshot.exists) return;
      const { handle, suspension } = fromDoc(snapshot);
      if (suspension && addressMark) tx.set(this.suspendedAddresses.doc(addressMark), suspension);
      tx.delete(this.handles.doc(handle));
      tx.delete(user);
      tx.set(this.deletedSignIns.doc(uid), { deletedAt: new Date(now).toISOString() });
      for (const old of outdated.docs) tx.delete(old.ref);
    });
  }

  async wasDeleted(uid: string): Promise<boolean> {
    return (await this.deletedSignIns.doc(uid).get()).exists;
  }

  async reserveHandles(handles: string[]): Promise<void> {
    for (const handle of handles) {
      const ref = this.handles.doc(handle);
      // Never takes a handle away from a person who already holds it.
      await this.db.runTransaction(async (tx) => {
        if (!(await tx.get(ref)).exists) tx.create(ref, { uid: null });
      });
    }
  }
}

function fromDoc(snapshot: DocumentSnapshot): Account {
  const doc = accountDocSchema.parse(snapshot.data());
  return { ...doc, firebaseUid: snapshot.id, createdAt: new Date(doc.createdAt) };
}
