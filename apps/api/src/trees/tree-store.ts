/** A personal tree as it is kept: who owns it, what it is called and what is pinned to it. */
export interface StoredTree {
  id: string;
  /** The owner's account id, not the sign-in provider's. */
  ownerId: string;
  title: string;
  /** Slugs of the pinned public storylines, in the order they were pinned. */
  slugs: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Where personal trees are kept. They belong to one account each and change
 * whenever their owner pins something, so they live in their own collection
 * and are read directly, never put in the content the API holds in memory.
 */
export abstract class TreeStore {
  /** The account's trees, oldest first. */
  abstract listByOwner(ownerId: string): Promise<StoredTree[]>;

  abstract find(id: string): Promise<StoredTree | null>;

  /**
   * Stores a new tree, unless its owner already has `limit` of them: then it
   * resolves to null. Counting and storing are one step, so requests sent
   * together cannot take an account over the limit.
   */
  abstract create(tree: StoredTree, limit: number): Promise<StoredTree | null>;

  /**
   * Changes a tree in one step: reads it, hands it to `change`, and stores
   * what comes back. Resolves to null when there is no such tree. `change`
   * may throw to refuse, and then nothing is stored; handing the tree back
   * untouched stores nothing either.
   */
  abstract update(
    id: string,
    change: (tree: StoredTree) => StoredTree,
  ): Promise<StoredTree | null>;

  /** Removes a tree. Removing one that is not there is not an error. */
  abstract delete(id: string): Promise<void>;

  /** Removes every tree the account owns, for when the account itself is deleted. */
  abstract deleteAllOf(ownerId: string): Promise<void>;
}

/** Keeps personal trees in this process. They are gone on restart. */
export class MemoryTreeStore extends TreeStore {
  private readonly byId = new Map<string, StoredTree>();

  async listByOwner(ownerId: string): Promise<StoredTree[]> {
    return [...this.byId.values()]
      .filter((tree) => tree.ownerId === ownerId)
      .sort(oldestFirst)
      .map((tree) => structuredClone(tree));
  }

  async find(id: string): Promise<StoredTree | null> {
    const tree = this.byId.get(id);
    return tree ? structuredClone(tree) : null;
  }

  async create(tree: StoredTree, limit: number): Promise<StoredTree | null> {
    if (this.byId.has(tree.id)) throw new Error(`Tree ${tree.id} already exists`);
    let owned = 0;
    for (const existing of this.byId.values()) if (existing.ownerId === tree.ownerId) owned++;
    if (owned >= limit) return null;
    this.byId.set(tree.id, structuredClone(tree));
    return structuredClone(tree);
  }

  async update(
    id: string,
    change: (tree: StoredTree) => StoredTree,
  ): Promise<StoredTree | null> {
    const tree = this.byId.get(id);
    if (!tree) return null;
    const changed = change(structuredClone(tree));
    this.byId.set(id, structuredClone(changed));
    return structuredClone(changed);
  }

  async delete(id: string): Promise<void> {
    this.byId.delete(id);
  }

  async deleteAllOf(ownerId: string): Promise<void> {
    for (const tree of this.byId.values()) if (tree.ownerId === ownerId) this.byId.delete(tree.id);
  }
}

/** By when they were made; the id, which also runs with time, settles two made in the same instant. */
export const oldestFirst = (a: StoredTree, b: StoredTree) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
