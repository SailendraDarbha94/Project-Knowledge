import type { AccountAction, SubjectAction, SubjectKind } from '@yggdrasil/shared';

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
  createdAt: string;
}

/** What a moderator decided, as it is kept. Never changed: undoing a decision is another one. */
export interface StoredDecision {
  id: string;
  action: SubjectAction | AccountAction;
  reason: string;
  /** The account ids of the moderator and of whoever it concerns. */
  moderatorId: string;
  accountId: string;
  /** What it was about. Null for a decision about the account itself. */
  subject: (SubjectRef & { title: string }) | null;
  createdAt: string;
}

/** Where reports are kept, and what was decided about them. */
export abstract class ReportStore {
  /**
   * Stores a report. An account has one per subject: reporting something
   * again replaces what it said before, so nobody can pile them up.
   */
  abstract put(report: StoredReport): Promise<void>;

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
   * Removes the reports an account made, those about its things, and what was
   * decided about it, for when the account is deleted.
   */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

export const oldestFirst = (a: { id: string; createdAt: string }, b: typeof a) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;

/** Keeps reports and decisions in this process. They are gone on restart. */
export class MemoryReportStore extends ReportStore {
  readonly reports = new Map<string, StoredReport>();
  readonly decisions = new Map<string, StoredDecision>();

  async put(report: StoredReport): Promise<void> {
    for (const [id, other] of this.reports) {
      if (other.subjectId === report.subjectId && other.reporterId === report.reporterId) {
        this.reports.delete(id);
      }
    }
    this.reports.set(report.id, structuredClone(report));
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
      if (report.reporterId === accountId || report.ownerId === accountId) this.reports.delete(id);
    }
    for (const [id, decision] of this.decisions) {
      if (decision.accountId === accountId) this.decisions.delete(id);
    }
  }

  private found<T extends { id: string; createdAt: string }>(
    all: Map<string, T>,
    wanted: (one: T) => boolean,
  ): T[] {
    return [...all.values()].filter(wanted).sort(oldestFirst).map((one) => structuredClone(one));
  }
}
