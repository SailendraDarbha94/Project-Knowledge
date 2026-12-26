import type { NodeOrder, Restriction } from '@yggdrasil/shared';

/**
 * An account. Firebase Authentication holds the email address and password;
 * this holds what the product itself knows about a person.
 */
export interface Account {
  id: string;
  firebaseUid: string;
  handle: string;
  /** Copied from the sign-in token on each request, so jobs without a token can read it. */
  emailVerified: boolean;
  trustPoints: number;
  /** Which way time runs along a thread on the tree, for this reader. */
  nodeOrder: NodeOrder;
  /** Whether the decorative motes of light are drawn around the tree, for this reader. */
  sparkles: boolean;
  /** Set while a moderator has suspended the account. */
  suspension: Restriction | null;
  /** Account ids of the people this one blocked, in the order they were blocked. */
  blockedIds: string[];
  createdAt: Date;
}

/** Whether `account` blocked the other one. It says nothing about the other way round. */
export const hasBlocked = (account: Account, otherId: string): boolean =>
  account.blockedIds.includes(otherId);

/**
 * Where accounts are kept. Every method that claims a handle decides in one
 * step whether it is free, so two people can never end up with the same one.
 */
export abstract class AccountStore {
  abstract findByUid(uid: string): Promise<Account | null>;

  /** The account that holds a handle. Null for one that is free, or reserved. */
  abstract findByHandle(handle: string): Promise<Account | null>;

  /** The accounts with these ids, in no particular order. Ids nobody has are left out. */
  abstract findByIds(ids: readonly string[]): Promise<Account[]>;

  /**
   * Stores a new account. Resolves to the account already held for that
   * sign-in when there is one, and to null when the handle is taken.
   *
   * `addressMark` is the mark of the address the person signs in with (see
   * `address-mark.ts`). When a suspended account with that mark was deleted,
   * the new one takes the suspension over, in the same step, and the mark is
   * forgotten: the suspension is on an account again, where a moderator can
   * lift it.
   */
  abstract create(account: Account, addressMark?: string | null): Promise<Account | null>;

  /** Resolves to null when the handle is taken by someone else. */
  abstract rename(uid: string, handle: string): Promise<Account | null>;

  abstract setEmailVerified(uid: string, emailVerified: boolean): Promise<Account>;

  abstract setNodeOrder(uid: string, nodeOrder: NodeOrder): Promise<Account>;

  abstract setSparkles(uid: string, sparkles: boolean): Promise<Account>;

  /** Suspends an account, or with null lets it go on. */
  abstract setSuspension(uid: string, suspension: Restriction | null): Promise<Account>;

  /**
   * Changes the list of people an account blocked, in one step. `change` may
   * throw to refuse, and then nothing is stored.
   */
  abstract changeBlocked(uid: string, change: (ids: string[]) => string[]): Promise<Account>;

  /** Takes an account off everybody's list of blocked people, for when it is deleted. */
  abstract forgetBlocked(accountId: string): Promise<void>;

  /**
   * Removes the account and frees its handle, in one step. Remembers for a
   * day that this sign-in was deleted. Removing an account that is not there
   * is not an error.
   *
   * A suspension outlives its account: when the account is suspended, the
   * suspension is kept under `addressMark` in the same step, for `create` to
   * hand to whoever signs up with that address again. Nothing else about the
   * person is kept with it.
   */
  abstract delete(uid: string, addressMark?: string | null): Promise<void>;

  /**
   * Whether the account behind this sign-in was deleted lately. Its last
   * token stays valid for up to an hour, on another phone or in another tab,
   * and must not bring the account back.
   */
  abstract wasDeleted(uid: string): Promise<boolean>;

  /** Keeps these handles from ever being claimed, such as names the content gives its authors. */
  abstract reserveHandles(handles: string[]): Promise<void>;
}

