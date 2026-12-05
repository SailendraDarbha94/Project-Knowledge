import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ContentIndex } from './content-index.js';
import { ContentStore, type Loaded } from './content-store.js';

/** How often the store is asked whether the content changed. */
const CHECK_EVERY_MS = 60_000;

/**
 * Holds the content in memory and keeps it current.
 *
 * Every read the site makes is answered from here, without touching the
 * store. That keeps pages fast, and it keeps the number of database reads
 * tied to how often content changes, not to how many people are reading.
 * It suits content that is small and changes rarely; accounts, and anything
 * else that changes with every click, go to the store directly.
 */
@Injectable()
export class ContentService implements OnModuleInit {
  private readonly logger = new Logger('Content');
  private loaded: Loaded | undefined;
  private index: ContentIndex | undefined;
  private checkedAt = 0;
  private checking = false;

  constructor(private readonly store: ContentStore) {}

  async onModuleInit(): Promise<void> {
    await this.refresh();
    const count = this.index!.storylines.length;
    if (count === 0) {
      this.logger.warn('The store holds no storylines yet. Fill it with `pnpm --filter @yggdrasil/api db:seed`.');
    } else {
      this.logger.log(`Loaded ${count} storylines`);
    }
  }

  /**
   * The content as of the last check. Never waits on the store: when a check
   * is due it runs in the background and this request is served what is here.
   */
  current(): ContentIndex {
    if (!this.index) throw new Error('The content has not been loaded yet');
    if (!this.checking && Date.now() - this.checkedAt >= CHECK_EVERY_MS) {
      this.checking = true;
      this.refresh()
        // A store that is briefly unreachable must not take reading down with it.
        .catch((error: Error) => this.logger.error(`Could not check for new content: ${error.message}`))
        .finally(() => {
          this.checking = false;
        });
    }
    return this.index;
  }

  /** Loads whatever changed since the last look. */
  async refresh(): Promise<void> {
    const loaded = await this.store.load(this.loaded);
    this.checkedAt = Date.now();
    if (loaded === this.loaded) return;

    const index = new ContentIndex(loaded.content);
    if (index.dangling.length > 0) {
      this.logger.warn(`Ignoring ${index.dangling.length} links whose node is missing`);
    }
    const homeless = index.storylines.filter((storyline) => index.realmOf(storyline) === null);
    if (homeless.length > 0) {
      this.logger.warn(
        `${homeless.length} storylines live in no realm, so they show only on the Now tree and under their tags. ` +
          'Content stored before realms existed needs `pnpm --filter @yggdrasil/api db:seed` run again.',
      );
    }
    if (this.loaded) this.logger.log(`Content changed: now ${index.storylines.length} storylines`);
    this.loaded = loaded;
    this.index = index;
  }
}
