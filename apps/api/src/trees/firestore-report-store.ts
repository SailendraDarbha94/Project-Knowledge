import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import { ReportStore, type StoredReport } from './report-store.js';

/*
 * How reports are laid out in Firestore:
 *
 *   reports/{id}   one report, with the account ids of the tree's owner and of
 *                  whoever reported it
 *
 * Finding an account's earlier report of a tree filters on two fields by
 * equality, which Firestore answers from its automatic single-field indexes.
 */

/** How many reports are removed in one go when an account is deleted. */
const REPORTS_PER_BATCH = 200;

export class FirestoreReportStore extends ReportStore {
  private readonly reports: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.reports = db.collection('reports');
  }

  async put(report: StoredReport): Promise<void> {
    const { id, ...doc } = report;
    await this.db.runTransaction(async (tx) => {
      const earlier = await tx.get(
        this.reports
          .where('treeId', '==', report.treeId)
          .where('reporterId', '==', report.reporterId),
      );
      for (const other of earlier.docs) tx.delete(other.ref);
      tx.create(this.reports.doc(id), doc);
    });
  }

  async deleteAllOf(accountId: string): Promise<void> {
    for (const field of ['reporterId', 'ownerId']) {
      const found = this.reports.where(field, '==', accountId).limit(REPORTS_PER_BATCH);
      for (let page = await found.get(); !page.empty; page = await found.get()) {
        const batch = this.db.batch();
        for (const report of page.docs) batch.delete(report.ref);
        await batch.commit();
      }
    }
  }
}
