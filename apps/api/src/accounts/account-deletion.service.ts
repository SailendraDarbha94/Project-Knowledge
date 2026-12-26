import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CommunityStore } from '../community/community-store.js';
import { FollowStore } from '../follows/follow-store.js';
import { LimitStore } from '../limits/limit-store.js';
import { ReportStore } from '../moderation/report-store.js';
import { ProposalStore } from '../proposals/proposal-store.js';
import { TreeStore } from '../trees/tree-store.js';
import { AccountStore } from './account-store.js';
import { addressMark } from './address-mark.js';
import { SignInDirectory } from './sign-in-directory.js';
import { confirmedEmail, type Identity } from './token-verifier.js';

/** How long ago the password may have been typed for an account to be deleted. */
export const RECENT_SIGN_IN_MS = 5 * 60 * 1000;

/**
 * Deletes an account and everything kept about the person: whatever they made,
 * the account record with its handle, and the sign-in with its email address
 * and password. Every feature that stores something under an account must have
 * it removed here.
 *
 * The steps cannot be one transaction, because Firebase Authentication is not
 * part of the database. So they run in an order that lets a deletion that
 * stopped halfway be finished by asking again: the account goes only once
 * what it owns is gone, since its id is how that is found, and the sign-in
 * goes last, since without it nobody could ask again.
 *
 * One thing outlives a suspended account: the suspension, under a mark of the
 * address the person signed in with. Otherwise deleting the account and
 * signing up again would lift what a moderator decided.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger('AccountDeletion');

  constructor(
    private readonly accounts: AccountStore,
    private readonly trees: TreeStore,
    private readonly reports: ReportStore,
    private readonly proposals: ProposalStore,
    private readonly community: CommunityStore,
    private readonly follows: FollowStore,
    private readonly limits: LimitStore,
    private readonly signIns: SignInDirectory,
  ) {}

  async delete(identity: Identity): Promise<void> {
    // A token lives on in a phone left unlocked; the password does not.
    const age = Date.now() - (identity.signedInAt?.getTime() ?? 0);
    if (age > RECENT_SIGN_IN_MS) {
      throw new ForbiddenException('Type your password again to delete your account');
    }
    if (!(await this.signIns.canRemove(identity.uid))) {
      throw new ServiceUnavailableException(
        'Accounts cannot be deleted right now, so nothing was removed',
      );
    }

    try {
      const account = await this.accounts.findByUid(identity.uid);
      // None when an earlier try got as far as the sign-in.
      if (account) {
        // Before the trees: what is public goes first.
        await this.community.deleteAllOf(account.id);
        await this.trees.deleteAllOf(account.id);
        await this.trees.removeReader(account.id);
        // Only a confirmed address: otherwise anybody could cancel somebody else's invitations.
        const email = confirmedEmail(identity);
        if (email) await this.trees.removeInvites(email);
        await this.reports.deleteAllOf(account.id);
        await this.proposals.deleteAllBy(account.id);
        await this.follows.deleteAllOf(account.id);
        await this.limits.deleteAllOf(account.id);
        await this.accounts.forgetBlocked(account.id);
        await this.accounts.delete(
          identity.uid,
          identity.email ? addressMark(identity.email) : null,
        );
      }
      await this.signIns.remove(identity.uid);
    } catch (error) {
      this.logger.error('An account was deleted only in part', (error as Error).stack);
      throw new ServiceUnavailableException(
        'Your account was not deleted completely. Try again to finish it',
      );
    }
  }
}
