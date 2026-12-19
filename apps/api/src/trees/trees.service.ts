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
import { GraphService } from '../graph/graph.service.js';
import { TreeStore, type StoredTree } from './tree-store.js';

/** Somebody else's tree is answered exactly like one that does not exist. */
const noSuchTree = () => new NotFoundException('No such tree');

/**
 * Personal trees: up to three per account, each holding public storylines
 * its owner pinned. Only the owner can read or change one. Everything on a
 * tree is public content already, so nothing here needs review.
 */
@Injectable()
export class TreesService {
  constructor(
    private readonly store: TreeStore,
    private readonly graph: GraphService,
  ) {}

  async list(account: Account): Promise<PersonalTreeSummary[]> {
    const trees = await this.store.listByOwner(account.id);
    return trees.map((tree) => this.summary(tree));
  }

  async create(account: Account, title: string): Promise<PersonalTreeSummary> {
    const now = new Date().toISOString();
    const tree = await this.store.create(
      { id: uuidv7(), ownerId: account.id, title, slugs: [], createdAt: now, updatedAt: now },
      TREE_LIMITS.trees,
    );
    if (!tree) {
      throw new UnprocessableEntityException(
        `You already have ${TREE_LIMITS.trees} trees, which is the most an account can keep. Delete one to make another`,
      );
    }
    return this.summary(tree);
  }

  /** One tree with everything its scene draws. */
  async get(account: Account, id: string): Promise<PersonalTree> {
    const tree = await this.store.find(id);
    if (!tree || tree.ownerId !== account.id) throw noSuchTree();
    const summary = this.summary(tree);
    return {
      ...summary,
      tree: this.graph.personalTree(summary.branches, {
        id: tree.id,
        title: tree.title,
        updatedAt: tree.updatedAt,
      }),
    };
  }

  async rename(account: Account, id: string, title: string): Promise<PersonalTreeSummary> {
    // The time of the last change is left alone: the scene redraws when it moves, and a new name moves no thread.
    return this.change(account, id, (tree) => ({ ...tree, title }));
  }

  async delete(account: Account, id: string): Promise<void> {
    const tree = await this.store.find(id);
    if (!tree || tree.ownerId !== account.id) throw noSuchTree();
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
      if (slugs.length >= TREE_LIMITS.branches) {
        throw new UnprocessableEntityException(
          `This tree is full: it holds ${TREE_LIMITS.branches} storylines. Take one off to pin another`,
        );
      }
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

  private async change(
    account: Account,
    id: string,
    change: (tree: StoredTree) => StoredTree,
  ): Promise<PersonalTreeSummary> {
    const changed = await this.store.update(id, (tree) => {
      if (tree.ownerId !== account.id) throw noSuchTree();
      return change(tree);
    });
    if (!changed) throw noSuchTree();
    return this.summary(changed);
  }

  /** The pinned slugs that still name a storyline on the site. */
  private live(slugs: readonly string[]): string[] {
    return this.graph.pinnable(slugs).map((storyline) => storyline.slug);
  }

  private summary(tree: StoredTree): PersonalTreeSummary {
    return {
      id: tree.id,
      title: tree.title,
      branches: this.live(tree.slugs).slice(0, TREE_LIMITS.branches),
      createdAt: tree.createdAt,
      updatedAt: tree.updatedAt,
    };
  }
}
