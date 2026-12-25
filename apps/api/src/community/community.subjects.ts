import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Restriction } from '@yggdrasil/shared';
import { SubjectHandler, Subjects, type SubjectView } from '../moderation/subjects.js';
import { toBlocks } from '../trees/written.js';
import { CommunityStore } from './community-store.js';

/** What a comment is called where it is listed among other things that were reported. */
export const commentTitle = (treeTitle: string) => `Comment on “${treeTitle}”`;

/** A published tree, to a moderator who decides about one that a reader reported. */
@Injectable()
export class CommunityTreeSubject extends SubjectHandler implements OnModuleInit {
  readonly kind = 'community_tree';

  constructor(
    private readonly store: CommunityStore,
    private readonly subjects: Subjects,
  ) {
    super();
  }

  onModuleInit(): void {
    this.subjects.add(this);
  }

  async look(id: string): Promise<SubjectView | null> {
    const publication = await this.store.find(id);
    if (!publication || publication.withdrawing) return null;
    const storylines = await this.store.findStorylines(id);
    const texts = await Promise.all(storylines.map((one) => this.store.findTexts(id, one.id)));
    const about = { text: publication.about, date: null, sourceUrl: null };
    return {
      title: publication.title,
      ownerId: publication.authorId,
      takenDown: publication.takenDown,
      changedAt: publication.updatedAt,
      blocks: [
        ...(publication.about
          ? [{ part: null, heading: 'What its author says about it', date: null, lines: [about] }]
          : []),
        ...toBlocks(storylines, texts.flat()),
      ],
    };
  }

  takeDown(id: string, takenDown: Restriction): Promise<void> {
    return this.store.setTakenDown(id, takenDown);
  }

  putBack(id: string): Promise<void> {
    return this.store.setTakenDown(id, null);
  }
}

/** A comment on a published tree, to a moderator. */
@Injectable()
export class CommunityCommentSubject extends SubjectHandler implements OnModuleInit {
  readonly kind = 'community_comment';

  constructor(
    private readonly store: CommunityStore,
    private readonly subjects: Subjects,
  ) {
    super();
  }

  onModuleInit(): void {
    this.subjects.add(this);
  }

  async look(id: string): Promise<SubjectView | null> {
    const comment = await this.store.findComment(id);
    const publication = comment && (await this.store.find(comment.publicationId));
    if (!publication || publication.withdrawing) return null;
    return {
      title: commentTitle(publication.title),
      ownerId: comment.authorId,
      takenDown: comment.takenDown,
      // A comment is never changed after it was written.
      changedAt: comment.createdAt,
      blocks: [
        {
          part: null,
          heading: null,
          date: comment.createdAt.slice(0, 10),
          lines: [{ text: comment.text, date: null, sourceUrl: null }],
        },
      ],
    };
  }

  takeDown(id: string, takenDown: Restriction): Promise<void> {
    return this.store.setCommentTakenDown(id, takenDown);
  }

  putBack(id: string): Promise<void> {
    return this.store.setCommentTakenDown(id, null);
  }
}
