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
  type SharedTreeList,
  type TreeInvitation,
  type TreeInvited,
  type TreeReaders,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import { hasBlocked, type Account } from '../accounts/account-store.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { confirmedEmail, type Identity } from '../accounts/token-verifier.js';
import { loadEnv } from '../config.js';
import { Limits } from '../limits/limits.js';
import { Mailer } from '../mail/mailer.js';
import { ReportsService } from '../moderation/reports.service.js';
import { invitationMail } from './invitation-mail.js';
import {
  inviteExpiry,
  openInvites,
  TreeStore,
  without,
  type StoredInvite,
  type StoredTree,
} from './tree-store.js';
import { noSuchTree, TreesService } from './trees.service.js';

/**
 * How many trees shared with an account are listed, and how many it is
 * invited to. Anybody can share one, so there must be an end.
 */
const SHARED_TREES = 50;

/** The invitation this person can still answer: not lapsed, and not turned down before. */
const unanswered = (tree: StoredTree, email: string | null): StoredInvite | undefined =>
  openInvites(tree).find((invite) => invite.email === email && !invite.declined);

/**
 * Sharing a tree with other people, for reading only. By handle it is shared
 * at once. A tree keeps the ids of the accounts it is shared with, not their
 * handles, so somebody who changes their handle keeps what was shared with them.
 *
 * By email address it takes an invitation, which whoever confirms that the
 * address is theirs may accept. The address is never looked up, and the owner
 * never told that it has an account: that comes out only when the person
 * accepts, because the owner then sees their handle.
 */
@Injectable()
export class SharingService {
  private readonly siteUrl = loadEnv().SITE_URL;

  constructor(
    private readonly trees: TreesService,
    private readonly store: TreeStore,
    private readonly accounts: AccountsService,
    private readonly reports: ReportsService,
    private readonly mailer: Mailer,
    private readonly limits: Limits,
  ) {}

  /** Who a tree is shared with. Only its owner may ask. */
  async readers(account: Account, treeId: string): Promise<TreeReaders> {
    return this.named(await this.trees.owned(account, treeId));
  }

  /** Shares a tree with whoever goes by a handle. Sharing it with them again changes nothing. */
  async share(account: Account, treeId: string, handle: string): Promise<TreeReaders> {
    await this.shareable(account, treeId);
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
    return this.change(account, treeId, (tree) => {
      if (tree.readerIds.includes(reader.id)) return tree;
      this.requireRoom(tree);
      return {
        ...tree,
        readerIds: [...tree.readerIds, reader.id],
        unseenBy: [...tree.unseenBy, reader.id],
      };
    });
  }

  /**
   * Invites whoever an email address belongs to, and writes to them when this
   * server can. The answer is the same whether or not the address has an account.
   */
  async invite(
    account: Account,
    identity: Identity,
    treeId: string,
    email: string,
  ): Promise<TreeInvited> {
    await this.shareable(account, treeId);
    if (email === identity.email) {
      throw new UnprocessableEntityException('That is your own address');
    }
    await this.limits.take('inviteAgain', `${account.id} ${email}`);
    const invite: StoredInvite = {
      id: uuidv7(),
      email,
      invitedAt: new Date().toISOString(),
      seen: false,
      declined: false,
    };
    const readers = await this.change(account, treeId, (tree) => {
      if (tree.invites.some((open) => open.email === email)) {
        throw new UnprocessableEntityException('That address already has an invitation to this tree');
      }
      this.requireRoom(tree);
      return { ...tree, invites: [...tree.invites, invite] };
    });
    // The address is there whenever email can be sent; see `loadEnv`.
    const emailed =
      readers.address !== null &&
      (await this.mailer.send(invitationMail(invite, account.handle, readers.address)));
    return { ...readers, emailed };
  }

