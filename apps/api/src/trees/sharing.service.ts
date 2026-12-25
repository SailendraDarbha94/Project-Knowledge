import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  storylineCount,
  TREE_LIMITS,
  type SharedTree,
  type TreeReaders,
} from '@yggdrasil/shared';
import { hasBlocked, type Account } from '../accounts/account-store.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { ReportsService } from '../moderation/reports.service.js';
import { TreeStore, type StoredTree } from './tree-store.js';
import { noSuchTree, TreesService } from './trees.service.js';

/** How many trees shared with an account are listed. Anybody can share one, so there must be an end. */
const SHARED_TREES = 50;

/**
 * Sharing a tree with other accounts, by handle and for reading only. A tree
 * keeps the ids of the accounts it is shared with, not their handles, so
 * somebody who changes their handle keeps what was shared with them.
 */
@Injectable()
export class SharingService {
  constructor(
    private readonly trees: TreesService,
    private readonly store: TreeStore,
    private readonly accounts: AccountsService,
    private readonly reports: ReportsService,
  ) {}

  /** Who a tree is shared with. Only its owner may ask. */
  async readers(account: Account, treeId: string): Promise<TreeReaders> {
    return this.named(await this.trees.owned(account, treeId));
  }

  /** Shares a tree with whoever goes by a handle. Sharing it with them again changes nothing. */
  async share(account: Account, treeId: string, handle: string): Promise<TreeReaders> {
    const tree = await this.trees.owned(account, treeId);
    if (tree.takenDown) {
      throw new ForbiddenException('A moderator took this tree down, so it cannot be shared');
    }
    // Sharing shows one person's writing to another, so it asks what proposing changes asks.
    if (!account.emailVerified) {
      throw new ForbiddenException('Confirm your email address before sharing a tree');
    }
    if (handle === account.handle) {
      throw new UnprocessableEntityException('That is your own handle');
    }
    const reader = await this.accounts.findByHandle(handle);
    if (!reader) throw new NotFoundException(`Nobody goes by @${handle}`);
    if (hasBlocked(account, reader.id)) {
      throw new UnprocessableEntityException(`You blocked @${handle}. Unblock them first`);
    }
    if (hasBlocked(reader, account.id)) {
      throw new ForbiddenException(`You cannot share a tree with @${handle}`);
    }
    return this.change(account, treeId, (readerIds) => {
      if (readerIds.includes(reader.id)) return readerIds;
      if (readerIds.length >= TREE_LIMITS.readers) {
        throw new UnprocessableEntityException(
          `A tree can be shared with ${TREE_LIMITS.readers} people. Take someone off to add another`,
        );
      }
      return [...readerIds, reader.id];
    });
  }

  /** Stops sharing a tree with somebody. Taking off a person it is not shared with changes nothing. */
  async unshare(account: Account, treeId: string, handle: string): Promise<TreeReaders> {
    const tree = await this.trees.owned(account, treeId);
    const reader = await this.accounts.findByHandle(handle);
    if (!reader) return this.named(tree);
    return this.change(account, treeId, (readerIds) =>
      readerIds.includes(reader.id) ? readerIds.filter((id) => id !== reader.id) : readerIds,
    );
  }

  /** The trees others share with this account, most recently changed first. */
  async sharedWith(account: Account): Promise<SharedTree[]> {
    const trees = await this.store.listSharedWith(account.id, SHARED_TREES);
    const owners = await this.accounts.authorsFor(
      account,
      trees.map((tree) => tree.ownerId),
    );
    return trees
      .flatMap((tree) => {
        const ownerHandle = owners.get(tree.ownerId);
        if (!ownerHandle || tree.takenDown) return [];
        return {
          id: tree.id,
          title: tree.title,
          ownerHandle,
          storylineCount: storylineCount({
            branches: this.trees.live(tree.slugs),
            written: tree.storylines.map(({ nodes, ...rest }) => ({ ...rest, nodeCount: nodes.length })),
          }),
          updatedAt: tree.updatedAt,
        };
      })
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  }

  /** Takes a tree somebody shared off this account's list. Only its owner can put it back. */
  async leave(account: Account, treeId: string): Promise<void> {
    const left = await this.store.update(treeId, (tree) => {
      if (!tree.readerIds.includes(account.id)) throw noSuchTree();
      return { ...tree, readerIds: tree.readerIds.filter((id) => id !== account.id) };
    });
    if (!left) throw noSuchTree();
  }

  /** Records what is wrong with a tree that was shared with this account. Its owner is not told. */
  async report(account: Account, treeId: string, reason: string): Promise<void> {
    const { tree } = await this.trees.read(account, treeId);
    if (tree.ownerId === account.id) throw noSuchTree();
    await this.reports.file(
      account,
      { kind: 'shared_tree', id: tree.id, title: tree.title, ownerId: tree.ownerId },
      reason,
    );
  }

  private async change(
    account: Account,
    treeId: string,
    change: (readerIds: string[]) => string[],
  ): Promise<TreeReaders> {
    const changed = await this.store.update(treeId, (tree) => {
      if (tree.ownerId !== account.id) throw noSuchTree();
      const readerIds = change(tree.readerIds);
      // Who reads a tree is not drawn on it, so the time of its last change stays.
      return readerIds === tree.readerIds ? tree : { ...tree, readerIds };
    });
    if (!changed) throw noSuchTree();
    return this.named(changed);
  }

  /** The people a tree is shared with, by the handles they go by now, in the order they were added. */
  private async named(tree: StoredTree): Promise<TreeReaders> {
    const handles = await this.accounts.handlesOf(tree.readerIds);
    return {
      items: tree.readerIds.flatMap((id) => {
        const handle = handles.get(id);
        return handle ? { handle } : [];
      }),
    };
  }
}
