import { randomBytes } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Me } from '@yggdrasil/shared';
import { eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import type { Database } from '../db/database.js';
import { DB } from '../db/db.module.js';
import { users } from '../db/schema.js';
import type { Identity } from './token-verifier.js';

export type Account = typeof users.$inferSelect;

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

const HANDLE_ATTEMPTS = 5;

/** A placeholder name such as `reader_4f9a1c`; the person can change it. */
function generatedHandle(): string {
  return `reader_${randomBytes(3).toString('hex')}`;
}

/** Postgres error 23505, whichever driver raised it and however it was wrapped. */
function isUniqueViolation(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ((cause as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

@Injectable()
export class AccountsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * The account behind a verified identity. It is created on that person's
   * first request, so signing up needs no separate call to this API.
   */
  async forIdentity(identity: Identity): Promise<Account> {
    const existing = await this.findByUid(identity.uid);
    if (existing) return this.syncVerified(existing, identity);

    for (let attempt = 0; attempt < HANDLE_ATTEMPTS; attempt++) {
      const [created] = await this.db
        .insert(users)
        .values({
          id: uuidv7(),
          firebaseUid: identity.uid,
          handle: generatedHandle(),
          emailVerified: identity.emailVerified,
        })
        .onConflictDoNothing()
        .returning();
      if (created) return created;

      // Nothing was inserted: either a parallel request created this account
      // a moment ago, or the generated handle was already taken.
      const raced = await this.findByUid(identity.uid);
      if (raced) return this.syncVerified(raced, identity);
    }
    throw new Error('Could not find a free handle for a new account');
  }

  async rename(account: Account, handle: string): Promise<Account> {
    if (handle === account.handle) return account;
    if (RESERVED_HANDLES.has(handle)) {
      throw new ConflictException('That handle is reserved');
    }
    try {
      const [renamed] = await this.db
        .update(users)
        .set({ handle })
        .where(eq(users.id, account.id))
        .returning();
      return renamed;
    } catch (error) {
      // The unique index decides, so two people cannot win the same handle.
      if (isUniqueViolation(error)) {
        throw new ConflictException('That handle is taken');
      }
      throw error;
    }
  }

  toMe(account: Account): Me {
    return {
      id: account.id,
      handle: account.handle,
      emailVerified: account.emailVerified,
      trustPoints: account.trustPoints,
      createdAt: account.createdAt.toISOString(),
    };
  }

  private async findByUid(uid: string): Promise<Account | undefined> {
    const [account] = await this.db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .limit(1);
    return account;
  }

  /** Keeps our copy of "has confirmed their email" in step with the token. */
  private async syncVerified(account: Account, identity: Identity): Promise<Account> {
    if (account.emailVerified === identity.emailVerified) return account;
    const [updated] = await this.db
      .update(users)
      .set({ emailVerified: identity.emailVerified })
      .where(eq(users.id, account.id))
      .returning();
    return updated;
  }
}
