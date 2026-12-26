import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { Logger } from '@nestjs/common';
import type {
  CollectionReference,
  DocumentSnapshot,
  Firestore,
  Query,
} from 'firebase-admin/firestore';
import {
  accountActionSchema,
  reportCopySchema,
  subjectActionSchema,
  subjectKindSchema,
  type ReportCopy,
} from '@yggdrasil/shared';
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
 *   reportCopies/{report id}.{n}
 *                    what the thing said when it was reported: the text,
 *                    compressed and cut into pieces that each fit a document,
 *                    with the same two account ids
 *   decisions/{id}   what a moderator decided, and about whom
 *
 * Every query filters by equality or sorts by one field, which Firestore
 * answers from its automatic single-field indexes. Open reports come out in
 * the order of their ids, and those run with time.
 *
 * A copy is not part of its report, because the lists of reports would then
 * read every copy too, and because a full tree is larger than the 1 MiB that
 * one document holds.
 */

/** How many documents are removed in one go when an account is deleted. */
const PER_BATCH = 200;

/** How much of a compressed copy goes into one document, which holds 1 MiB with its other fields. */
const PIECE_BYTES = 900_000;

const pack = promisify(gzip);
const unpack = promisify(gunzip);

const reportDocSchema = z.object({
  kind: subjectKindSchema,
  subjectId: z.string(),
  title: z.string(),
  ownerId: z.string(),
  reporterId: z.string(),
  reason: z.string(),
  status: z.enum(['open', 'closed']),
  // Reports made before copies were kept have no such field.
  copyMark: z.string().nullable().default(null),
  createdAt: z.iso.datetime(),
});

const pieceDocSchema = z.object({
  n: z.number().int().nonnegative(),
  /** How many pieces the copy has. */
  of: z.number().int().positive(),
  data: z.instanceof(Uint8Array),
});

const decisionDocSchema = z.object({
  action: z.union([subjectActionSchema, accountActionSchema]),
  reason: z.string(),
  moderatorId: z.string().nullable(),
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
  private readonly copies: CollectionReference;
  private readonly decisions: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.reports = db.collection('reports');
    this.copies = db.collection('reportCopies');
    this.decisions = db.collection('decisions');
  }

  async put(report: StoredReport, copy: ReportCopy | null): Promise<void> {
    const { id, ...doc } = report;
    // The copy first: a report must not say there is one before it is there.
    if (copy) await this.keepCopy(report, copy);
    let replaced: string[];
    try {
      replaced = await this.db.runTransaction(async (tx) => {
        const earlier = await tx.get(
          this.reports
            .where('subjectId', '==', report.subjectId)
            .where('reporterId', '==', report.reporterId),
        );
        for (const other of earlier.docs) tx.delete(other.ref);
        tx.create(this.reports.doc(id), doc);
        return earlier.docs.map((other) => other.id);
      });
    } catch (error) {
      await this.dropCopy(id).catch(() => {});
      throw error;
    }
    for (const earlier of replaced) await this.dropCopy(earlier);
  }

  async copyOf(reportId: string): Promise<ReportCopy | null> {
    const found = await this.copies.where('reportId', '==', reportId).get();
    if (found.empty) return null;
    try {
      const pieces = found.docs
        .map((snapshot) => pieceDocSchema.parse(snapshot.data()))
        .sort((a, b) => a.n - b.n);
      if (pieces.length !== pieces[0].of) throw new Error('A piece is missing');
      const text = await unpack(Buffer.concat(pieces.map((piece) => piece.data)));
      return reportCopySchema.parse(JSON.parse(text.toString('utf8')));
    } catch {
      logger.error(`Cannot read the copy kept with reports/${reportId}, under reportCopies`);
      return null;
    }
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
    // The copies before their reports: stopped halfway, no copy is left that nothing leads to.
    for (const about of ['reporterId', 'ownerId']) {
      await this.deleteAll(this.copies.where(about, '==', accountId));
      await this.deleteAll(this.reports.where(about, '==', accountId));
    }
    await this.deleteAll(this.decisions.where('accountId', '==', accountId));
  }

  /** Stores what a reported thing said, in as many documents as it takes. */
  private async keepCopy(report: StoredReport, copy: ReportCopy): Promise<void> {
    const packed = await pack(JSON.stringify(copy));
    const of = Math.max(1, Math.ceil(packed.length / PIECE_BYTES));
    for (let n = 0; n < of; n++) {
      // One at a time: together they can be more than one request may carry.
      await this.copies.doc(`${report.id}.${n}`).set({
        reportId: report.id,
        ownerId: report.ownerId,
        reporterId: report.reporterId,
        n,
        of,
        data: packed.subarray(n * PIECE_BYTES, (n + 1) * PIECE_BYTES),
      });
    }
  }

  private dropCopy(reportId: string): Promise<void> {
    return this.deleteAll(this.copies.where('reportId', '==', reportId));
  }

  private async deleteAll(query: Query): Promise<void> {
    // Only where they are, not what they hold: a copy is large.
    const found = query.select().limit(PER_BATCH);
    for (let page = await found.get(); !page.empty; page = await found.get()) {
      const batch = this.db.batch();
      for (const doc of page.docs) batch.delete(doc.ref);
      await batch.commit();
    }
  }
}
