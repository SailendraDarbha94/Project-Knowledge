import { Injectable, Logger } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
import { ReportStore, type SubjectRef } from './report-store.js';

/** Takes in what people report. Deciding about it is `ModerationService`. */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger('Reports');

  constructor(private readonly store: ReportStore) {}

  /**
   * Keeps a report for a moderator to decide about. Whoever calls this has
   * made sure that the reporter can see what they report.
   */
  async file(
    reporter: Account,
    { kind, id, title, ownerId }: SubjectRef & { title: string; ownerId: string },
    reason: string,
  ): Promise<void> {
    await this.store.put({
      id: uuidv7(),
      kind,
      subjectId: id,
      title,
      ownerId,
      reporterId: reporter.id,
      reason,
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    // Moderators are not sent anything, so the log at least says there is something to read.
    this.logger.warn(`Something was reported (${kind} ${id}). Decide about it at /moderation`);
  }
}