  /** Takes an invitation back. Taking back one that is not there, or was accepted, changes nothing. */
  async uninvite(account: Account, treeId: string, inviteId: string): Promise<TreeReaders> {
    return this.change(account, treeId, (tree) =>
      tree.invites.some((invite) => invite.id === inviteId)
        ? { ...tree, invites: tree.invites.filter((invite) => invite.id !== inviteId) }
        : tree,
    );
  }

  /** Stops sharing a tree with somebody. Taking off a person it is not shared with changes nothing. */
  async unshare(account: Account, treeId: string, handle: string): Promise<TreeReaders> {
    const tree = await this.trees.owned(account, treeId);
    const reader = await this.accounts.findByHandle(handle);
    if (!reader) return this.named(tree);
    return this.change(account, treeId, (tree) =>
      tree.readerIds.includes(reader.id) ? without(tree, reader.id) : tree,
    );
  }

  /**
   * The trees others share with this account, most recently changed first, and
   * the invitations to its confirmed address that wait for an answer.
   */
  async sharedWith(account: Account, identity: Identity): Promise<SharedTreeList> {
    const email = confirmedEmail(identity);
    const [shared, inviting] = await Promise.all([
      this.store.listSharedWith(account.id, SHARED_TREES),
      email ? this.store.listInviting(email, SHARED_TREES) : [],
    ]);
    const owners = await this.accounts.sharersFor(
      account,
      [...shared, ...inviting].map((tree) => tree.ownerId),
    );
    const invitations = inviting.flatMap((tree): TreeInvitation[] => {
      const ownerHandle = owners.get(tree.ownerId);
      const invite = unanswered(tree, email);
      if (!ownerHandle || !invite || tree.takenDown) return [];
      // Somebody who reads the tree already, by their handle, has nothing to accept.
      if (tree.readerIds.includes(account.id)) return [];
      return [
        {
          id: tree.id,
          title: tree.title,
          ownerHandle,
          expiresAt: inviteExpiry(invite),
          isNew: !invite.seen,
        },
      ];
    });
    return {
      items: shared
        .flatMap((tree) => {
          const ownerHandle = owners.get(tree.ownerId);
          if (!ownerHandle || tree.takenDown) return [];
          return this.toShared(tree, ownerHandle, account);
        })
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)),
      // The one that lapses last is the newest.
      invitations: invitations.sort((a, b) => (a.expiresAt < b.expiresAt ? 1 : -1)),
    };
  }

  /** Accepts the invitation to a tree. From then on its owner sees this account's handle. */
  async accept(account: Account, identity: Identity, treeId: string): Promise<SharedTree> {
    const email = confirmedEmail(identity);
    if (!email) {
      throw new ForbiddenException('Confirm your email address before accepting an invitation');
    }
    const found = await this.store.find(treeId);
    // Also nobody when one of the two blocked the other: they cannot share with each other.
    const ownerHandle =
      found && (await this.accounts.sharersFor(account, [found.ownerId])).get(found.ownerId);
    if (!ownerHandle) throw noSuchTree();
    const tree = await this.store.update(treeId, (stored) => {
      if (stored.takenDown) throw noSuchTree();
      const invite = unanswered(stored, email);
      const reads = stored.readerIds.includes(account.id);
      // Accepted already, perhaps on another device.
      if (!invite && reads) return stored;
      if (!invite || stored.ownerId === account.id) throw noSuchTree();
      return {
        ...stored,
        // There is room: an invitation has held a place all along.
        readerIds: reads ? stored.readerIds : [...stored.readerIds, account.id],
        invites: stored.invites.filter((other) => other.id !== invite.id),
      };
    });
    if (!tree) throw noSuchTree();
    return this.toShared(tree, ownerHandle, account);
  }

  /**
   * Takes a tree somebody shared off this account's list, or turns down the
   * invitation to it. Only its owner can put it back.
   */
  async leave(account: Account, identity: Identity, treeId: string): Promise<void> {
    const email = confirmedEmail(identity);
    const left = await this.store.update(treeId, (tree) => {
      const invite = unanswered(tree, email);
      if (!invite && !tree.readerIds.includes(account.id)) throw noSuchTree();
      return {
        ...without(tree, account.id),
        invites: tree.invites.map((other) =>
          other.id === invite?.id ? { ...other, seen: true, declined: true } : other,
        ),
      };
    });
    if (!left) throw noSuchTree();
  }

  /**
   * Remembers that this account has been told about these trees and
   * invitations. Says nothing about one that is not there for it.
   */
  async seen(account: Account, identity: Identity, treeIds: readonly string[]): Promise<void> {
    const email = confirmedEmail(identity);
    await Promise.all(
      [...new Set(treeIds)].map((treeId) =>
        this.store.update(treeId, (tree) => {
          const invite = tree.invites.find((other) => other.email === email && !other.seen);
          if (!invite && !tree.unseenBy.includes(account.id)) return tree;
          return {
            ...tree,
            unseenBy: tree.unseenBy.filter((id) => id !== account.id),
            invites: tree.invites.map((other) =>
              other.id === invite?.id ? { ...other, seen: true } : other,
            ),
          };
        }),
      ),
    );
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

  /** Refuses unless this is the account's own tree and the account may share. */
  private async shareable(account: Account, treeId: string): Promise<void> {
    const tree = await this.trees.owned(account, treeId);
    if (tree.takenDown) {
      throw new ForbiddenException('A moderator took this tree down, so it cannot be shared');
    }
    // Sharing shows one person's writing to another, so it asks what proposing changes asks.
    if (!account.emailVerified) {
      throw new ForbiddenException('Confirm your email address before sharing a tree');
    }
  }

  private requireRoom(tree: StoredTree): void {
    if (tree.readerIds.length + tree.invites.length < TREE_LIMITS.readers) return;
    throw new UnprocessableEntityException(
      `A tree can be shared with ${TREE_LIMITS.readers} people, counting those you invited. ` +
        'Take someone off to add another',
    );
  }

  /**
   * Changes who the account's own tree is shared with. `change` is handed the
   * tree without the invitations that have lapsed, which go for good with it.
   */
  private async change(
    account: Account,
    treeId: string,
    change: (tree: StoredTree) => StoredTree,
  ): Promise<TreeReaders> {
    // Who reads a tree is not drawn on it, so the time of its last change stays.
    const changed = await this.store.update(treeId, (tree) => {
      if (tree.ownerId !== account.id) throw noSuchTree();
      const invites = openInvites(tree);
      return change(invites.length === tree.invites.length ? tree : { ...tree, invites });
    });
    if (!changed) throw noSuchTree();
    return this.named(changed);
  }

  /**
   * The people a tree is shared with, by the handles they go by now, in the
   * order they were added, and the addresses invited to it.
   */
  private async named(tree: StoredTree): Promise<TreeReaders> {
    const handles = await this.accounts.handlesOf(tree.readerIds);
    return {
      items: tree.readerIds.flatMap((id) => {
        const handle = handles.get(id);
        return handle ? { handle } : [];
      }),
      invited: openInvites(tree).map((invite) => ({
        id: invite.id,
        email: invite.email,
        expiresAt: inviteExpiry(invite),
      })),
      address: this.siteUrl ? `${this.siteUrl}/y/${tree.id}` : null,
    };
  }

  private toShared(tree: StoredTree, ownerHandle: string, reader: Account): SharedTree {
    return {
      id: tree.id,
      title: tree.title,
      ownerHandle,
      storylineCount: storylineCount({
        branches: this.trees.live(tree.slugs),
        written: tree.storylines.map(({ nodes, ...rest }) => ({ ...rest, nodeCount: nodes.length })),
      }),
      updatedAt: tree.updatedAt,
      isNew: tree.unseenBy.includes(reader.id),
    };
  }
}
