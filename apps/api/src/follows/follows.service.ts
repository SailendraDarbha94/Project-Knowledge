import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  FOLLOW_LIMITS,
  hasGrown,
  type FollowedStoryline,
  type FollowList,
  type NodeSummary,
  type UpdateDigest,
} from '@yggdrasil/shared';
import type { Account } from '../accounts/account-store.js';
import { descending } from '../db/content-index.js';
import type { ContentNode } from '../db/content.js';
import { ContentService } from '../db/content.service.js';
import { GraphService } from '../graph/graph.service.js';
import { Mailer } from '../mail/mailer.js';
import { isTimeZone, nextDigestAt } from './digest.js';
import { followingNothing, FollowStore, type Following } from './follow-store.js';
import { FollowerCounts } from './follower-counts.js';
import { growthSince, sameShape, shapeOf } from './growth.js';

const summary = (node: ContentNode): NodeSummary => ({
  id: node.id,
  seq: node.seq,
  headline: node.headline,
  occurredOn: node.occurredOn,
});

/** A secret for the link that stops the digests: long enough that nobody guesses one. */
export const newMailKey = (): string => randomBytes(24).toString('base64url');

/**
 * The public storylines a signed-in reader follows, and what grew on each
 * since they last looked. What grew is worked out from the content in memory
 * each time it is asked for, so a storyline that grows costs no write, however
 * many follow it.
 */
@Injectable()
export class FollowsService {
  constructor(
    private readonly store: FollowStore,
    private readonly content: ContentService,
    private readonly graph: GraphService,
    private readonly counts: FollowerCounts,
    private readonly mailer: Mailer,
  ) {}

  async list(account: Account): Promise<FollowList> {
    return this.toList((await this.store.find(account.id)) ?? followingNothing(account.id));
  }

  /** Follows a storyline as it stands now: only what is added from here on counts as growth. */
  async follow(account: Account, slug: string): Promise<FollowList> {
    // What can be pinned can be followed: a merged thread has ended, and grows no more.
    const [storyline] = this.graph.pinnable([slug]);
    if (!storyline) throw new NotFoundException(`No storyline "${slug}" to follow`);

    let added = false;
    const following = await this.store.change(account.id, (before) => {
      added = !Object.hasOwn(before.storylines, slug);
      if (!added) return before;
      if (Object.keys(before.storylines).length >= FOLLOW_LIMITS.storylines) {
        throw new UnprocessableEntityException(
          `You can follow ${FOLLOW_LIMITS.storylines} storylines. Unfollow one to follow another`,
        );
      }
      return {
        ...before,
        storylines: {
          ...before.storylines,
          [slug]: { since: new Date().toISOString(), seen: shapeOf(storyline) },
        },
      };
    });
    if (added) this.counts.add(slug, 1);
    return this.toList(following);
  }

  /** Stops following. Asked about a storyline that is not followed, or is gone, it changes nothing. */
  async unfollow(account: Account, slug: string): Promise<FollowList> {
    let removed = false;
    const following = await this.store.change(account.id, (before) => {
      removed = Object.hasOwn(before.storylines, slug);
      if (!removed) return before;
      const { [slug]: _gone, ...storylines } = before.storylines;
      return { ...before, storylines };
    });
    if (removed) this.counts.add(slug, -1);
    return this.toList(following);
  }

  /** Remembers that the person has been told what grew on these, so that they are not told again. */
  async seen(account: Account, slugs: readonly string[]): Promise<void> {
    const index = this.content.current();
    await this.store.change(account.id, (before) => {
      const storylines = { ...before.storylines };
      let changed = false;
      for (const slug of slugs) {
        const follow = before.storylines[slug];
        const storyline = index.storyline(slug);
        if (!follow || !storyline) continue;
        const now = shapeOf(storyline);
        if (sameShape(follow.seen, now) && !follow.mailed) continue;
        storylines[slug] = { since: follow.since, seen: now };
        changed = true;
      }
      return changed ? { ...before, storylines } : before;
    });
  }

  /** How often what grew is emailed, and by which clock. */
  async setDigest(account: Account, { frequency, timeZone }: UpdateDigest): Promise<FollowList> {
    if (!isTimeZone(timeZone)) throw new BadRequestException(`No time zone "${timeZone}"`);
    const following = await this.store.change(account.id, (before) => {
      if (before.frequency === frequency && before.timeZone === timeZone) return before;
      return {
        ...before,
        frequency,
        timeZone,
        dueAt: frequency === 'off' ? null : nextDigestAt(new Date(), frequency, timeZone).toISOString(),
        mailKey: frequency === 'off' ? before.mailKey : (before.mailKey ?? newMailKey()),
      };
    });
    return this.toList(following);
  }

  /**
   * What an account follows, as its lists show it: the storylines that grew
   * first, then the rest, each most recently active first. A storyline that
   * is no longer on the site is left out, and comes back if it does.
   */
  private toList(following: Following): FollowList {
    const index = this.content.current();
    const items = Object.entries(following.storylines).flatMap(([slug, follow]): FollowedStoryline[] => {
      const storyline = index.storyline(slug);
      const card = this.graph.card(slug);
      if (!storyline || !card) return [];
      const growth = growthSince(storyline, follow.seen);
      return [
        {
          ...card,
          followedAt: follow.since,
          newEntries: growth.newEntries.map(summary),
          grownEntries: growth.grownEntries.map(({ node, newPoints }) => ({
            node: summary(node),
            newPoints,
          })),
        },
      ];
    });
    items.sort(
      (a, b) =>
        Number(hasGrown(b)) - Number(hasGrown(a)) ||
        descending(a.lastActivityAt, b.lastActivityAt) ||
        descending(a.id, b.id),
    );
    return {
      items,
      digest: {
        frequency: following.frequency,
        timeZone: following.timeZone,
        nextAt: following.dueAt,
      },
      mail: this.mailer.configured,
    };
  }
}
