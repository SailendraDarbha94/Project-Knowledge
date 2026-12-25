import { Injectable } from '@nestjs/common';
import type { Restriction, SubjectBlock, SubjectKind } from '@yggdrasil/shared';

/** Something that was reported, as it stands now. */
export interface SubjectView {
  title: string;
  ownerId: string;
  takenDown: Restriction | null;
  /** When any of it last changed, words included, to tell whether that was after a report. */
  changedAt: string;
  /** What is written on it, for the moderator to read. */
  blocks: SubjectBlock[];
}

/**
 * What a feature offers so that a kind of thing people make in it can be
 * reported and taken down. It adds itself to `Subjects` when the API starts.
 *
 * Taking something down hides it from everybody but its owner. It is never
 * deleted, so that a decision can be undone. Both changes may be asked for
 * again after they were made, and then do no harm; and both do nothing when
 * the thing is gone.
 */
export abstract class SubjectHandler {
  abstract readonly kind: SubjectKind;

  /** The thing as it stands. Null when there is none any more. */
  abstract look(id: string): Promise<SubjectView | null>;

  abstract takeDown(id: string, takenDown: Restriction): Promise<void>;

  abstract putBack(id: string): Promise<void>;
}

/** The kinds of thing that can be reported, and who answers for each. */
@Injectable()
export class Subjects {
  private readonly handlers = new Map<SubjectKind, SubjectHandler>();

  add(handler: SubjectHandler): void {
    this.handlers.set(handler.kind, handler);
  }

  of(kind: SubjectKind): SubjectHandler {
    const handler = this.handlers.get(kind);
    if (!handler) throw new Error(`Nothing answers for reports of kind "${kind}"`);
    return handler;
  }
}
