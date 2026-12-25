import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Restriction } from '@yggdrasil/shared';
import { SubjectHandler, Subjects, type SubjectView } from '../moderation/subjects.js';
import { TreeStore } from './tree-store.js';
import { toBlocks } from './written.js';

/** A personal tree, to a moderator who decides about one that a reader reported. */
@Injectable()
export class SharedTreeSubject extends SubjectHandler implements OnModuleInit {
  readonly kind = 'shared_tree';

  constructor(
    private readonly trees: TreeStore,
    private readonly subjects: Subjects,
  ) {
    super();
  }

  onModuleInit(): void {
    this.subjects.add(this);
  }

  async look(id: string): Promise<SubjectView | null> {
    const tree = await this.trees.find(id);
    if (!tree) return null;
    const texts = await this.trees.listNodeTexts(id);
    return {
      title: tree.title,
      ownerId: tree.ownerId,
      takenDown: tree.takenDown,
      // New words for an entry leave the tree's own time alone, so theirs count too.
      changedAt: texts.reduce(
        (latest, { updatedAt }) => (updatedAt > latest ? updatedAt : latest),
        tree.updatedAt,
      ),
      blocks: toBlocks(tree.storylines, texts),
    };
  }

  async takeDown(id: string, takenDown: Restriction): Promise<void> {
    await this.trees.update(id, (tree) => ({ ...tree, takenDown }));
  }

  async putBack(id: string): Promise<void> {
    await this.trees.update(id, (tree) => ({ ...tree, takenDown: null }));
  }
}
