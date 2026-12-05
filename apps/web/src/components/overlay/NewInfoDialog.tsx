'use client';

import {
  NODE_LIMITS,
  newInfoSchema,
  type NewInfo,
  type NewInfoPoint,
  type NodeDetail,
} from '@yggdrasil/shared';
import { useId, useState, type FormEvent } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { submitNewInfo } from '@/lib/proposals/api';
import { formatDay } from '@/lib/format';
import { emptyPoint, explain, PointFields, ProposalDialog, SentForReview, today } from './ProposalDialog';

type Kind = NewInfo['kind'];

/** Says what is wrong with the form in words, before anything is sent. */
function problemWith(change: NewInfo | null, raw: { kind: Kind; points: NewInfoPoint[] }): string | null {
  if (change) return null;
  if (raw.points.some((point) => !point.text.trim())) return 'Every point needs some text.';
  if (raw.points.some((point) => !/^https?:\/\/\S+\.\S+/.test(point.sourceUrl.trim()))) {
    return 'Every point needs a source: a web address starting with https://.';
  }
  if (raw.points.some((point) => !point.date)) return 'Every point needs a date.';
  return raw.kind === 'new_node'
    ? 'Give the new development a headline and a date.'
    : 'Something in the form is not filled in correctly.';
}

function NewInfoForm({ node, onDone }: { node: NodeDetail; onDone: () => void }) {
  const { idToken } = useAccount();
  const room = NODE_LIMITS.points - node.points.length;
  const [kind, setKind] = useState<Kind>(room > 0 ? 'add_to_head' : 'new_node');
  const [headline, setHeadline] = useState('');
  const [occurredOn, setOccurredOn] = useState(today);
  const [points, setPoints] = useState<NewInfoPoint[]>(() => [emptyPoint()]);
  const [sent, setSent] = useState(false);
  const task = useTask();
  const kindName = useId();

  const maxPoints = kind === 'add_to_head' ? room : NODE_LIMITS.points;

  const choose = (next: Kind) => {
    setKind(next);
    task.clear();
    // Switching to "add to this entry" may leave less room than there are points.
    if (next === 'add_to_head') setPoints((all) => all.slice(0, Math.max(1, room)));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      const raw = {
        kind,
        headline,
        occurredOn,
        points: points.map((point) => ({ ...point, sourceUrl: point.sourceUrl.trim() })),
      };
      const parsed = newInfoSchema.safeParse(raw);
      const problem = problemWith(parsed.success ? parsed.data : null, raw);
      if (problem || !parsed.success) throw new Error(problem ?? 'Check the form.');
      try {
        await submitNewInfo(await idToken(), node.id, parsed.data);
      } catch (error) {
        throw explain(error);
      }
      setSent(true);
    });
  };

  if (sent) return <SentForReview onDone={onDone} />;

  return (
    <>
      <h2>Add new info</h2>
      <p className="account__lead">
        Add what has happened since <strong>{node.headline}</strong> (as of{' '}
        {formatDay(node.updatedAt.slice(0, 10))}). Each point needs a date and a source. It
        is reviewed before it appears.
      </p>
      <form className="account__form" onSubmit={submit} noValidate>
        <fieldset className="new-info__kind">
          <legend className="sr-only">What kind of information</legend>
          <label>
            <input
              type="radio"
              name={kindName}
              checked={kind === 'add_to_head'}
              disabled={room === 0}
              onChange={() => choose('add_to_head')}
            />
            <span>
              Add to where things stand
              <small>
                {room === 0
                  ? 'This entry is full.'
                  : `More detail on this entry. Room for ${room} more ${room === 1 ? 'point' : 'points'}.`}
              </small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name={kindName}
              checked={kind === 'new_node'}
              onChange={() => choose('new_node')}
            />
            <span>
              A new development
              <small>Something new happened. It would become the newest entry.</small>
            </span>
          </label>
        </fieldset>

        {kind === 'new_node' && (
          <>
            <label>
              Headline
              <input
                required
                maxLength={NODE_LIMITS.headlineChars}
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
              />
              <small>
                {headline.length} / {NODE_LIMITS.headlineChars}
              </small>
            </label>
            <label className="new-info__date">
              When it happened
              <input
                type="date"
                required
                min={node.occurredOn}
                max={today()}
                value={occurredOn}
                onChange={(event) => setOccurredOn(event.target.value)}
              />
            </label>
          </>
        )}

        {points.map((point, index) => (
          <PointFields
            key={index}
            legend={`Point ${index + 1}`}
            point={point}
            onChange={(next) => setPoints((all) => all.map((p, i) => (i === index ? next : p)))}
            onRemove={
              points.length > 1 ? () => setPoints((all) => all.filter((_, i) => i !== index)) : null
            }
          />
        ))}
        {points.length < maxPoints && (
          <div className="account__links">
            <button type="button" onClick={() => setPoints((all) => [...all, emptyPoint()])}>
              Add another point
            </button>
          </div>
        )}

        <Note message={task.message} />
        <button type="submit" className="account__primary" disabled={task.busy}>
          {task.busy ? 'Sending…' : 'Send for review'}
        </button>
      </form>
    </>
  );
}

/** "Add new info" on a storyline's newest entry: signs the person in first when needed. */
export function NewInfoDialog({ node, onClose }: { node: NodeDetail; onClose: () => void }) {
  return (
    <ProposalDialog title="Add new info" onClose={onClose}>
      {(close) => <NewInfoForm node={node} onDone={close} />}
    </ProposalDialog>
  );
}
