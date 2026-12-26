import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { SignInDirectory } from '../accounts/sign-in-directory.js';
import { loadEnv } from '../config.js';
import { Mailer } from '../mail/mailer.js';
import { QUIET_MS, reportMail } from './report-mail.js';
import { ReportStore } from './report-store.js';

/**
 * Tells the moderators by email that something was reported, at the address
 * each of them signs in with and has confirmed. This server keeps nobody's
 * address, so it asks Firebase for theirs each time.
 *
 * At most one email an hour: the first report sends it at once. Reports that
 * follow within the hour wait for the hour to end, and one email then says
 * that something waits, if it still does. So every report leads to an email
 * within the hour, and a flood of reports is no flood of email.
 *
 * The hour is counted in this server's memory. A restart forgets it, and two
 * servers count apart, which costs an email too many and never one too few.
 */
@Injectable()
export class ReportNotices implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Reports');
  private readonly site: string | undefined;
  private readonly moderators: readonly string[];
  private readonly objectTo: string | undefined;
  private sentAt = Number.NEGATIVE_INFINITY;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly mailer: Mailer,
    private readonly signIns: SignInDirectory,
    private readonly store: ReportStore,
  ) {
    const env = loadEnv();
    this.site = env.SITE_URL;
    this.moderators = env.MODERATORS;
    this.objectTo = env.MODERATION_EMAIL;
  }

  /** Whether this server tells anybody at all. */
  get sending(): boolean {
    return this.mailer.configured && this.site !== undefined && this.moderators.length > 0;
  }

  onApplicationBootstrap(): void {
    // Nothing to say on a server where nobody decides about reports yet.
    if (this.moderators.length === 0) return;
    if (!this.sending) {
      this.logger.warn(
        'Moderators get no email when something is reported: set SMTP_URL, MAIL_FROM and ' +
          'SITE_URL to send it. Until then the line "Reports" in their account counts what waits',
      );
    }
    if (!this.objectTo) {
      this.logger.warn(
        'People are not told where to object to a suspension or a takedown: set ' +
          'MODERATION_EMAIL to an address you read',
      );
    }
  }

  onApplicationShutdown(): void {
    clearTimeout(this.timer);
  }

  /**
   * Called when a report came in. Returns at once: whoever reported something
   * does not wait for a mail server, and is not told when it fails.
   */
  reported(): void {
    if (!this.sending) return;
    const wait = this.sentAt + QUIET_MS - Date.now();
    if (wait <= 0) {
      void this.tell();
    } else if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = undefined;
        void this.tellIfWaiting();
      }, wait);
      // A timer must not keep a one-off command, or a test, from ending.
      this.timer.unref();
    }
  }

  private async tellIfWaiting(): Promise<void> {
    try {
      if ((await this.store.listOpen(1)).length > 0) await this.tell();
    } catch (error) {
      this.logger.error('Could not look for waiting reports', (error as Error).stack);
    }
  }

  private async tell(): Promise<void> {
    // Before the first wait, so that reports arriving meanwhile do not each send one.
    this.sentAt = Date.now();
    let told = 0;
    for (const uid of this.moderators) {
      try {
        const address = await this.signIns.confirmedEmail(uid);
        if (address && (await this.mailer.send(reportMail(address, this.site!)))) told++;
      } catch (error) {
        this.logger.error('Could not ask Firebase for a moderator’s address', (error as Error).stack);
      }
    }
    if (told === 0) {
      this.logger.warn(
        'Something was reported and no moderator could be told by email. Each id in ' +
          'MODERATORS needs a sign-in with a confirmed address, and the mail server must ' +
          'take the email. Decide about it at /moderation',
      );
    }
  }
}
