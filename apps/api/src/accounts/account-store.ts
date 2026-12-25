import type { NodeOrder } from '@yggdrasil/shared';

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
  createdAt: Date;
}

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
   */
  abstract create(account: Account): Promise<Account | null>;

  /** Resolves to null when the handle is taken by someone else. */
  abstract rename(uid: string, handle: string): Promise<Account | null>;

  abstract setEmailVerified(uid: string, emailVerified: boolean): Promise<Account>;

  abstract setNodeOrder(uid: string, nodeOrder: NodeOrder): Promise<Account>;

  abstract setSparkles(uid: string, sparkles: boolean): Promise<Account>;

  /** Keeps these handles from ever being claimed, such as names the content gives its authors. */
  abstract reserveHandles(handles: string[]): Promise<void>;
}

/** Keeps accounts in this process. They are gone on restart. */
export class MemoryAccountStore extends AccountStore {
  private readonly byUid = new Map<string, Account>();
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

  async create(account: Account): Promise<Account | null> {
    const existing = this.byUid.get(account.firebaseUid);
    if (existing) return existing;
    if (this.handles.has(account.handle)) return null;
    this.handles.add(account.handle);
    this.byUid.set(account.firebaseUid, { ...account });
    return { ...account };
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
