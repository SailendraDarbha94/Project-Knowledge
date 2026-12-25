import {
  TREE_LIMITS,
  type Restriction,
  type WrittenPoint,
  type WrittenStatus,
} from '@yggdrasil/shared';

/** What the scene draws of a written entry. Its text is kept apart; see `StoredNodeText`. */
export interface StoredNode {
  id: string;
  headline: string;
  occurredOn: string;
  occurredUntil: string | null;
  /** Ids of the entries that led to it: public ones, or written ones on the same tree. */
  causes: string[];
}

/** A storyline its owner wrote on the tree. */
export interface StoredStoryline {
  id: string;
  title: string;
  color: string;
  status: WrittenStatus;
  /** Never empty, and in no particular order: a written storyline runs in the order of its dates. */
  nodes: StoredNode[];
}

/**
 * An invitation to read the tree, for whoever confirms that an email address
 * is theirs. It is kept against the address and nothing else, so that nobody
 * has to be told whether the address has an account.
 */
export interface StoredInvite {
  id: string;
  /** In lower case. A tree holds one invitation per address. */
  email: string;
  invitedAt: string;
  /** The person has been told about it. */
  seen: boolean;
  /**
   * The person said no. It is kept until it lapses, and its owner sees no
   * difference: they are not told, and cannot ask again in the meantime.
   */
  declined: boolean;
}

/** A personal tree as it is kept: whose it is, who may read it, and what is on it. */
export interface StoredTree {
  id: string;
  /** The owner's account id, not the sign-in provider's. */
  ownerId: string;
  title: string;
  /** Slugs of the pinned public storylines, in the order they were pinned. */
  slugs: string[];
  /** The storylines written on it, oldest first. */
  storylines: StoredStoryline[];
  /** Account ids of the people it is shared with, in the order they were added. */
  readerIds: string[];
  /** Those of `readerIds` who have not been told yet that it is shared with them. */
  unseenBy: string[];
  /** Invitations nobody has accepted, oldest first. Lapsed ones may be among them; see `openInvites`. */
  invites: StoredInvite[];
  /**
   * Set when a moderator took the tree down: nobody but its owner is shown
   * it, though it still knows who it was shared with.
   */
  takenDown: Restriction | null;
  createdAt: string;
  updatedAt: string;
}

const INVITE_MS = TREE_LIMITS.inviteDays * 24 * 60 * 60 * 1000;

/** When an invitation lapses. */
export const inviteExpiry = (invite: StoredInvite): string =>
  new Date(Date.parse(invite.invitedAt) + INVITE_MS).toISOString();

/**
 * The invitations that have not lapsed. Nothing runs on a timer here, so a
 * lapsed one is ignored from its last day on, and removed when who the tree
 * is shared with next changes.
 */
export const openInvites = (tree: StoredTree, now = Date.now()): StoredInvite[] =>
  tree.invites.filter((invite) => Date.parse(invite.invitedAt) + INVITE_MS > now);

/** The tree as it is once somebody no longer reads it. */
export const without = (tree: StoredTree, readerId: string): StoredTree => ({
  ...tree,
  readerIds: tree.readerIds.filter((id) => id !== readerId),
  unseenBy: tree.unseenBy.filter((id) => id !== readerId),
});

/**
 * The part of a written entry that is read only when it is opened. Kept apart
 * from the tree so that drawing a tree stays one read of a small document,
 * however much is written on it.
 */
export interface StoredNodeText {
  /** The entry's id. */
  id: string;
  points: WrittenPoint[];
  /** What the owner says about each cause, by the cause's entry id. A cause without a note is left out. */
  causeNotes: { nodeId: string; note: string }[];
  updatedAt: string;
}

/**
 * Where personal trees are kept. They belong to one account each and change
 * whenever their owner touches them, so they live in their own collection
 * and are read directly, never put in the content the API holds in memory.
 */
export abstract class TreeStore {
  /** The account's trees, oldest first. */
  abstract listByOwner(ownerId: string): Promise<StoredTree[]>;

  /** Trees shared with the account, at most `limit` of them, in no particular order. */
  abstract listSharedWith(readerId: string, limit: number): Promise<StoredTree[]>;

  /**
   * Trees with an invitation for an email address, at most `limit` of them, in
   * no particular order. The invitation may have lapsed or been declined.
   */
  abstract listInviting(email: string, limit: number): Promise<StoredTree[]>;

  abstract find(id: string): Promise<StoredTree | null>;

