import type { DigestFrequency } from '@yggdrasil/shared';

/** One storyline somebody follows. */
export interface StoredFollow {
  /** When they began to follow it. */
  since: string;
  /**
   * The storyline as it stood when they last looked: how many points each of
   * its entries had, oldest entry first. Whatever it holds beyond that now
   * is what grew.
   */
  seen: number[];
  /**
   * The same, as it stood when a digest last told them about it by email.
   * Only there while it is ahead of `seen`: what an email said is not said
   * by the next one, but is still new on the site until they look.
   */
  mailed?: number[];
}

/** Everything one account follows, and how they want to hear about it. */
export interface Following {
  accountId: string;
  /** By the storyline's slug. */
  storylines: Record<string, StoredFollow>;
  frequency: DigestFrequency;
  /** The reader's time zone, such as `Asia/Kolkata`. */
  timeZone: string;
  /** When the next digest is due. Null while they are off. */
  dueAt: string | null;
  /** When the last one went out. */
  sentAt: string | null;
  /** The secret in the link that stops the digests without a sign-in. Made with the first digest. */
  mailKey: string | null;
}

/** What somebody who never followed anything has. */
export const followingNothing = (accountId: string): Following => ({
  accountId,
  storylines: {},
  frequency: 'off',
  timeZone: 'UTC',
  dueAt: null,
  sentAt: null,
  mailKey: null,
});

/**
 * Where follows are kept: one record per account, so that asking what
 * somebody follows is one read however many storylines that is. The store
 * also counts each storyline's followers, in step with the records.
 */
export abstract class FollowStore {
  /** Null for an account that follows nothing and never chose a digest. */
  abstract find(accountId: string): Promise<Following | null>;

  /**
   * Changes what an account follows, in one step, starting from
   * `followingNothing` for an account that has no record. `change` may throw
   * to refuse, and then nothing is stored. Handing back what it was given
   * stores nothing either.
   */
  abstract change(
    accountId: string,
    change: (following: Following) => Following,
  ): Promise<Following>;

  /** How many accounts follow each storyline, by slug. Storylines nobody follows may be left out. */
  abstract counts(): Promise<Map<string, number>>;

  /** The accounts whose digest was due by then, the longest overdue first. */
  abstract due(by: string, limit: number): Promise<Following[]>;

  /** Forgets what an account follows, for when the account is deleted. */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

/** The slugs one record follows and the other does not. */
export const followedOnlyIn = (one: Following, other: Following): string[] =>
  Object.keys(one.storylines).filter((slug) => !Object.hasOwn(other.storylines, slug));

/** Keeps follows in this process. They are gone on restart. */
export class MemoryFollowStore extends FollowStore {
  private readonly byAccount = new Map<string, Following>();

  async find(accountId: string): Promise<Following | null> {
    return this.byAccount.get(accountId) ?? null;
  }

  async change(
    accountId: string,
    change: (following: Following) => Following,
  ): Promise<Following> {
    const before = this.byAccount.get(accountId) ?? followingNothing(accountId);
    const after = change(before);
    if (after !== before) this.byAccount.set(accountId, after);
    return after;
  }

  async counts(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const following of this.byAccount.values()) {
      for (const slug of Object.keys(following.storylines)) {
        counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
    }
    return counts;
  }

  async due(by: string, limit: number): Promise<Following[]> {
    return [...this.byAccount.values()]
      .filter((following) => following.dueAt !== null && following.dueAt <= by)
      .sort((a, b) => (a.dueAt! < b.dueAt! ? -1 : a.dueAt! > b.dueAt! ? 1 : 0))
      .slice(0, limit);
  }

  async deleteAllOf(accountId: string): Promise<void> {
    this.byAccount.delete(accountId);
  }
}
