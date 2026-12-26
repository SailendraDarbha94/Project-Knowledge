import { createHash } from 'node:crypto';

/** The domains where Gmail reads an address without its dots. */
const DOTS_IGNORED = new Set(['gmail.com', 'googlemail.com']);

/**
 * An address as the mailbox behind it is known: `Ada.Lovelace+news@GoogleMail.com`
 * and `adalovelace@gmail.com` reach the same person. Mail providers deliver
 * whatever follows a `+` to the address before it, and Gmail ignores dots, so
 * both are free ways to have a second address without having a second mailbox.
 */
export function mailboxOf(email: string): string {
  const address = email.normalize('NFKC').trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (at < 1) return address;
  const domain = address.slice(at + 1).replace(/^googlemail\.com$/, 'gmail.com');
  let name = address.slice(0, at);
  const plus = name.indexOf('+');
  if (plus > 0) name = name.slice(0, plus);
  if (DOTS_IGNORED.has(domain)) name = name.replaceAll('.', '') || name;
  return `${name}@${domain}`;
}

/**
 * What is kept of the email address of somebody who deleted a suspended
 * account, so that signing up with it again does not lift the suspension:
 * a mark that the same mailbox always gives and that does not say what the
 * address was. Somebody who holds the database and guesses an address can
 * still test the guess against it, which is why it is used for nothing else.
 */
export const addressMark = (email: string): string =>
  createHash('sha256').update(`yggdrasil:suspended-address:${mailboxOf(email)}`).digest('hex');
