import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { FollowStore } from './follow-store.js';

/** How often the store is asked for the counts again. */
const CHECK_EVERY_MS = 5 * 60_000;

/**
 * How many accounts follow each storyline, held in memory like the content,
 * because it is shown with every public read of a storyline and those must
 * not reach the database. Read once at the start and then every few minutes,
 * on the next request that wants a count. A follow made through this server
 * is counted here at once; one made through another shows within those minutes.
 */
@Injectable()
export class FollowerCounts implements OnModuleInit {
  private readonly logger = new Logger('Followers');
  private counts = new Map<string, number>();
  private checkedAt = 0;
  private checking = false;

  constructor(private readonly store: FollowStore) {}

  async onModuleInit(): Promise<void> {
    // The site is worth serving with every count at zero.
    await this.refresh().catch((error: Error) =>
      this.logger.error(`Could not read how many follow each storyline: ${error.message}`),
    );
  }

  /** The followers of a storyline as of the last look. Never waits on the store. */
  of(slug: string): number {
    if (!this.checking && Date.now() - this.checkedAt >= CHECK_EVERY_MS) {
      this.checking = true;
      this.refresh()
        .catch((error: Error) =>
          this.logger.error(`Could not read how many follow each storyline: ${error.message}`),
        )
        .finally(() => {
          this.checking = false;
        });
    }
    return this.counts.get(slug) ?? 0;
  }

  /** Counts a follow, or with -1 an unfollow, that this server has just stored. */
  add(slug: string, by: 1 | -1): void {
    this.counts.set(slug, Math.max(0, (this.counts.get(slug) ?? 0) + by));
  }

  async refresh(): Promise<void> {
    // Stamped first: a store that is down is asked again in a few minutes, not on every request.
    this.checkedAt = Date.now();
    this.counts = await this.store.counts();
  }
}
