import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  TREE_LIMITS,
  type PersonalTree,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { CommunityStore, publicationId } from '../community/community-store.js';
import { GraphService } from '../graph/graph.service.js';
import { TreeStore, type StoredNodeText, type StoredTree } from './tree-store.js';
import { toBranch } from './written.js';

/** A tree the caller may not see is answered exactly like one that does not exist. */
export const noSuchTree = () => new NotFoundException('No such tree');

/** Storylines on a tree: the pinned ones that still exist, and the written ones. */
const full = (toDo: string) =>
  new UnprocessableEntityException(
    `This tree is full: it holds ${TREE_LIMITS.branches} storylines. Take one off to ${toDo}`,
  );

/**
 * Personal trees: up to three per account, each holding public storylines
 * its owner pinned and storylines they wrote. Only the owner can change one.
 * They and the accounts they share it with can read it.
 */
@Injectable()
export class TreesService {
  constructor(
    private readonly store: TreeStore,
    private readonly graph: GraphService,
    private readonly accounts: AccountsService,
    private readonly community: CommunityStore,
  ) {}

  async list(account: Account): Promise<PersonalTreeSummary[]> {
    const trees = await this.store.listByOwner(account.id);
    return trees.map((tree) => this.summary(tree, account));
  }

  async create(account: Account, title: string): Promise<PersonalTreeSummary> {
    const now = new Date().toISOString();
    const tree = await this.store.create(
      {
        id: uuidv7(),
        ownerId: account.id,
        title,
        slugs: [],
        storylines: [],
        readerIds: [],
        unseenBy: [],
        invites: [],
        takenDown: null,
        createdAt: now,
        updatedAt: now,
      },
      TREE_LIMITS.trees,
    );
    if (!tree) {
      throw new UnprocessableEntityException(
        `You already have ${TREE_LIMITS.trees} trees, which is the most an account can keep. Delete one to make another`,
      );
    }
    return this.summary(tree, account);
  }

  /** One tree with everything its scene draws, for its owner or somebody it is shared with. */
  async get(account: Account, id: string): Promise<PersonalTree> {
    const { tree, sharedBy } = await this.read(account, id);
    const summary = this.summary(tree, account);
    return {
      ...summary,
      tree: this.graph.personalTree(summary.branches, tree.storylines.map(toBranch), {
        id: tree.id,
        title: tree.title,
        updatedAt: tree.updatedAt,
        sharedBy,
        published: false,
      }),
    };
  }

  /**
   * The tree as it is kept, when this account may read it, and the handle of
   * its owner when that is somebody else.
   */
  async read(account: Account, id: string): Promise<{ tree: StoredTree; sharedBy: string | null }> {
    const tree = await this.store.find(id);
    if (!tree) throw noSuchTree();
    if (tree.ownerId === account.id) return { tree, sharedBy: null };
    if (tree.takenDown || !tree.readerIds.includes(account.id)) throw noSuchTree();
    // Whose tree it is must always be said, so one whose owner cannot be shown is not shown either.
    const sharedBy = (await this.accounts.authorsFor(account, [tree.ownerId])).get(tree.ownerId);
    if (!sharedBy) throw noSuchTree();
    return { tree, sharedBy };
  }

  /** The tree as it is kept, when it is this account's own. */
  async owned(account: Account, id: string): Promise<StoredTree> {
    const tree = await this.store.find(id);
    if (!tree || tree.ownerId !== account.id) throw noSuchTree();
    return tree;
  }

  async rename(account: Account, id: string, title: string): Promise<PersonalTreeSummary> {
    // The time of the last change is left alone: the scene redraws when it moves, and a new name moves no thread.
    return this.change(account, id, (tree) => ({ ...tree, title }));
  }

  /**
   * Deletes a tree with everything written on it, for everyone it was shared
   * with too, and with it the copy on the community tab.
   */
  async delete(account: Account, id: string): Promise<void> {
    await this.owned(account, id);
    await this.community.delete(publicationId(id));
    await this.store.delete(id);
  }

  /** Pins a public storyline. Pinning one that is already there changes nothing. */
  async pin(account: Account, id: string, slug: string): Promise<PersonalTreeSummary> {
    const [storyline] = this.graph.pinnable([slug]);
    if (!storyline) throw new NotFoundException('No such storyline');
    return this.change(account, id, (tree) => {
      // Storylines withdrawn since they were pinned stop counting against the limit here.
      const slugs = this.live(tree.slugs);
      if (slugs.includes(slug)) return tree;
      if (slugs.length + tree.storylines.length >= TREE_LIMITS.branches) throw full('pin another');
      return { ...tree, slugs: [...slugs, slug], updatedAt: new Date().toISOString() };
    });
  }

  /** Takes a storyline off a tree. Taking off one that is not there changes nothing. */
  async unpin(account: Account, id: string, slug: string): Promise<PersonalTreeSummary> {
    return this.change(account, id, (tree) => {
      if (!tree.slugs.includes(slug)) return tree;
      return {
        ...tree,
        slugs: this.live(tree.slugs).filter((pinned) => pinned !== slug),
        updatedAt: new Date().toISOString(),
      };
    });
  }

  /** Refuses to go on when a tree has no room for one more storyline. */
  requireRoom(tree: StoredTree): void {
    if (this.live(tree.slugs).length + tree.storylines.length >= TREE_LIMITS.branches) {
      throw full('write another');
    }
  }

  /** Changes a tree of the account's own in one step. `text` is stored with it; see `TreeStore.update`. */
  async change(
    account: Account,
    id: string,
    change: (tree: StoredTree) => StoredTree,
    text?: StoredNodeText,
  ): Promise<PersonalTreeSummary> {
    const changed = await this.store.update(
      id,
      (tree) => {
        if (tree.ownerId !== account.id) throw noSuchTree();
        return change(tree);
      },
      text,
    );
    if (!changed) throw noSuchTree();
    return this.summary(changed, account);
  }

  /** The pinned slugs that still name a storyline on the site. */
  live(slugs: readonly string[]): string[] {
    return this.graph.pinnable(slugs).map((storyline) => storyline.slug);
  }

  private summary(tree: StoredTree, reader: Account): PersonalTreeSummary {
    return {
      id: tree.id,
      title: tree.title,
      branches: this.live(tree.slugs).slice(0, TREE_LIMITS.branches),
      written: tree.storylines.map(({ nodes, ...storyline }) => ({
        ...storyline,
        nodeCount: nodes.length,
      })),
      // Who else reads a tree is its owner's business.
      readerCount: tree.ownerId === reader.id ? tree.readerIds.length : null,
      takenDown: tree.takenDown,
      createdAt: tree.createdAt,
      updatedAt: tree.updatedAt,
    };
  }
}
