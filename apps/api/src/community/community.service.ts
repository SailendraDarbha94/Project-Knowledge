import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  COMMUNITY_LIMITS,
  type BranchDetail,
  type Comment,
  type CommentPage,
  type CommunityCard,
  type CommunityLike,
  type CommunityPage,
  type CommunityQuery,
  type CommunityTree,
  type NodeDetail,
  type Publication,
  type PublishTree,
  type TakenDownComments,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { GraphService } from '../graph/graph.service.js';
import { ReportsService } from '../moderation/reports.service.js';
import { readEntry, readStoryline, type WrittenSource } from '../trees/reading.js';
import { TreeStore, type StoredNodeText } from '../trees/tree-store.js';
import { TreesService } from '../trees/trees.service.js';
import { toBranch } from '../trees/written.js';
import {
  CommunityStore,
  isPublic,
  publicationId,
  sortValue,
  type CommentCursor,
  type PublicationCursor,
  type StoredComment,
  type StoredPublication,
} from './community-store.js';
import { commentTitle } from './community.subjects.js';

const noSuchTree = () => new NotFoundException('No such tree');
const ownThing = () =>
  new UnprocessableEntityException('This is your own. Delete it if it should not be here');
const noSuchComment = () => new NotFoundException('No such comment');
const takenDown = () =>
  new ForbiddenException('A moderator took this tree down, so it cannot be published');

/** How many of somebody's own comments that were taken down on one tree are listed to them. */
const TAKEN_DOWN_COMMENTS = 20;

const publicationCursorSchema = z.tuple([z.union([z.iso.datetime(), z.number().int()]), z.uuid()]);
const commentCursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

const encodeCursor = (cursor: PublicationCursor | CommentCursor): string =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');

