import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MAX_BLOCKED, type BlockedList } from '@yggdrasil/shared';
import { TreeStore, without } from '../trees/tree-store.js';
import { AccountStore, type Account } from './account-store.js';
import { AccountsService } from './accounts.service.js';

/**
 * Keeping somebody away: neither can share a tree with the other, and what
 * they shared before stops being shared. The other person is not told, but
 * can work it out when they try to share again.
 *
 * An invitation that one of them sent to the other's email address stays on
 * the owner's list, but the other is no longer shown it and cannot accept it.
 * Taking it away would tell the owner whose address it is.
 */
@Injectable()
export class BlocksService {
  constructor(
    private readonly store: AccountStore,
    private readonly accounts: AccountsService,
    private readonly trees: TreeStore,
  ) {}

  /** The people an account blocked, in the order it blocked them. */
  async list(account: Account): Promise<BlockedList> {
    const handles = await this.accounts.handlesOf(account.blockedIds);
    return {
      items: account.blockedIds.flatMap((id) => {
        const handle = handles.get(id);
        return handle ? { handle } : [];
      }),
    };
  }

  /** Blocks whoever goes by a handle. Blocking them again changes nothing. */
  async block(account: Account, handle: string): Promise<BlockedList> {
    if (handle === account.handle) {
      throw new UnprocessableEntityException('That is your own handle');
    }
    const other = await this.accounts.findByHandle(handle);
    if (!other) throw new NotFoundException(`Nobody goes by @${handle}`);
    const changed = await this.store.changeBlocked(account.firebaseUid, (ids) => {
      if (ids.includes(other.id)) return ids;
      if (ids.length >= MAX_BLOCKED) {
        throw new UnprocessableEntityException(
          `You can block ${MAX_BLOCKED} people. Unblock someone to block another`,
        );
      }
      return [...ids, other.id];
    });
    // After the block is stored, so that nothing can be shared again in between.
    await this.stopSharing(other.id, account.id);
    await this.stopSharing(account.id, other.id);
    return this.list(changed);
  }

  /** Lets somebody share with this account again. What was shared before does not come back. */
  async unblock(account: Account, handle: string): Promise<BlockedList> {
    const other = await this.accounts.findByHandle(handle);
    if (!other) return this.list(account);
    return this.list(
      await this.store.changeBlocked(account.firebaseUid, (ids) =>
        ids.filter((id) => id !== other.id),
      ),
    );
  }

  /** Takes a reader off every tree of one owner. */
  private async stopSharing(ownerId: string, readerId: string): Promise<void> {
    for (const { id, readerIds } of await this.trees.listByOwner(ownerId)) {
      if (!readerIds.includes(readerId)) continue;
      await this.trees.update(id, (tree) => without(tree, readerId));
    }
  }
}
