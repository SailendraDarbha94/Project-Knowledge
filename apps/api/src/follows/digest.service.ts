import { timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { z } from 'zod';
import { AccountStore } from '../accounts/account-store.js';
import { SignInDirectory } from '../accounts/sign-in-directory.js';
import { loadEnv } from '../config.js';
import type { ContentNode } from '../db/content.js';
import { ContentService } from '../db/content.service.js';
import { Mailer } from '../mail/mailer.js';
import { digestMail, nextDigestAt, type DigestItem } from './digest.js';
import { FollowStore, type Following } from './follow-store.js';
import { newMailKey } from './follows.service.js';
import { growthSince, shapeOf } from './growth.js';

/** How often this server looks for digests that are due. Nobody minds one that comes ten minutes past eight. */
const LOOK_EVERY_MS = 10 * 60_000;
/** How many are taken up at a time, and how many times in one look. The rest wait for the next. */
const BATCH = 50;
const BATCHES = 20;

const summary = ({ id, seq, headline, occurredOn }: ContentNode) => ({
  id,
  seq,
  headline,
  occurredOn,
});

/**
 * Sends the digests: to everybody who chose one and whose morning has come,
 * an email that says what grew on the storylines they follow since the last
 * one, or since they last looked on the site, whichever is later. Nothing
 * grew, nothing is sent.
 *
 * It runs inside the API, on a timer, and only where there is a mail server.
 * Several servers may run it at once: a digest is claimed in a transaction
 * before it is sent, so only one of them sends it. That order means an email
 * that fails is not sent again; the person still finds what grew on the site.
 */
@Injectable()
export class DigestService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Digest');
  private readonly site = loadEnv().SITE_URL;
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly store: FollowStore,
    private readonly accounts: AccountStore,
    private readonly signIns: SignInDirectory,
    private readonly content: ContentService,
    private readonly mailer: Mailer,
  ) {}

  /** Whether this server sends digests at all. */
  get sending(): boolean {
    return this.mailer.configured && this.site !== undefined;
  }

  onApplicationBootstrap(): void {
    if (!this.sending) return;
    this.timer = setInterval(() => void this.look(), LOOK_EVERY_MS);
    // A timer must not keep a one-off command, or a test, from ending.
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  private async look(): Promise<void> {
    // A slow mail server must not have two looks sending side by side.
    if (this.running) return;
    this.running = true;
    try {
      const sent = await this.run();
      if (sent > 0) this.logger.log(`Sent ${sent} ${sent === 1 ? 'digest' : 'digests'}`);
    } catch (error) {
      this.logger.error(`Could not send the digests: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Sends every digest that is due by `now`. Resolves to how many went out. */
  async run(now = new Date()): Promise<number> {
    if (!this.sending) return 0;
    let sent = 0;
    for (let batch = 0; batch < BATCHES; batch++) {
      const due = await this.store.due(now.toISOString(), BATCH);
      let moved = 0;
      for (const following of due) {
        try {
          sent += Number(await this.send(following.accountId, now));
          moved++;
        } catch (error) {
          // Left due, so the next look tries again. Not the account: the log is no place for it.
          this.logger.error(`A digest could not be prepared: ${(error as Error).message}`);
        }
      }
      // Fewer than asked for: that was all. None moved on: asking again would hand back the same ones.
      if (due.length < BATCH || moved === 0) break;
    }
    return sent;
  }

  /**
   * Stops the digests of whoever holds this key, which is at the foot of
   * each one. Resolves to false for a key that names nobody.
   */
  async stop(key: string): Promise<boolean> {
    const dot = key.indexOf('.');
    const accountId = key.slice(0, dot);
    const secret = Buffer.from(key.slice(dot + 1));
    // An id that is none is not looked up: that would be a read for every guess.
    if (dot === -1 || !z.uuid().safeParse(accountId).success || secret.length === 0) return false;

    const held = (following: Following) => {
      const mine = Buffer.from(following.mailKey ?? '');
      return mine.length === secret.length && timingSafeEqual(mine, secret);
    };
    const following = await this.store.find(accountId);
    if (!following || !held(following)) return false;
    await this.store.change(accountId, (before) =>
      // Asked twice, as mail programs do, it is off already.
      held(before) && before.frequency !== 'off'
        ? { ...before, frequency: 'off', dueAt: null }
        : before,
    );
    return true;
  }

  private async send(accountId: string, now: Date): Promise<boolean> {
    const [account] = await this.accounts.findByIds([accountId]);
    if (!account) {
      // The account went without its follows: nobody is left to write to.
      await this.store.deleteAllOf(accountId);
      return false;
    }
    // Asked each time: an address confirmed since yesterday counts, and one that changed is the new one.
    const address = await this.signIns.confirmedEmail(account.firebaseUid);

    const at = now.toISOString();
    let items: DigestItem[] = [];
    let key = '';
    let frequency: 'daily' | 'weekly' = 'daily';
    await this.store.change(accountId, (before) => {
      items = [];
      // Another server took it a moment ago, or the person has switched it off since.
      if (before.frequency === 'off' || before.dueAt === null || before.dueAt > at) return before;
      frequency = before.frequency;
      key = before.mailKey ?? newMailKey();
      const moved = {
        ...before,
        dueAt: nextDigestAt(now, before.frequency, before.timeZone).toISOString(),
        mailKey: key,
      };
      // Without an address to write to, what grew stays unsaid until there is one.
      if (!address) return moved;

      const storylines = { ...before.storylines };
      const index = this.content.current();
      for (const [slug, follow] of Object.entries(before.storylines)) {
        const storyline = index.storyline(slug);
        if (!storyline) continue;
        const growth = growthSince(storyline, follow.mailed ?? follow.seen);
        if (growth.newEntries.length + growth.grownEntries.length === 0) continue;
        items.push({
          title: storyline.title,
          newEntries: growth.newEntries.map(summary),
          grownEntries: growth.grownEntries.map(({ node, newPoints }) => ({
            node: summary(node),
            newPoints,
          })),
          unreviewed: [...growth.newEntries, ...growth.grownEntries.map(({ node }) => node)].some(
            (node) => node.provenance === 'ai_draft',
          ),
        });
        storylines[slug] = { ...follow, mailed: shapeOf(storyline) };
      }
      return items.length > 0 ? { ...moved, storylines, sentAt: at } : moved;
    });
    if (!address || items.length === 0) return false;

    return this.mailer.send(
      digestMail({
        to: address,
        handle: account.handle,
        frequency,
        items,
        site: this.site!,
        stopKey: `${accountId}.${key}`,
      }),
    );
  }
}
