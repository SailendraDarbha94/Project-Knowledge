import type { CommunitySort, RealmSlug, Restriction, WrittenStoryline } from '@yggdrasil/shared';
import { v5 as uuidv5 } from 'uuid';
import type { StoredNodeText, StoredStoryline } from '../trees/tree-store.js';

/** The namespace of the ids of published copies. */
const PUBLICATIONS = 'c4a0a0de-52f5-4c0c-8f0e-9b7d2f6f1a35';

/**
 * The id of a tree's published copy. Worked out from the tree's own, so a
 * tree has one copy at most and nothing has to be kept on the tree. It does
 * not lead back to the tree, whose id is only its readers' business.
 */
export const publicationId = (treeId: string) => uuidv5(treeId, PUBLICATIONS);

/** A published copy of a personal tree, without what is written on it: enough to list it. */
export interface StoredPublication {
  id: string;
  /** The account id of whoever published it. */
  authorId: string;
  title: string;
  about: string;
  realm: RealmSlug | null;
  /** The public storylines pinned to it. They are not copied, so they stay live. */
  slugs: string[];
  /** The storylines written on it, oldest first. Their entries are kept apart; see `StoredCopy`. */
  written: WrittenStoryline[];
  /** Set while a moderator has it taken down: nobody may read it, and its owner cannot publish over it. */
  takenDown: Restriction | null;
  /** Its owner took it back, and what hangs off it is being deleted. */
  withdrawing: boolean;
  likeCount: number;
  commentCount: number;
  /** When it first appeared. Publishing again keeps it, so that does not bring a tree back to the top. */
  publishedAt: string;
  /** When the copy was last replaced. */
  updatedAt: string;
}

/** What is written on a published tree, as it was at that moment. */
export interface StoredCopy {
  storylines: StoredStoryline[];
  texts: StoredNodeText[];
}

export interface StoredComment {
  id: string;
  publicationId: string;
  authorId: string;
  text: string;
  /** Set while a moderator has it taken down: it is kept, but shown to nobody. */
  takenDown: Restriction | null;
  createdAt: string;
}

/** Where a page of published trees ended: the value it was sorted by, and the id. */
export type PublicationCursor = [value: string | number, id: string];

/** Where a page of comments ended. */
export type CommentCursor = [createdAt: string, id: string];

/** Whether anybody may read it. */
export const isPublic = (publication: StoredPublication) =>
  publication.takenDown === null && !publication.withdrawing;

/** What a publication is sorted by. */
export const sortValue = (publication: StoredPublication, sort: CommunitySort) =>
  sort === 'likes' ? publication.likeCount : publication.publishedAt;

/**
 * Where published trees are kept, with their likes and comments. Read
 * directly, never put in the content the API holds in memory: they change
 * with every click.
 */
export abstract class CommunityStore {
  /**
   * Stores a published copy, in place of an earlier one with the same id.
   * That one's likes, comments and first date are kept. Resolves to null,
   * and stores nothing, when the earlier one is no longer public.
   */
  abstract publish(
    publication: StoredPublication,
    copy: StoredCopy,
  ): Promise<StoredPublication | null>;

  abstract find(id: string): Promise<StoredPublication | null>;

  /** What the scene draws of the storylines written on a published tree. */
  abstract findStorylines(id: string): Promise<StoredStoryline[]>;

  /** The text of the entries of one written storyline. */
  abstract findTexts(id: string, storylineId: string): Promise<StoredNodeText[]>;

  /** Public ones only, the newest or the most liked first; the id settles a tie. */
  abstract list(query: {
    sort: CommunitySort;
    realm: RealmSlug | null;
    after: PublicationCursor | null;
    limit: number;
  }): Promise<StoredPublication[]>;

  /**
   * Removes a published tree with its likes and comments. Can stop halfway,
   * and asking again finishes it. Removing one that is not there is not an error.
   */
  abstract delete(id: string): Promise<void>;

