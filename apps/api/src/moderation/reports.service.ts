import { Injectable, Logger } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
import { ReportNotices } from './report-notices.js';
import { copyMark, ReportStore, type SubjectRef } from './report-store.js';
import { Subjects } from './subjects.js';

/** Takes in what people report. Deciding about it is `ModerationService`. */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger('Reports');

  constructor(
    private readonly store: ReportStore,
    private readonly subjects: Subjects,
    private readonly notices: ReportNotices,
  ) {}

  /**
   * Keeps a report for a moderator to decide about, with a copy of what the
   * thing says at this moment: its owner can change or delete it before a
   * moderator looks, and the copy is then what shows what was reported.
   * Whoever calls this has made sure that the reporter can see what they report.
   */
  async file(
    reporter: Account,
    { kind, id, title, ownerId }: SubjectRef & { title: string; ownerId: string },
    reason: string,
  ): Promise<void> {
    const createdAt = new Date().toISOString();
    // None when its owner deleted it this very moment. The report still stands.
    const now = await this.subjects.of(kind).look(id);
    const copy = now && { title: now.title, takenAt: createdAt, blocks: now.blocks };
    await this.store.put(
      {
        id: uuidv7(),
        kind,
        subjectId: id,
        title,
        ownerId,
        reporterId: reporter.id,
        reason,
        status: 'open',
        copyMark: copy && copyMark(copy),
        createdAt,
      },
      copy,
    );
    this.logger.warn(`Something was reported (${kind} ${id}). Decide about it at /moderation`);
    this.notices.reported();
  }
}
