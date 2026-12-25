import type { Mail } from '../mail/mailer.js';
import { inviteExpiry, type StoredInvite } from './tree-store.js';

const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/**
 * The email that tells somebody they are invited to read a tree. It goes to a
 * person who never asked to hear from this site, so it says who is behind it
 * and what happens if they do nothing. It leaves out the tree's title: a name
 * that anybody can choose would let them put words of their own into an email
 * from this site. A handle is letters, digits and underscores.
 */
export function invitationMail(invite: StoredInvite, ownerHandle: string, address: string): Mail {
  return {
    to: invite.email,
    subject: `@${ownerHandle} invites you to read their tree on Yggdrasil`,
    text: [
      `@${ownerHandle} put together a tree on Yggdrasil and would like you to read it. A tree ` +
        'there shows how events lead to one another, storyline by storyline.',
      `Read it here:\n${address}`,
      `Sign in with this email address (${invite.email}), or make an account with it and ` +
        'confirm the address. You can then accept the invitation or turn it down. It is open ' +
        `until ${dayFormat.format(new Date(inviteExpiry(invite)))}.`,
      `If you do not know @${ownerHandle}, ignore this email. Nobody is told whether you have ` +
        'an account, and the invitation lapses by itself.',
    ].join('\n\n'),
  };
}
