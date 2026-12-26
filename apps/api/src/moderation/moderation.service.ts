import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  AccountDecision,
  Decision,
  DecisionList,
  ModeratedAccount,
  ModerationQueue,
  ReportCopy,
  ReportedSubject,
  ReviewedReport,
  SubjectDecision,
  SubjectReview,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import { AccountStore, type Account } from '../accounts/account-store.js';
import { AccountsService } from '../accounts/accounts.service.js';
import {
  copyMark,
  ReportStore,
  type StoredDecision,
  type StoredReport,
  type SubjectRef,
} from './report-store.js';
import { Subjects } from './subjects.js';

/** How many reports are read to fill the queue. The rest come up as these are decided. */
const QUEUE_REPORTS = 100;
const DECISIONS_PER_PAGE = 30;
/** How many reports that were already decided about are listed with a thing. */
const CLOSED_LISTED = 20;
/** How many reports one decision closes. Firestore changes at most 500 documents in one step. */
const CLOSED_AT_ONCE = 400;

const nothingReported = () => new NotFoundException('Nothing like that was reported');

/**
 * Deciding about what people report. Every decision is recorded with who made
 * it and why. The change itself comes first and the record second: if the
 * second fails, the report is still open, and deciding again finishes it.
 */
@Injectable()
export class ModerationService {
  constructor(
    private readonly store: ReportStore,
    private readonly subjects: Subjects,
    private readonly accountStore: AccountStore,
    private readonly accounts: AccountsService,
  ) {}

  /** What waits for a decision. Several reports of one thing are one item. */
  async queue(): Promise<ModerationQueue> {
    const open = await this.store.listOpen(QUEUE_REPORTS + 1);
    const reports = open.slice(0, QUEUE_REPORTS);
    const bySubject = new Map<string, StoredReport[]>();
    for (const report of reports) {
      bySubject.set(report.subjectId, [...(bySubject.get(report.subjectId) ?? []), report]);
    }
    const people = await this.people(reports.flatMap((r) => [r.ownerId, r.reporterId]));
    return {
      items: [...bySubject.values()].map((about) => reported(about, about, people)),
      more: open.length > QUEUE_REPORTS,
    };
  }

  /**
   * One reported thing with everything written on it. Only what somebody
   * reported can be read this way: people's trees are private, and being a
   * moderator does not open the others.
   */
  async review({ kind, id }: SubjectRef): Promise<SubjectReview> {
    const reports = await this.about({ kind, id });
    const ownerId = reports[0].ownerId;
    const [current, decisions] = await Promise.all([
      this.subjects.of(kind).look(id),
      this.store.listDecisionsAbout(ownerId),
    ]);
    const people = await this.people([
      ownerId,
      ...reports.map((report) => report.reporterId),
      ...decisions.map((decision) => decision.moderatorId),
    ]);
    // What it says now, to tell each report whether its copy says anything else.
    const now = current && copyMark(current);
    const listed = (status: StoredReport['status']): ReviewedReport[] =>
      reports
        .filter((report) => report.status === status)
        .map((report) => ({
          ...toReport(report, people),
          copy: !report.copyMark ? 'none' : report.copyMark === now ? 'same' : 'changed',
        }));
    return {
      ...reported(reports, [], people),
      reports: listed('open'),
      closed: listed('closed').reverse().slice(0, CLOSED_LISTED),
      current: current && {
        title: current.title,
        takenDown: current.takenDown,
        changedAt: current.changedAt,
        blocks: current.blocks,
      },
      decisions: decisions.map((decision) => named(decision, people)),
    };
  }

  /**
   * What a thing said when one of the reports of it was made. As with the
   * thing itself, only what somebody reported can be read this way.
   */
  async copy(reportId: string): Promise<ReportCopy> {
    const copy = await this.store.copyOf(reportId);
    if (!copy) throw new NotFoundException('No copy was kept with that report');
    return copy;
  }

