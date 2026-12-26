import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_NODE_ORDER,
  DEFAULT_SPARKLES,
  type Me,
  type NodeOrder,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import { loadEnv } from '../config.js';
import { ReportStore } from '../moderation/report-store.js';
import { AccountStore, hasBlocked, type Account } from './account-store.js';
import { addressMark } from './address-mark.js';
import type { Identity } from './token-verifier.js';

export type { Account };

/** Handles nobody may claim, because they read as the site or its staff speaking. */
const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'ai',
  'anonymous',
  'deleted',
  'mod',
  'moderator',
  'official',
  'root',
  'staff',
  'support',
  'system',
  'yggdrasil',
]);

/** Firestore keeps names such as `__name__` for itself, and a handle is used as a document name. */
const STORE_RESERVED = /^__.*__$/;

const HANDLE_ATTEMPTS = 5;
const STARTING_TRUST = 100;

/** A placeholder name such as `reader_4f9a1c`; the person can change it. */
function generatedHandle(): string {
  return `reader_${randomBytes(3).toString('hex')}`;
}

const handlesAmong = (accounts: Account[]): Map<string, string> =>
  new Map(accounts.map((account) => [account.id, account.handle]));

@Injectable()
export class AccountsService {
  private readonly logger = new Logger('Accounts');
  private readonly moderators = new Set(loadEnv().MODERATORS);
  private readonly moderationEmail = loadEnv().MODERATION_EMAIL ?? null;

  constructor(
    private readonly store: AccountStore,
    private readonly decisions: ReportStore,
  ) {}

  /**
   * The account behind a verified identity. It is created on that person's
   * first request, so signing up needs no separate call to this API. Null
   * when the account was deleted: a token from before then still verifies.
   *
   * Somebody who deleted a suspended account and signs up again with the same
   * address gets the suspension back with the new account.
   */
  async forIdentity(identity: Identity): Promise<Account | null> {
    const existing = await this.store.findByUid(identity.uid);
    if (existing) return this.syncVerified(existing, identity);
    if (await this.store.wasDeleted(identity.uid)) return null;

    const id = uuidv7();
    const mark = identity.email ? addressMark(identity.email) : null;
    for (let attempt = 0; attempt < HANDLE_ATTEMPTS; attempt++) {
      // Hands back the account a parallel request created a moment ago, if
      // there is one; null means only that the generated handle was taken.
      const account = await this.store.create(
        {
          id,
          firebaseUid: identity.uid,
          handle: generatedHandle(),
          emailVerified: identity.emailVerified,
          trustPoints: STARTING_TRUST,
          nodeOrder: DEFAULT_NODE_ORDER,
          sparkles: DEFAULT_SPARKLES,
          suspension: null,
          blockedIds: [],
          createdAt: new Date(),
        },
        mark,
      );
      if (!account) continue;
      // Only the request that made the account writes it down, and not a parallel one.
      if (account.id === id && account.suspension) await this.recordReturn(account);
      return this.syncVerified(account, identity);
    }
    throw new Error('Could not find a free handle for a new account');
  }

  /** The account that goes by a handle, or null when nobody does. */
  async findByHandle(handle: string): Promise<Account | null> {
    // The store cannot be asked for these names, and nobody can hold one.
    if (STORE_RESERVED.test(handle)) return null;
    return this.store.findByHandle(handle);
  }

  /** The handles these accounts go by now, by account id. An account that is gone has none. */
  async handlesOf(ids: readonly string[]): Promise<Map<string, string>> {
    return handlesAmong(await this.byIds(ids));
  }

  /**
   * The handles to put beside what these accounts made, by account id. Left
   * out are the ones whose things must not be shown to this reader: those
   * that are gone, suspended, or blocked by them. Without a reader, for what
   * everybody is shown alike, nobody is blocked.
   */
  async authorsFor(reader: Account | null, ids: readonly string[]): Promise<Map<string, string>> {
    return handlesAmong(await this.shownTo(reader, ids));
  }

  /**
   * The handles of those among these accounts who can share a tree with this
   * reader: as `authorsFor`, and without the ones who blocked the reader.
   */
  async sharersFor(reader: Account, ids: readonly string[]): Promise<Map<string, string>> {
    const owners = await this.shownTo(reader, ids);
    return handlesAmong(owners.filter((owner) => !hasBlocked(owner, reader.id)));
  }

  /** Whether the other person has blocked this account. */
  async isBlockedBy(account: Account, otherId: string): Promise<boolean> {
    const [other] = await this.store.findByIds([otherId]);
    return other !== undefined && hasBlocked(other, account.id);
  }

  /** Whether this person decides about reports. */
  isModerator(account: Account): boolean {
    return this.moderators.has(account.firebaseUid);
  }

  async rename(account: Account, handle: string): Promise<Account> {
    if (handle === account.handle) return account;
    if (RESERVED_HANDLES.has(handle) || STORE_RESERVED.test(handle)) {
      throw new ConflictException('That handle is reserved');
    }
    // The store decides, so two people cannot win the same handle.
    const renamed = await this.store.rename(account.firebaseUid, handle);
    if (!renamed) throw new ConflictException('That handle is taken');
    return renamed;
  }

  async setNodeOrder(account: Account, nodeOrder: NodeOrder): Promise<Account> {
    if (nodeOrder === account.nodeOrder) return account;
    return this.store.setNodeOrder(account.firebaseUid, nodeOrder);
  }

  async setSparkles(account: Account, sparkles: boolean): Promise<Account> {
    if (sparkles === account.sparkles) return account;
    return this.store.setSparkles(account.firebaseUid, sparkles);
  }

  toMe(account: Account): Me {
    return {
      id: account.id,
      handle: account.handle,
      emailVerified: account.emailVerified,
      trustPoints: account.trustPoints,
      nodeOrder: account.nodeOrder,
      sparkles: account.sparkles,
      moderator: this.isModerator(account),
      suspension: account.suspension,
      moderationEmail: this.moderationEmail,
      createdAt: account.createdAt.toISOString(),
    };
  }

  private async byIds(ids: readonly string[]): Promise<Account[]> {
    return ids.length === 0 ? [] : this.store.findByIds(ids);
  }

  private async shownTo(reader: Account | null, ids: readonly string[]): Promise<Account[]> {
    return (await this.byIds(ids)).filter(
      (author) => !author.suspension && !(reader && hasBlocked(reader, author.id)),
    );
  }

  /**
   * Writes down, among the moderators' decisions, that a suspension came back
   * with its person. The decisions about the deleted account went with it, so
   * without this line no moderator would find the new account to reinstate it.
   * The suspension holds either way, so a failure here must not fail the
   * request that happened to create the account.
   */
  private async recordReturn(account: Account): Promise<void> {
    try {
      await this.decisions.decide(
        {
          id: uuidv7(),
          action: 'suspend',
          // No quotation marks: the page puts the whole reason between its own.
          reason:
            'Signed up again with the address of an account that was deleted while it was ' +
            `suspended. The reason given then was: ${account.suspension!.reason}`,
          moderatorId: null,
          accountId: account.id,
          subject: null,
          createdAt: new Date().toISOString(),
        },
        [],
      );
    } catch (error) {
      this.logger.error(
        `Account ${account.id} came back suspended, and that could not be written down for ` +
          'the moderators',
        (error as Error).stack,
      );
    }
  }

  /** Keeps our copy of "has confirmed their email" in step with the token. */
  private async syncVerified(account: Account, identity: Identity): Promise<Account> {
    if (account.emailVerified === identity.emailVerified) return account;
    return this.store.setEmailVerified(account.firebaseUid, identity.emailVerified);
  }
}
