import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { loadEnv } from '../config.js';
import { Mailer, type Mail } from './mailer.js';

/** Whoever asked for the email is waiting for the answer, so a mail server that hangs is given up on. */
const SEND_MS = 15_000;

/** Sends through the mail server that `SMTP_URL` names. Any provider has one. */
@Injectable()
export class SmtpMailer extends Mailer {
  private readonly logger = new Logger('Mail');
  private readonly transport: ReturnType<typeof createTransport> | null;

  get configured(): boolean {
    return this.transport !== null;
  }

  constructor() {
    super();
    const env = loadEnv();
    // Nothing that ends up in a message may make this server read a file or fetch an address.
    const safe = { from: env.MAIL_FROM, disableFileAccess: true, disableUrlAccess: true };
    this.transport = env.SMTP_URL ? createTransport(env.SMTP_URL, safe) : null;
    // Without the name and password that are part of the address.
    this.logger.log(
      env.SMTP_URL
        ? `Sending email through ${new URL(env.SMTP_URL).host}`
        : 'Sending no email: set SMTP_URL to send invitations and digests',
    );
  }

  async send({ to, subject, text, unsubscribe }: Mail): Promise<boolean> {
    if (!this.transport) return false;
    try {
      await this.transport.sendMail({
        to: { name: '', address: to },
        subject,
        text,
        // The second header says that a bare POST to the address is enough (RFC 8058), which
        // the large mail providers ask of anything that is sent regularly.
        ...(unsubscribe && {
          list: { unsubscribe },
          headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        }),
        signal: AbortSignal.timeout(SEND_MS),
      });
      return true;
    } catch (error) {
      // Not the address: the log is no place for it.
      const code = error instanceof Error && 'code' in error ? ` (${String(error.code)})` : '';
      this.logger.error(`An email could not be sent${code}`);
      return false;
    }
  }
}