  /** A written entry's text. Null when the tree has no such entry. */
  abstract findNodeText(treeId: string, nodeId: string): Promise<StoredNodeText | null>;

  /** The text of every entry written on a tree, in no particular order. */
  abstract listNodeTexts(treeId: string): Promise<StoredNodeText[]>;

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
   * untouched leaves the tree as it is.
   *
   * `text`, when given, is stored in the same step. An entry that the change
   * takes off the tree loses its text in it too, so none is left behind.
   */
  abstract update(
    id: string,
    change: (tree: StoredTree) => StoredTree,
    text?: StoredNodeText,
  ): Promise<StoredTree | null>;

  /** Removes a tree and everything written on it. Removing one that is not there is not an error. */
  abstract delete(id: string): Promise<void>;

  /** Removes every tree the account owns, as `delete` does, for when the account itself is deleted. */
  abstract deleteAllOf(ownerId: string): Promise<void>;

  /** Takes the account off every tree shared with it, for when the account itself is deleted. */
  abstract removeReader(readerId: string): Promise<void>;

  /** Removes every invitation for an email address, for when the account it belongs to is deleted. */
  abstract removeInvites(email: string): Promise<void>;
}

const nodeIds = (tree: StoredTree) =>
  tree.storylines.flatMap((storyline) => storyline.nodes.map((node) => node.id));

/** The entries that were on the tree before a change and are not after it. */
export function removedNodeIds(before: StoredTree, after: StoredTree): string[] {
  const left = new Set(nodeIds(after));
  return nodeIds(before).filter((id) => !left.has(id));
}

/** Keeps personal trees in this process. They are gone on restart. */
export class MemoryTreeStore extends TreeStore {
  private readonly byId = new Map<string, StoredTree>();
  /** Entry texts, by tree id and then entry id. */
  private readonly texts = new Map<string, Map<string, StoredNodeText>>();

  async listByOwner(ownerId: string): Promise<StoredTree[]> {
    return [...this.byId.values()]
      .filter((tree) => tree.ownerId === ownerId)
      .sort(oldestFirst)
      .map((tree) => structuredClone(tree));
  }

  async listSharedWith(readerId: string, limit: number): Promise<StoredTree[]> {
    return [...this.byId.values()]
      .filter((tree) => tree.readerIds.includes(readerId))
      .slice(0, limit)
      .map((tree) => structuredClone(tree));
  }

  async listInviting(email: string, limit: number): Promise<StoredTree[]> {
    return [...this.byId.values()]
      .filter((tree) => tree.invites.some((invite) => invite.email === email))
      .slice(0, limit)
      .map((tree) => structuredClone(tree));
  }

  async find(id: string): Promise<StoredTree | null> {
    const tree = this.byId.get(id);
    return tree ? structuredClone(tree) : null;
  }

  async findNodeText(treeId: string, nodeId: string): Promise<StoredNodeText | null> {
    const text = this.texts.get(treeId)?.get(nodeId);
    return text ? structuredClone(text) : null;
  }

  async listNodeTexts(treeId: string): Promise<StoredNodeText[]> {
    return structuredClone([...(this.texts.get(treeId)?.values() ?? [])]);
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
    text?: StoredNodeText,
  ): Promise<StoredTree | null> {
    const tree = this.byId.get(id);
    if (!tree) return null;
    const changed = change(structuredClone(tree));
    this.byId.set(id, structuredClone(changed));

    const texts = this.texts.get(id) ?? new Map<string, StoredNodeText>();
    for (const gone of removedNodeIds(tree, changed)) texts.delete(gone);
    if (text) texts.set(text.id, structuredClone(text));
    this.texts.set(id, texts);
    return structuredClone(changed);
  }

  async delete(id: string): Promise<void> {
    this.byId.delete(id);
    this.texts.delete(id);
  }

  async deleteAllOf(ownerId: string): Promise<void> {
    for (const tree of await this.listByOwner(ownerId)) await this.delete(tree.id);
  }

  async removeReader(readerId: string): Promise<void> {
    for (const tree of this.byId.values()) {
      tree.readerIds = tree.readerIds.filter((id) => id !== readerId);
      tree.unseenBy = tree.unseenBy.filter((id) => id !== readerId);
    }
  }

  async removeInvites(email: string): Promise<void> {
    for (const tree of this.byId.values()) {
      tree.invites = tree.invites.filter((invite) => invite.email !== email);
    }
  }
}

/** By when they were made; the id, which also runs with time, settles two made in the same instant. */
export const oldestFirst = (a: StoredTree, b: StoredTree) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
