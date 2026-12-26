import { createHash } from 'node:crypto';
import type {
  AccountAction,
  ReportCopy,
  SubjectAction,
  SubjectBlock,
  SubjectKind,
} from '@yggdrasil/shared';

/** What a report or a decision is about. */
export interface SubjectRef {
  kind: SubjectKind;
  id: string;
}

/** Somebody's report of something another person put before them, as it is kept. */
export interface StoredReport {
  id: string;
  kind: SubjectKind;
  subjectId: string;
  /** What it was called when it was reported. */
  title: string;
  /** The account ids of its owner and of whoever reported it. */
  ownerId: string;
  reporterId: string;
  reason: string;
  /** Open until a moderator decides about what it reports. */
  status: 'open' | 'closed';
  /**
   * The `copyMark` of what the thing said when it was reported, which is kept
   * beside the report. Null when no copy was kept: the thing was gone that
   * instant, or the report is older than the copies are.
   */
  copyMark: string | null;
  createdAt: string;
}

/**
 * A mark that two states of a thing share only when they read the same, to
 * tell whether something was changed after it was reported.
 */
export const copyMark = (thing: { title: string; blocks: readonly SubjectBlock[] }): string =>
  createHash('sha256')
    .update(JSON.stringify([thing.title, thing.blocks]))
    .digest('hex');

/** What a moderator decided, as it is kept. Never changed: undoing a decision is another one. */
export interface StoredDecision {
  id: string;
  action: SubjectAction | AccountAction;
  reason: string;
  /**
   * The account id of the moderator. Null for what no moderator decided: a
   * suspension that came back with a person who had deleted the account.
   */
  moderatorId: string | null;
  /** The account id of whoever it concerns. */
  accountId: string;
  /** What it was about. Null for a decision about the account itself. */
  subject: (SubjectRef & { title: string }) | null;
  createdAt: string;
}

/** Where reports are kept, and what was decided about them. */
export abstract class ReportStore {
  /**
   * Stores a report, with the copy of what it is about. An account has one
   * per subject: reporting something again replaces what it said before, and
   * the copy that went with it, so nobody can pile them up.
   */
  abstract put(report: StoredReport, copy: ReportCopy | null): Promise<void>;

  /** The copy kept with a report. Null when there is no such report, or none was kept. */
  abstract copyOf(reportId: string): Promise<ReportCopy | null>;

  /** Reports nobody has decided about, the longest waiting first. */
  abstract listOpen(limit: number): Promise<StoredReport[]>;

  /** Every report of one subject, oldest first. */
  abstract listAbout(subjectId: string): Promise<StoredReport[]>;

  /** Records a decision and closes the reports it answers, in one step. */
  abstract decide(decision: StoredDecision, closes: readonly string[]): Promise<void>;

  /** Decisions, newest first, or the ones made before a moment. */
  abstract listDecisions(limit: number, before?: string): Promise<StoredDecision[]>;

  /** What was decided about an account and everything of its, newest first. */
  abstract listDecisionsAbout(accountId: string): Promise<StoredDecision[]>;

  /**
   * Removes the reports an account made, those about its things, the copies
   * kept with both, and what was decided about it, for when the account is
   * deleted.
   */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

export const oldestFirst = (a: { id: string; createdAt: string }, b: typeof a) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;

/** Keeps reports and decisions in this process. They are gone on restart. */
export class MemoryReportStore extends ReportStore {
  readonly reports = new Map<string, StoredReport>();
  readonly decisions = new Map<string, StoredDecision>();
  /** By the id of the report each was taken for. */
  readonly copies = new Map<string, ReportCopy>();

  async put(report: StoredReport, copy: ReportCopy | null): Promise<void> {
    for (const [id, other] of this.reports) {
      if (other.subjectId === report.subjectId && other.reporterId === report.reporterId) {
        this.drop(id);
      }
    }
    this.reports.set(report.id, structuredClone(report));
    if (copy) this.copies.set(report.id, structuredClone(copy));
  }

  async copyOf(reportId: string): Promise<ReportCopy | null> {
    const copy = this.copies.get(reportId);
    return copy ? structuredClone(copy) : null;
  }

  async listOpen(limit: number): Promise<StoredReport[]> {
    return this.found(this.reports, (report) => report.status === 'open').slice(0, limit);
  }

  async listAbout(subjectId: string): Promise<StoredReport[]> {
    return this.found(this.reports, (report) => report.subjectId === subjectId);
  }

  async decide(decision: StoredDecision, closes: readonly string[]): Promise<void> {
    this.decisions.set(decision.id, structuredClone(decision));
    for (const id of closes) {
      const report = this.reports.get(id);
      if (report) report.status = 'closed';
    }
  }

  async listDecisions(limit: number, before?: string): Promise<StoredDecision[]> {
    return this.found(this.decisions, ({ createdAt }) => !before || createdAt < before)
      .reverse()
      .slice(0, limit);
  }

  async listDecisionsAbout(accountId: string): Promise<StoredDecision[]> {
    return this.found(this.decisions, (decision) => decision.accountId === accountId).reverse();
  }

  async deleteAllOf(accountId: string): Promise<void> {
    for (const [id, report] of this.reports) {
      if (report.reporterId === accountId || report.ownerId === accountId) this.drop(id);
    }
    for (const [id, decision] of this.decisions) {
      if (decision.accountId === accountId) this.decisions.delete(id);
    }
  }

  private drop(reportId: string): void {
    this.reports.delete(reportId);
    this.copies.delete(reportId);
  }

  private found<T extends { id: string; createdAt: string }>(
    all: Map<string, T>,
    wanted: (one: T) => boolean,
  ): T[] {
    return [...all.values()].filter(wanted).sort(oldestFirst).map((one) => structuredClone(one));
  }
}
