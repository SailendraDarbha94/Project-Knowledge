/**
 * What has been typed into the "Add new info" and "Suggest edit" forms, and
 * how it becomes the change that is sent. Anything missing is said in words
 * before it is sent, the same words as on the website.
 */
import {
  newInfoSchema,
  nodeEditSchema,
  type NewInfo,
  type NewInfoPoint,
  type NodeDetail,
  type NodeEdit,
} from '@yggdrasil/shared';

/** One point as it stands in a form. Its date is empty until one is chosen. */
export type PointDraft = NewInfoPoint;

export interface NewInfoDraft {
  kind: NewInfo['kind'];
  /** Of the new development. Not used when adding to the newest entry. */
  headline: string;
  occurredOn: string;
  points: readonly PointDraft[];
}

export interface EditDraft {
  /** The published points being corrected, by position. */
  changes: ReadonlyMap<number, PointDraft>;
  added: readonly PointDraft[];
  reason: string;
}

/** A published point as a correction starts from it. Older points may lack a date or a source. */
export function draftOf(point: NodeDetail['points'][number]): PointDraft {
  return { date: point.date ?? '', text: point.text, sourceUrl: point.sourceUrl ?? '' };
}

const trimmed = (point: PointDraft): PointDraft => ({
  ...point,
  sourceUrl: point.sourceUrl.trim(),
});

function checkPoints(points: readonly PointDraft[]): void {
  if (points.some((point) => !point.text.trim())) throw new Error('Every point needs some text.');
  if (points.some((point) => !point.date)) throw new Error('Every point needs a date.');
  if (points.some((point) => !/^https?:\/\/\S+\.\S+/.test(point.sourceUrl))) {
    throw new Error('Every point needs a source: a web address starting with https://.');
  }
}

/** The change to send for "Add new info". Throws a sentence about the first thing that is missing. */
export function newInfoFrom({ kind, headline, occurredOn, points }: NewInfoDraft): NewInfo {
  if (kind === 'new_node' && (!headline.trim() || !occurredOn)) {
    throw new Error('Give the new development a headline and a date.');
  }
  const sourced = points.map(trimmed);
  checkPoints(sourced);
  const parsed = newInfoSchema.safeParse(
    kind === 'new_node'
      ? { kind, headline, occurredOn, points: sourced }
      : { kind, points: sourced },
  );
  if (!parsed.success) throw new Error('Something in the form is not filled in correctly.');
  return parsed.data;
}

/** The change to send for "Suggest edit". Throws a sentence about the first thing that is missing. */
export function nodeEditFrom({ changes, added, reason }: EditDraft): NodeEdit {
  const edits = [
    ...[...changes]
      .sort(([a], [b]) => a - b)
      .map(([index, point]) => ({ op: 'change' as const, index, point: trimmed(point) })),
    ...added.map((point) => ({ op: 'add' as const, point: trimmed(point) })),
  ];
  if (edits.length === 0) throw new Error('Change a point or add one first.');
  checkPoints(edits.map((edit) => edit.point));
  if (!reason.trim()) throw new Error('Say briefly what was wrong or missing.');
  const parsed = nodeEditSchema.safeParse({ kind: 'edit_node', reason, edits });
  if (!parsed.success) throw new Error('Something in the form is not filled in correctly.');
  return parsed.data;
}