/** How long a deleted sign-in is remembered: well past the hour its last token can live. */
export const DELETED_SIGN_IN_MS = 24 * 60 * 60 * 1000;

/** Keeps accounts in this process. They are gone on restart. */
export class MemoryAccountStore extends AccountStore {
  private readonly byUid = new Map<string, Account>();
  /** Deleted sign-ins, and when each was deleted. */
  private readonly deleted = new Map<string, number>();
  /** The suspensions of deleted accounts, by the mark of their address. */
  private readonly leftSuspended = new Map<string, Restriction>();
  private readonly handles = new Set<string>();

  async findByUid(uid: string): Promise<Account | null> {
    return this.byUid.get(uid) ?? null;
  }

  async findByHandle(handle: string): Promise<Account | null> {
    return [...this.byUid.values()].find((account) => account.handle === handle) ?? null;
  }

  async findByIds(ids: readonly string[]): Promise<Account[]> {
    return [...this.byUid.values()].filter((account) => ids.includes(account.id));
  }

  async create(account: Account, addressMark?: string | null): Promise<Account | null> {
    const existing = this.byUid.get(account.firebaseUid);
    if (existing) return existing;
    if (this.handles.has(account.handle)) return null;
    const left = addressMark ? this.leftSuspended.get(addressMark) : undefined;
    const created = left ? { ...account, suspension: { ...left } } : { ...account };
    if (left) this.leftSuspended.delete(addressMark!);
    this.handles.add(account.handle);
    this.byUid.set(account.firebaseUid, created);
    return { ...created };
  }

  async rename(uid: string, handle: string): Promise<Account | null> {
    const account = this.require(uid);
    if (account.handle === handle) return account;
    if (this.handles.has(handle)) return null;
    this.handles.delete(account.handle);
    this.handles.add(handle);
    return this.put({ ...account, handle });
  }

  async setEmailVerified(uid: string, emailVerified: boolean): Promise<Account> {
    return this.put({ ...this.require(uid), emailVerified });
  }

  async setNodeOrder(uid: string, nodeOrder: NodeOrder): Promise<Account> {
    return this.put({ ...this.require(uid), nodeOrder });
  }

  async setSparkles(uid: string, sparkles: boolean): Promise<Account> {
    return this.put({ ...this.require(uid), sparkles });
  }

  async setSuspension(uid: string, suspension: Restriction | null): Promise<Account> {
    return this.put({ ...this.require(uid), suspension });
  }

  async changeBlocked(uid: string, change: (ids: string[]) => string[]): Promise<Account> {
    const account = this.require(uid);
    return this.put({ ...account, blockedIds: change([...account.blockedIds]) });
  }

  async forgetBlocked(accountId: string): Promise<void> {
    for (const account of this.byUid.values()) {
      if (hasBlocked(account, accountId)) {
        this.put({ ...account, blockedIds: account.blockedIds.filter((id) => id !== accountId) });
      }
    }
  }

  async delete(uid: string, addressMark?: string | null): Promise<void> {
    const account = this.byUid.get(uid);
    if (!account) return;
    if (account.suspension && addressMark) {
      this.leftSuspended.set(addressMark, { ...account.suspension });
    }
    const now = Date.now();
    for (const [old, at] of this.deleted) {
      if (at < now - DELETED_SIGN_IN_MS) this.deleted.delete(old);
    }
    this.handles.delete(account.handle);
    this.byUid.delete(uid);
    this.deleted.set(uid, now);
  }

  async wasDeleted(uid: string): Promise<boolean> {
    return this.deleted.has(uid);
  }

  async reserveHandles(handles: string[]): Promise<void> {
    for (const handle of handles) this.handles.add(handle);
  }

  private require(uid: string): Account {
    const account = this.byUid.get(uid);
    if (!account) throw new Error(`No account for sign-in "${uid}"`);
    return account;
  }

  private put(account: Account): Account {
    this.byUid.set(account.firebaseUid, account);
    return account;
  }
}