  /** Hides a tree from everybody, or with null shows it again. Nothing happens when there is no such tree. */
  abstract setTakenDown(id: string, takenDown: Restriction | null): Promise<void>;

  abstract hasLiked(id: string, accountId: string): Promise<boolean>;

  /** Likes a public tree or takes the like back, and counts it once. Null when there is no such tree. */
  abstract setLike(id: string, accountId: string, liked: boolean): Promise<StoredPublication | null>;

  /** Adds a comment to a public tree. False when there is no such tree. */
  abstract addComment(comment: StoredComment): Promise<boolean>;

  abstract findComment(id: string): Promise<StoredComment | null>;

  /** The comments on a tree that were not taken down, newest first. */
  abstract listComments(
    publicationId: string,
    after: CommentCursor | null,
    limit: number,
  ): Promise<StoredComment[]>;

  /** An account's own comments on a tree that were taken down, newest first. */
  abstract listTakenDownComments(
    publicationId: string,
    accountId: string,
    limit: number,
  ): Promise<StoredComment[]>;

  /** Hides a comment, or with null shows it again. Nothing happens when there is no such comment. */
  abstract setCommentTakenDown(id: string, takenDown: Restriction | null): Promise<void>;

  /** Removes a comment. Removing one that is not there is not an error. */
  abstract deleteComment(id: string): Promise<void>;

  /**
   * Removes everything an account published, liked and wrote here, for when
   * the account itself is deleted.
   */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

/** Highest first. */
const descending = <T extends string | number>(a: T, b: T) => (a < b ? 1 : a > b ? -1 : 0);

/** Keeps published trees in this process. They are gone on restart. */
export class MemoryCommunityStore extends CommunityStore {
  private readonly publications = new Map<string, StoredPublication>();
  private readonly copies = new Map<string, StoredCopy>();
  /** Who likes each tree. */
  private readonly likes = new Map<string, Set<string>>();
  private readonly comments = new Map<string, StoredComment>();

  async publish(
    publication: StoredPublication,
    copy: StoredCopy,
  ): Promise<StoredPublication | null> {
    const earlier = this.publications.get(publication.id);
    if (earlier && !isPublic(earlier)) return null;
    const stored = replacing(earlier ?? null, publication);
    this.publications.set(stored.id, structuredClone(stored));
    this.copies.set(stored.id, structuredClone(copy));
    return stored;
  }

  async find(id: string): Promise<StoredPublication | null> {
    const publication = this.publications.get(id);
    return publication ? structuredClone(publication) : null;
  }

  async findStorylines(id: string): Promise<StoredStoryline[]> {
    return structuredClone(this.copies.get(id)?.storylines ?? []);
  }

  async findTexts(id: string, storylineId: string): Promise<StoredNodeText[]> {
    const copy = this.copies.get(id);
    const storyline = copy?.storylines.find((candidate) => candidate.id === storylineId);
    if (!copy || !storyline) return [];
    const entries = new Set(storyline.nodes.map((node) => node.id));
    return structuredClone(copy.texts.filter((text) => entries.has(text.id)));
  }

  async list({
    sort,
    realm,
    after,
    limit,
  }: Parameters<CommunityStore['list']>[0]): Promise<StoredPublication[]> {
    return [...this.publications.values()]
      .filter((found) => isPublic(found) && (realm === null || found.realm === realm))
      .sort(
        (a, b) => descending(sortValue(a, sort), sortValue(b, sort)) || descending(a.id, b.id),
      )
      .filter(
        (found) =>
          !after ||
          (descending(after[0], sortValue(found, sort)) || descending(after[1], found.id)) < 0,
      )
      .slice(0, limit)
      .map((found) => structuredClone(found));
  }

  async delete(id: string): Promise<void> {
    this.publications.delete(id);
    this.copies.delete(id);
    this.likes.delete(id);
    for (const comment of this.comments.values()) {
      if (comment.publicationId === id) this.comments.delete(comment.id);
    }
  }

