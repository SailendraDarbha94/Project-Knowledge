'use client';

import {
  NODE_LIMITS,
  nodeEditSchema,
  type NewInfoPoint,
  type NodeDetail,
  type PointEdit,
} from '@yggdrasil/shared';
import { useState, type FormEvent } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { formatDay } from '@/lib/format';
import { submitEdit } from '@/lib/proposals/api';
import { emptyPoint, explain, PointFields, ProposalDialog, SentForReview } from './ProposalDialog';

/** A published point as the form starts from it. Older points may lack a date or a source. */
function draftOf(point: NodeDetail['points'][number]): NewInfoPoint {
  return { date: point.date ?? '', text: point.text, sourceUrl: point.sourceUrl ?? '' };
}

function SuggestEditForm({ node, onDone }: { node: NodeDetail; onDone: () => void }) {
  const { idToken } = useAccount();
  const room = NODE_LIMITS.points - node.points.length;
  /** The published points being corrected, by position. */
  const [changes, setChanges] = useState<Map<number, NewInfoPoint>>(() => new Map());
  const [added, setAdded] = useState<NewInfoPoint[]>([]);
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const task = useTask();

  const setChange = (index: number, point: NewInfoPoint | null) => {
    if (!changes.has(index)) task.clear();
    setChanges((all) => {
      const next = new Map(all);
      if (point) next.set(index, point);
      else next.delete(index);
      return next;
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      const edits: PointEdit[] = [
        ...[...changes].sort(([a], [b]) => a - b).map(([index, point]) => ({
          op: 'change' as const,
          index,
          point: { ...point, sourceUrl: point.sourceUrl.trim() },
        })),
        ...added.map((point) => ({
          op: 'add' as const,
          point: { ...point, sourceUrl: point.sourceUrl.trim() },
        })),
      ];
      if (edits.length === 0) throw new Error('Change a point or add one first.');
      const points = edits.map((edit) => edit.point);
      if (points.some((point) => !point.text.trim())) throw new Error('Every point needs some text.');
      if (points.some((point) => !point.date)) throw new Error('Every point needs a date.');
      if (points.some((point) => !/^https?:\/\/\S+\.\S+/.test(point.sourceUrl))) {
        throw new Error('Every point needs a source: a web address starting with https://.');
      }
      if (!reason.trim()) throw new Error('Say briefly what was wrong or missing.');
      const parsed = nodeEditSchema.safeParse({ kind: 'edit_node', reason, edits });
      if (!parsed.success) throw new Error('Something in the form is not filled in correctly.');
      try {
        await submitEdit(await idToken(), node.id, parsed.data);
      } catch (error) {
        throw explain(error);
      }
      setSent(true);
    });
  };

  if (sent) return <SentForReview onDone={onDone} />;

  return (
    <>
      <h2>Suggest edit</h2>
      <p className="account__lead">
        Correct <strong>{node.headline}</strong>. Choose the points that are wrong, or add one
        that is missing. Every changed point needs a date and a source. It is reviewed before
        it appears.
      </p>
      <form className="account__form" onSubmit={submit} noValidate>
        {node.points.map((point, index) => {
          const change = changes.get(index);
          return change ? (
            <PointFields
              key={index}
              legend={`Point ${index + 1}, corrected`}
              point={change}
              onChange={(next) => setChange(index, next)}
              onRemove={() => setChange(index, null)}
              removeLabel="Keep the original"
            />
          ) : (
            <div key={index} className="suggest-edit__point">
              <p>
                <span>
                  Point {index + 1}
                  {point.date ? ` · ${formatDay(point.date)}` : ''}
                </span>
                {point.text}
              </p>
              <button type="button" onClick={() => setChange(index, draftOf(point))}>
                Correct this
              </button>
            </div>
          );
        })}

        {added.map((point, index) => (
          <PointFields
            key={`added-${index}`}
            legend={`New point ${index + 1}`}
            point={point}
            onChange={(next) => setAdded((all) => all.map((p, i) => (i === index ? next : p)))}
            onRemove={() => setAdded((all) => all.filter((_, i) => i !== index))}
          />
        ))}
        <div className="account__links">
          {added.length < room ? (
            <button
              type="button"
              onClick={() => {
                task.clear();
                setAdded((all) => [...all, emptyPoint()]);
              }}
            >
              Add a missing point
            </button>
          ) : (
            <small>
              {room === 0 ? 'This entry is full, so no point can be added.' : 'No room for more points.'}
            </small>
          )}
        </div>

        <label>
          Why
          <textarea
            required
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <small>What was wrong or missing, for the reviewer.</small>
        </label>

        <Note message={task.message} />
        <button type="submit" className="account__primary" disabled={task.busy}>
          {task.busy ? 'Sending…' : 'Send for review'}
        </button>
      </form>
    </>
  );
}

/** "Suggest edit" on any entry: signs the person in first when needed. */
export function SuggestEditDialog({ node, onClose }: { node: NodeDetail; onClose: () => void }) {
  return (
    <ProposalDialog title="Suggest edit" onClose={onClose}>
      {(close) => <SuggestEditForm node={node} onDone={close} />}
    </ProposalDialog>
  );
}