  /** Decides about something that was reported, which closes every open report of it. */
  async decide(
    moderator: Account,
    { kind, id }: SubjectRef,
    { action, reason }: SubjectDecision,
  ): Promise<void> {
    const reports = await this.about({ kind, id });
    const open = reports.filter((report) => report.status === 'open');
    const handler = this.subjects.of(kind);
    const current = await handler.look(id);
    const now = new Date().toISOString();

    if (action === 'dismiss') {
      if (open.length === 0) throw new ConflictException('No report of this is open any more');
    } else if (!current) {
      throw new ConflictException('Its owner deleted it. Dismiss the reports instead');
    } else if (action === 'take_down') {
      await handler.takeDown(id, { since: now, reason });
    } else {
      if (!current.takenDown) throw new ConflictException('This is not taken down');
      await handler.putBack(id);
    }

    const { ownerId, title } = reports.at(-1)!;
    await this.store.decide(
      {
        id: uuidv7(),
        action,
        reason,
        moderatorId: moderator.id,
        accountId: ownerId,
        subject: { kind, id, title: current?.title ?? title },
        createdAt: now,
      },
      open.slice(0, CLOSED_AT_ONCE).map((report) => report.id),
    );
  }

  /** Suspends an account, or lets it go on. Reports about its things stay open. */
  async decideAccount(
    moderator: Account,
    accountId: string,
    { action, reason }: AccountDecision,
  ): Promise<void> {
    const [account] = await this.accountStore.findByIds([accountId]);
    if (!account) throw new NotFoundException('No such account');
    if (action === 'suspend' && this.accounts.isModerator(account)) {
      throw new UnprocessableEntityException('A moderator cannot be suspended');
    }
    if (action === 'reinstate' && !account.suspension) {
      throw new ConflictException('This account is not suspended');
    }
    const now = new Date().toISOString();
    await this.accountStore.setSuspension(
      account.firebaseUid,
      action === 'suspend' ? { since: now, reason } : null,
    );
    await this.store.decide(
      {
        id: uuidv7(),
        action,
        reason,
        moderatorId: moderator.id,
        accountId,
        subject: null,
        createdAt: now,
      },
      [],
    );
  }

  /** What was decided, newest first. */
  async decisions(before?: string): Promise<DecisionList> {
    const found = await this.store.listDecisions(DECISIONS_PER_PAGE + 1, before);
    const page = found.slice(0, DECISIONS_PER_PAGE);
    const people = await this.people(page.flatMap((d) => [d.accountId, d.moderatorId]));
    return {
      items: page.map((decision) => named(decision, people)),
      nextBefore: found.length > DECISIONS_PER_PAGE ? page.at(-1)!.createdAt : null,
    };
  }

  /** Every report of a thing, oldest first. There is always at least one. */
  private async about({ kind, id }: SubjectRef): Promise<StoredReport[]> {
    const reports = (await this.store.listAbout(id)).filter((report) => report.kind === kind);
    if (reports.length === 0) throw nothingReported();
    return reports;
  }

  private async people(ids: readonly (string | null)[]): Promise<Map<string, ModeratedAccount>> {
    const known = ids.filter((id): id is string => id !== null);
    const accounts = await this.accountStore.findByIds([...new Set(known)]);
    return new Map(
      accounts.map(({ id, handle, suspension }) => [id, { id, handle, suspension }]),
    );
  }
}

/** A thing by the last report of it, with the reports that are to be listed. */
function reported(
  all: readonly StoredReport[],
  listed: readonly StoredReport[],
  people: ReadonlyMap<string, ModeratedAccount>,
): ReportedSubject {
  const last = all.at(-1)!;
  return {
    kind: last.kind,
    id: last.subjectId,
    title: last.title,
    owner: people.get(last.ownerId) ?? null,
    reports: listed.map((report) => toReport(report, people)),
  };
}

function toReport(report: StoredReport, people: ReadonlyMap<string, ModeratedAccount>) {
  return {
    id: report.id,
    reporter: people.get(report.reporterId)?.handle ?? null,
    reason: report.reason,
    createdAt: report.createdAt,
  };
}

function named(
  decision: StoredDecision,
  people: ReadonlyMap<string, ModeratedAccount>,
): Decision {
  return {
    id: decision.id,
    action: decision.action,
    reason: decision.reason,
    moderator:
      (decision.moderatorId !== null && people.get(decision.moderatorId)?.handle) || null,
    account: people.get(decision.accountId) ?? null,
    subject: decision.subject,
    createdAt: decision.createdAt,
  };
}
