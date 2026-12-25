/** Somebody's report of a tree that was shared with them, as it is kept. */
export interface StoredReport {
  id: string;
  treeId: string;
  /** What the tree was called when it was reported. */
  treeTitle: string;
  /** The account ids of the tree's owner and of whoever reported it. */
  ownerId: string;
  reporterId: string;
  reason: string;
  /** Nothing closes a report yet: they are read by hand until there is a queue to work through. */
  status: 'open';
  createdAt: string;
}

/** Where reports of shared trees are kept until a person reads them. */
export abstract class ReportStore {
  /**
   * Stores a report. An account has one per tree: reporting a tree again
   * replaces what it said before, so nobody can pile them up.
   */
  abstract put(report: StoredReport): Promise<void>;

  /** Removes the reports an account made and those about its trees, for when the account is deleted. */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

/** Keeps reports in this process. They are gone on restart. */
export class MemoryReportStore extends ReportStore {
  readonly reports = new Map<string, StoredReport>();

  async put(report: StoredReport): Promise<void> {
    for (const [id, other] of this.reports) {
      if (other.treeId === report.treeId && other.reporterId === report.reporterId) {
        this.reports.delete(id);
      }
    }
    this.reports.set(report.id, structuredClone(report));
  }

  async deleteAllOf(accountId: string): Promise<void> {
    for (const [id, report] of this.reports) {
      if (report.reporterId === accountId || report.ownerId === accountId) this.reports.delete(id);
    }
  }
}