function decodeCursor<T>(schema: z.ZodType<T>, cursor: string | undefined): T | null {
  if (cursor === undefined) return null;
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

/** One page of rows, asked for with one row more than it holds, and where it ended. */
function pageOf<T>(rows: T[], cursorOf: (last: T) => PublicationCursor | CommentCursor) {
  const page = rows.slice(0, COMMUNITY_LIMITS.page);
  return {
    page,
    nextCursor: rows.length > page.length ? encodeCursor(cursorOf(page.at(-1)!)) : null,
  };
}

/**
 * The community tab: copies of personal trees their owners made public, with
 * likes and comments. Reading is open to everybody and says the same to each,
 * so it can be cached; anything a person does here needs a confirmed email
 * address, as proposing a change does.
 */
@Injectable()
export class CommunityService {
  constructor(
    private readonly store: CommunityStore,
    private readonly trees: TreesService,
    private readonly treeStore: TreeStore,
    private readonly graph: GraphService,
    private readonly accounts: AccountsService,
    private readonly reports: ReportsService,
  ) {}

  // Reading, for anybody.

  async list(query: CommunityQuery): Promise<CommunityPage> {
    const after = decodeCursor(publicationCursorSchema, query.cursor);
    // A cursor from the other order sorts by another kind of value.
    if (after && (typeof after[0] === 'number') !== (query.sort === 'likes')) {
      throw new BadRequestException('Invalid cursor');
    }
    const { page, nextCursor } = pageOf(
      await this.store.list({
        sort: query.sort,
        realm: query.realm ?? null,
        after,
        limit: COMMUNITY_LIMITS.page + 1,
      }),
      (last) => [sortValue(last, query.sort), last.id],
    );
    const handles = await this.accounts.authorsFor(
      null,
      page.map((publication) => publication.authorId),
    );
    return {
      items: page.flatMap((publication) => {
        const handle = handles.get(publication.authorId);
        return handle ? this.card(publication, handle) : [];
      }),
      nextCursor,
    };
  }

  async get(id: string): Promise<CommunityTree> {
    const { publication, authorHandle } = await this.readable(id);
    const storylines = await this.store.findStorylines(id);
    return {
      card: this.card(publication, authorHandle),
      written: publication.written,
      tree: this.graph.personalTree(this.trees.live(publication.slugs), storylines.map(toBranch), {
        id,
        title: publication.title,
        updatedAt: publication.updatedAt,
        sharedBy: authorHandle,
        published: true,
      }),
    };
  }

  async getStoryline(id: string, storylineId: string): Promise<BranchDetail> {
    return readStoryline(await this.source(id), storylineId);
  }

  async getEntry(id: string, nodeId: string): Promise<NodeDetail> {
    return readEntry(await this.source(id), this.graph, nodeId);
  }

  async comments(id: string, cursor: string | undefined): Promise<CommentPage> {
    const after = decodeCursor(commentCursorSchema, cursor);
    await this.readable(id);
    const { page, nextCursor } = pageOf(
      await this.store.listComments(id, after, COMMUNITY_LIMITS.page + 1),
      (last) => [last.createdAt, last.id],
    );
    const handles = await this.accounts.authorsFor(
      null,
      page.map((comment) => comment.authorId),
    );
    return {
      items: page.flatMap((comment) => {
        const handle = handles.get(comment.authorId);
        return handle ? toComment(comment, handle) : [];
      }),
      nextCursor,
    };
  }

  // Publishing one's own tree.

  /** The public copy of the account's own tree, if there is one. */
  async publication(account: Account, treeId: string): Promise<Publication> {
    await this.trees.owned(account, treeId);
    const publication = await this.store.find(publicationId(treeId));
    if (!publication || publication.withdrawing) return { card: null, takenDown: null };
    return {
      card: this.card(publication, account.handle),
      takenDown: publication.takenDown,
    };
  }

  /** Publishes a copy of the tree as it is now, in place of an earlier one. */
  async publish(account: Account, treeId: string, body: PublishTree): Promise<Publication> {
    this.requireConfirmed(account, 'publishing a tree');
    const tree = await this.trees.owned(account, treeId);
    if (tree.takenDown) throw takenDown();
    const slugs = this.trees.live(tree.slugs);
    if (slugs.length + tree.storylines.length === 0) {
      throw new UnprocessableEntityException(
        'There is nothing on this tree yet. Put a storyline on it first',
      );
    }
    const id = publicationId(treeId);
    // A withdrawal that stopped halfway is finished first, or its old likes would come back.
    if ((await this.store.find(id))?.withdrawing) await this.store.delete(id);

    const now = new Date().toISOString();
    const published = await this.store.publish(
      {
        id,
        authorId: account.id,
        title: tree.title,
        about: body.about,
        realm: body.realm,
        slugs,
        written: tree.storylines.map(({ nodes, ...storyline }) => ({
          ...storyline,
          nodeCount: nodes.length,
        })),
        takenDown: null,
        withdrawing: false,
        likeCount: 0,
        commentCount: 0,
        publishedAt: now,
        updatedAt: now,
      },
      { storylines: tree.storylines, texts: await this.treeStore.listNodeTexts(treeId) },
    );
    if (!published) throw takenDown();
    return { card: this.card(published, account.handle), takenDown: null };
  }

  /** Takes the public copy back, with its likes and comments. The tree itself stays as it is. */
  async withdraw(account: Account, treeId: string): Promise<void> {
    await this.trees.owned(account, treeId);
    const publication = await this.store.find(publicationId(treeId));
    if (!publication) return;
    // Else withdrawing and publishing again would undo a moderator's decision.
    if (publication.takenDown) {
      throw new ForbiddenException(
        'A moderator took this tree down, so there is nothing to withdraw',
      );
    }
    await this.store.delete(publication.id);
  }

  // What a signed-in reader does with a published tree.

  async like(account: Account, id: string): Promise<CommunityLike> {
    const { publication } = await this.readable(id);
    return {
      liked: await this.store.hasLiked(id, account.id),
      likeCount: publication.likeCount,
    };
  }

  async setLike(account: Account, id: string, liked: boolean): Promise<CommunityLike> {
    if (liked) {
      this.requireConfirmed(account, 'liking a tree');
      await this.requireWelcome(account, (await this.readable(id)).publication);
    }
    const publication = await this.store.setLike(id, account.id, liked);
    if (!publication) throw noSuchTree();
    return { liked, likeCount: publication.likeCount };
  }

  async addComment(account: Account, id: string, text: string): Promise<Comment> {
    this.requireConfirmed(account, 'commenting');
    await this.requireWelcome(account, (await this.readable(id)).publication);
    const comment: StoredComment = {
      id: uuidv7(),
      publicationId: id,
      authorId: account.id,
      text,
      takenDown: null,
      createdAt: new Date().toISOString(),
    };
    if (!(await this.store.addComment(comment))) throw noSuchTree();
    return toComment(comment, account.handle);
  }

  /** The account's own comments on a tree that a moderator took down, and why. */
  async takenDownComments(account: Account, id: string): Promise<TakenDownComments> {
    await this.readable(id);
    const comments = await this.store.listTakenDownComments(id, account.id, TAKEN_DOWN_COMMENTS);
    return {
      items: comments.flatMap(({ takenDown: why, ...comment }) =>
        why ? { ...toComment(comment, account.handle), takenDown: why } : [],
      ),
    };
  }

  /** Deletes a comment: one's own, or any on a tree one published. */
  async deleteComment(account: Account, id: string, commentId: string): Promise<void> {
    const { publication, comment } = await this.commentOn(id, commentId);
    if (comment.authorId !== account.id && publication.authorId !== account.id) {
      throw new ForbiddenException('Only its writer and the owner of the tree can delete a comment');
    }
    await this.store.deleteComment(commentId);
  }

  // Reports, for a moderator to decide about. Nobody is told that they were reported.

  async reportTree(account: Account, id: string, reason: string): Promise<void> {
    const { title, authorId: ownerId } = (await this.readable(id)).publication;
    if (ownerId === account.id) throw ownThing();
    await this.reports.file(account, { kind: 'community_tree', id, title, ownerId }, reason);
  }

  async reportComment(
    account: Account,
    id: string,
    commentId: string,
    reason: string,
  ): Promise<void> {
    const { publication, comment } = await this.commentOn(id, commentId);
    if (comment.authorId === account.id) throw ownThing();
    await this.reports.file(
      account,
      {
        kind: 'community_comment',
        id: commentId,
        title: commentTitle(publication.title),
        ownerId: comment.authorId,
      },
      reason,
    );
  }

  /** A public tree with its author's handle. One whose author is gone or suspended is not shown. */
  async readable(id: string): Promise<{ publication: StoredPublication; authorHandle: string }> {
    const publication = await this.store.find(id);
    if (!publication || !isPublic(publication)) throw noSuchTree();
    const authorHandle = (await this.accounts.authorsFor(null, [publication.authorId])).get(
      publication.authorId,
    );
    if (!authorHandle) throw noSuchTree();
    return { publication, authorHandle };
  }

  /** A comment that can be read, and the tree it is on. */
  async commentOn(
    id: string,
    commentId: string,
  ): Promise<{ publication: StoredPublication; comment: StoredComment }> {
    const { publication } = await this.readable(id);
    const comment = await this.store.findComment(commentId);
    if (!comment || comment.publicationId !== id || comment.takenDown) throw noSuchComment();
    return { publication, comment };
  }

  private async source(id: string): Promise<WrittenSource> {
    const { publication } = await this.readable(id);
    const storylines = await this.store.findStorylines(id);
    // Texts are kept by storyline, and an entry's causes are often in one with it.
    const read = new Map<string, Promise<StoredNodeText[]>>();
    return {
      storylines,
      updatedAt: publication.updatedAt,
      textOf: async (nodeId) => {
        const on = storylines.find((storyline) =>
          storyline.nodes.some((node) => node.id === nodeId),
        );
        if (!on) return null;
        const texts = read.get(on.id) ?? this.store.findTexts(id, on.id);
        read.set(on.id, texts);
        return (await texts).find((text) => text.id === nodeId) ?? null;
      },
    };
  }

  private requireConfirmed(account: Account, doing: string): void {
    if (!account.emailVerified) {
      throw new ForbiddenException(`Confirm your email address before ${doing}`);
    }
  }

  /** Somebody the author has blocked can read what is public, and do nothing with it. */
  private async requireWelcome(account: Account, publication: StoredPublication): Promise<void> {
    if (publication.authorId === account.id) return;
    if (await this.accounts.isBlockedBy(account, publication.authorId)) {
      throw new ForbiddenException('The author of this tree does not let you do that');
    }
  }

  private card(publication: StoredPublication, authorHandle: string): CommunityCard {
    const pinned = this.graph.pinnable(publication.slugs);
    return {
      id: publication.id,
      title: publication.title,
      about: publication.about,
      realm: publication.realm,
      authorHandle,
      storylines: [
        ...pinned.map(({ title, color }) => ({ title, color, written: false })),
        ...publication.written.map(({ title, color }) => ({ title, color, written: true })),
      ],
      likeCount: publication.likeCount,
      commentCount: publication.commentCount,
      publishedAt: publication.publishedAt,
      updatedAt: publication.updatedAt,
    };
  }
}

const toComment = (
  { id, text, createdAt }: Omit<StoredComment, 'takenDown'>,
  authorHandle: string,
): Comment => ({
  id,
  authorHandle,
  text,
  createdAt,
});
