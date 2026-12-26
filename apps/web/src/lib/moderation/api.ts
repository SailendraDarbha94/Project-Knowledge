/**
 * Browser-side calls for moderators: what people reported, and deciding about
 * it. The API answers nobody else.
 */
import {
  decisionListSchema,
  moderationQueueSchema,
  reportCopySchema,
  subjectReviewSchema,
  type AccountDecision,
  type DecisionList,
  type ModerationQueue,
  type ReportCopy,
  type ReportedSubject,
  type SubjectDecision,
  type SubjectReview,
} from '@yggdrasil/shared';
import { call } from '@/lib/trees/api';

/** What a report is about, as an address. */
export type SubjectRef = Pick<ReportedSubject, 'kind' | 'id'>;

const subjectPath = ({ kind, id }: SubjectRef) => `moderation/subjects/${kind}/${id}`;

/** What waits for a decision, the longest waiting first. */
export async function fetchQueue(token: string): Promise<ModerationQueue> {
  return moderationQueueSchema.parse(await call('moderation/queue', token));
}

/** What was decided, newest first; `before` is where an earlier page ended. */
export async function fetchDecisions(token: string, before?: string): Promise<DecisionList> {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return decisionListSchema.parse(await call(`moderation/decisions${query}`, token));
}

/** One reported thing with everything written on it. */
export async function fetchReview(token: string, subject: SubjectRef): Promise<SubjectReview> {
  return subjectReviewSchema.parse(await call(subjectPath(subject), token));
}

/** What the thing said at the moment of one report of it. */
export async function fetchReportCopy(token: string, reportId: string): Promise<ReportCopy> {
  return reportCopySchema.parse(await call(`moderation/reports/${reportId}/copy`, token));
}

export async function decideSubject(
  token: string,
  subject: SubjectRef,
  body: SubjectDecision,
): Promise<void> {
  await call(`${subjectPath(subject)}/decisions`, token, { method: 'POST', body });
}

export async function decideAccount(
  token: string,
  accountId: string,
  body: AccountDecision,
): Promise<void> {
  await call(`moderation/accounts/${accountId}/decisions`, token, { method: 'POST', body });
}