  async setTakenDown(id: string, takenDown: Restriction | null): Promise<void> {
    const publication = this.publications.get(id);
    if (publication) publication.takenDown = takenDown;
  }

  async hasLiked(id: string, accountId: string): Promise<boolean> {
    return this.likes.get(id)?.has(accountId) ?? false;
  }

  async setLike(id: string, accountId: string, liked: boolean): Promise<StoredPublication | null> {
    const publication = this.publications.get(id);
    if (!publication || !isPublic(publication)) return null;
    this.like(publication, accountId, liked);
    return structuredClone(publication);
  }

  async addComment(comment: StoredComment): Promise<boolean> {
    const publication = this.publications.get(comment.publicationId);
    if (!publication || !isPublic(publication)) return false;
    this.comments.set(comment.id, structuredClone(comment));
    publication.commentCount++;
    return true;
  }

  async findComment(id: string): Promise<StoredComment | null> {
    const comment = this.comments.get(id);
    return comment ? structuredClone(comment) : null;
  }

  async listComments(
    publicationId: string,
    after: CommentCursor | null,
    limit: number,
  ): Promise<StoredComment[]> {
    return [...this.comments.values()]
      .filter((comment) => comment.publicationId === publicationId && !comment.takenDown)
      .sort((a, b) => descending(a.createdAt, b.createdAt) || descending(a.id, b.id))
      .filter(
        (comment) =>
          !after ||
          (descending(after[0], comment.createdAt) || descending(after[1], comment.id)) < 0,
      )
      .slice(0, limit)
      .map((comment) => structuredClone(comment));
  }

  async listTakenDownComments(
    publicationId: string,
    accountId: string,
    limit: number,
  ): Promise<StoredComment[]> {
    return [...this.comments.values()]
      .filter(
        (comment) =>
          comment.publicationId === publicationId &&
          comment.authorId === accountId &&
          comment.takenDown !== null,
      )
      .sort((a, b) => descending(a.createdAt, b.createdAt))
      .slice(0, limit)
      .map((comment) => structuredClone(comment));
  }

  async setCommentTakenDown(id: string, takenDown: Restriction | null): Promise<void> {
    const comment = this.comments.get(id);
    if (!comment) return;
    if (comment.takenDown && !takenDown) this.count(comment, 1);
    if (!comment.takenDown && takenDown) this.count(comment, -1);
    comment.takenDown = takenDown;
  }

  async deleteComment(id: string): Promise<void> {
    const comment = this.comments.get(id);
    if (!comment) return;
    if (!comment.takenDown) this.count(comment, -1);
    this.comments.delete(id);
  }

  async deleteAllOf(accountId: string): Promise<void> {
    for (const publication of [...this.publications.values()]) {
      if (publication.authorId === accountId) await this.delete(publication.id);
      else this.like(publication, accountId, false);
    }
    for (const comment of [...this.comments.values()]) {
      if (comment.authorId === accountId) await this.deleteComment(comment.id);
    }
  }

  private like(publication: StoredPublication, accountId: string, liked: boolean): void {
    const by = this.likes.get(publication.id) ?? new Set<string>();
    if (by.has(accountId) === liked) return;
    if (liked) by.add(accountId);
    else by.delete(accountId);
    this.likes.set(publication.id, by);
    publication.likeCount = by.size;
  }

  private count(comment: StoredComment, by: 1 | -1): void {
    const publication = this.publications.get(comment.publicationId);
    if (publication) publication.commentCount += by;
  }
}

/** A new copy, with what people already gave the one it replaces. */
export function replacing(
  earlier: StoredPublication | null,
  publication: StoredPublication,
): StoredPublication {
  if (!earlier) return publication;
  const { likeCount, commentCount, publishedAt } = earlier;
  return { ...publication, likeCount, commentCount, publishedAt };
}
