import { Logger } from '@nestjs/common';
import type {
  CollectionReference,
  DocumentSnapshot,
  Firestore,
  Query,
} from 'firebase-admin/firestore';
import { accountActionSchema, subjectActionSchema, subjectKindSchema } from '@yggdrasil/shared';
import { z } from 'zod';
import {
  oldestFirst,
  ReportStore,
  type StoredDecision,
  type StoredReport,
} from './report-store.js';

/*
 * How reports and decisions are laid out in Firestore:
 *
 *   reports/{id}     one report, with the account ids of the owner of what it
 *                    is about and of whoever reported it
 *   decisions/{id}   what a moderator decided, and about whom
 *
 * Every query filters by equality or sorts by one field, which Firestore
 * answers from its automatic single-field indexes. Open reports come out in
 * the order of their ids, and those run with time.
 */

/** How many documents are removed in one go when an account is deleted. */
const PER_BATCH = 200;

const reportDocSchema = z.object({
  kind: subjectKindSchema,
  subjectId: z.string(),
  title: z.string(),
  ownerId: z.string(),
  reporterId: z.string(),
  reason: z.string(),
  status: z.enum(['open', 'closed']),
  createdAt: z.iso.datetime(),
});

const decisionDocSchema = z.object({
  action: z.union([subjectActionSchema, accountActionSchema]),
  reason: z.string(),
  moderatorId: z.string(),
  accountId: z.string(),
  subject: z
    .object({ kind: subjectKindSchema, id: z.string(), title: z.string() })
    .nullable(),
  createdAt: z.iso.datetime(),
});

const logger = new Logger('Reports');

/** One damaged report must not hide all the others, so it is left out and named in the log. */
const toReports = (docs: readonly DocumentSnapshot[]): StoredReport[] =>
  docs
    .flatMap((snapshot) => {
      const doc = reportDocSchema.safeParse(snapshot.data());
      if (doc.success) return { id: snapshot.id, ...doc.data };
      logger.error(`Cannot read reports/${snapshot.id}. Look at it in the Firebase console`);
      return [];
    })
    .sort(oldestFirst);
const toDecision = (snapshot: DocumentSnapshot): StoredDecision => ({
  id: snapshot.id,
  ...decisionDocSchema.parse(snapshot.data()),
});

export class FirestoreReportStore extends ReportStore {
  private readonly reports: CollectionReference;
  private readonly decisions: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.reports = db.collection('reports');
    this.decisions = db.collection('decisions');
  }

  async put(report: StoredReport): Promise<void> {
    const { id, ...doc } = report;
    await this.db.runTransaction(async (tx) => {
      const earlier = await tx.get(
        this.reports
          .where('subjectId', '==', report.subjectId)
          .where('reporterId', '==', report.reporterId),
      );
      for (const other of earlier.docs) tx.delete(other.ref);
      tx.create(this.reports.doc(id), doc);
    });
  }

  async listOpen(limit: number): Promise<StoredReport[]> {
    const open = await this.reports.where('status', '==', 'open').limit(limit).get();
    return toReports(open.docs);
  }

  async listAbout(subjectId: string): Promise<StoredReport[]> {
    const about = await this.reports.where('subjectId', '==', subjectId).get();
    return toReports(about.docs);
  }

  async decide(decision: StoredDecision, closes: readonly string[]): Promise<void> {
    const { id, ...doc } = decision;
    await this.db.runTransaction(async (tx) => {
      // One may have been taken back since: whoever made it can have deleted their account.
      const closing = await Promise.all(closes.map((report) => tx.get(this.reports.doc(report))));
      tx.create(this.decisions.doc(id), doc);
      for (const report of closing) if (report.exists) tx.update(report.ref, { status: 'closed' });
    });
  }

  async listDecisions(limit: number, before?: string): Promise<StoredDecision[]> {
    const newest = this.decisions.orderBy('createdAt', 'desc');
    const page = await (before ? newest.startAfter(before) : newest).limit(limit).get();
    return page.docs.map(toDecision);
  }

  async listDecisionsAbout(accountId: string): Promise<StoredDecision[]> {
    const about = await this.decisions.where('accountId', '==', accountId).get();
    return about.docs.map(toDecision).sort(oldestFirst).reverse();
  }

  async deleteAllOf(accountId: string): Promise<void> {
    await this.deleteAll(this.reports.where('reporterId', '==', accountId));
    await this.deleteAll(this.reports.where('ownerId', '==', accountId));
    await this.deleteAll(this.decisions.where('accountId', '==', accountId));
  }

  private async deleteAll(query: Query): Promise<void> {
    const found = query.limit(PER_BATCH);
    for (let page = await found.get(); !page.empty; page = await found.get()) {
      const batch = this.db.batch();
      for (const doc of page.docs) batch.delete(doc.ref);
      await batch.commit();
    }
  }
}
