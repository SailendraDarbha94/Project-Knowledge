import type { Mail } from '../mail/mailer.js';

/** How long after one such email no other is sent, however many reports come in. */
export const QUIET_MS = 60 * 60_000;

/**
 * The email that tells a moderator that something waits for them. It says
 * nothing of what was reported, by whom or why: all of that is somebody's own
 * words, which would let them put a message of theirs into an email from this
 * site, and the page is where a moderator reads them, signed in.
 */
export function reportMail(to: string, site: string): Mail {
  return {
    to,
    subject: 'Something was reported on Yggdrasil',
    text: [
      'Somebody reported something on Yggdrasil, and it waits for a moderator to decide about it.',
      `Read it and decide here:\n${site}/moderation`,
      'You get this email because you are a moderator there. It leaves out what was reported: ' +
        'that is on the page, once you have signed in. Reports that come in during the next ' +
        'hour send no email of their own. If any still wait after that, one more follows.',
    ].join('\n\n'),
  };
}
