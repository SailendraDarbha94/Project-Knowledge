'use client';

import {
  EMPTY_WRITTEN_POINT,
  NODE_LIMITS,
  REALMS,
  TREE_LIMITS,
  type BranchDetail,
  type BranchStats,
  type PersonalTreeSummary,
  type WrittenEntryDraft,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { useAccount } from '@/components/account/AccountProvider';
import { formatDay } from '@/lib/format';
import { fetchPublicStoryline, fetchStoryline, listBranches } from '@/lib/trees/api';

type Point = WrittenEntryDraft['points'][number];
type Cause = WrittenEntryDraft['causes'][number];

/** An entry before anything is typed: today, with room for a first point. */
export const newEntryDraft = (): WrittenEntryDraft => ({
  headline: '',
  // Today in the writer's own time zone, as `YYYY-MM-DD`.
  occurredOn: new Date().toLocaleDateString('en-CA'),
  occurredUntil: '',
  points: [EMPTY_WRITTEN_POINT],
  causes: [],
});

function PointFields({
  number,
  point,
  onChange,
  onRemove,
}: {
  number: number;
  point: Point;
  onChange: (point: Point) => void;
  onRemove: () => void;
}) {
  return (
    <fieldset className="new-info__point">
      <legend>Point {number}</legend>
      <label>
        What happened
        <textarea
          rows={2}
          maxLength={NODE_LIMITS.pointChars}
          value={point.text}
          onChange={(event) => onChange({ ...point, text: event.target.value })}
        />
      </label>
      <div className="entry-form__pair">
        <label className="new-info__date">
          Date, if it has one
          <input
            type="date"
            value={point.date}
            onChange={(event) => onChange({ ...point, date: event.target.value })}
          />
        </label>
        <label>
          Source, if there is one
          <input
            type="url"
            inputMode="url"
            placeholder="https://"
            value={point.sourceUrl}
            onChange={(event) => onChange({ ...point, sourceUrl: event.target.value })}
          />
        </label>
      </div>
      <div className="account__links">
        <button type="button" onClick={onRemove}>
          Remove this point
        </button>
      </div>
    </fieldset>
  );
}

/** Chooses an entry of another storyline: first the storyline, then the entry. */
function CausePicker({
  tree,
  storylineId,
  draft,
  onPick,
  onCancel,
}: {
  tree: PersonalTreeSummary;
  storylineId: string | null;
  draft: WrittenEntryDraft;
  onPick: (cause: Cause) => void;
  onCancel: () => void;
}) {
  const { idToken } = useAccount();
  const [open, setOpen] = useState<BranchStats[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [storyline, setStoryline] = useState<BranchDetail | null>(null);
  const [entry, setEntry] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listBranches().then(
      (list) => {
        if (!cancelled) setOpen(list);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const written = tree.written.filter((each) => each.id !== storylineId);
  const own = written.some((each) => each.id === chosen);
  const treeId = tree.id;
  useEffect(() => {
    setStoryline(null);
    setEntry('');
    setFailed(false);
    if (!chosen) return;
    let cancelled = false;
    (own
      ? idToken().then((token) => fetchStoryline(token, { id: treeId }, chosen))
      : fetchPublicStoryline(chosen)
    ).then(
      (detail) => {
        if (!cancelled) setStoryline(detail);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [chosen, own, treeId, idToken]);

  const pinned = open?.filter((branch) => tree.branches.includes(branch.slug)) ?? [];
  const others = open?.filter((branch) => !tree.branches.includes(branch.slug)) ?? [];
  const name = (branch: BranchStats) =>
    branch.realm ? `${branch.title} (${REALMS[branch.realm].name})` : branch.title;

  const node = storyline?.nodes.find((each) => each.id === entry);

  return (
    <fieldset className="new-info__point">
      <legend>What led here</legend>
      <label>
        Storyline
        <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
          <option value="">Choose a storyline</option>
          {written.length > 0 && (
            <optgroup label="Written by you">
              {written.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.title}
                </option>
              ))}
            </optgroup>
          )}
          {pinned.length > 0 && (
            <optgroup label="On this tree">
              {pinned.map((branch) => (
                <option key={branch.slug} value={branch.slug}>
                  {name(branch)}
                </option>
              ))}
            </optgroup>
          )}
          {others.length > 0 && (
            <optgroup label="Everywhere else">
              {others.map((branch) => (
                <option key={branch.slug} value={branch.slug}>
                  {name(branch)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {chosen && !failed && (
        <label>
          Entry
          <select
            value={entry}
            disabled={!storyline}
            onChange={(event) => setEntry(event.target.value)}
          >
            <option value="">{storyline ? 'Choose an entry' : 'Loading…'}</option>
            {storyline?.nodes.map((each) => (
              <option
                key={each.id}
                value={each.id}
                disabled={
                  each.occurredOn > draft.occurredOn ||
                  draft.causes.some((cause) => cause.nodeId === each.id)
                }
              >
                {formatDay(each.occurredOn)}: {each.headline}
              </option>
            ))}
          </select>
          <small>Only something that happened before your entry can have led to it.</small>
        </label>
      )}
      {failed && (
        <p className="account__note" data-kind="error" role="alert">
          The storylines could not be loaded. Try again in a moment.
        </p>
      )}
      <div className="account__links">
        <button
          type="button"
          disabled={!node}
          onClick={() =>
            node &&
            storyline &&
            onPick({
              nodeId: node.id,
              note: '',
              headline: node.headline,
              occurredOn: node.occurredOn,
              storyline: storyline.title,
            })
          }
        >
          Add this link
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </fieldset>
  );
}

/** Everything one written entry holds. Only a headline and a date are asked for. */
export function EntryFields({
  tree,
  storylineId,
  draft,
  onChange,
}: {
  tree: PersonalTreeSummary;
  /** The storyline the entry is in. Null while that storyline is being started too. */
  storylineId: string | null;
  draft: WrittenEntryDraft;
  onChange: (draft: WrittenEntryDraft) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { points, causes } = draft;

  return (
    <>
      <label>
        Headline
        <input
          required
          autoComplete="off"
          maxLength={NODE_LIMITS.headlineChars}
          value={draft.headline}
          onChange={(event) => onChange({ ...draft, headline: event.target.value })}
        />
        <small>
          {draft.headline.length} / {NODE_LIMITS.headlineChars}
        </small>
      </label>
      <div className="entry-form__pair">
        <label className="new-info__date">
          When it happened
          <input
            type="date"
            required
            value={draft.occurredOn}
            onChange={(event) => onChange({ ...draft, occurredOn: event.target.value })}
          />
        </label>
        <label className="new-info__date">
          Until, if it took longer
          <input
            type="date"
            min={draft.occurredOn}
            value={draft.occurredUntil}
            onChange={(event) => onChange({ ...draft, occurredUntil: event.target.value })}
          />
        </label>
      </div>

      {points.map((point, index) => (
        <PointFields
          key={index}
          number={index + 1}
          point={point}
          onChange={(next) =>
            onChange({ ...draft, points: points.map((p, i) => (i === index ? next : p)) })
          }
          onRemove={() => onChange({ ...draft, points: points.filter((_, i) => i !== index) })}
        />
      ))}

      {causes.map((cause) => (
        <fieldset key={cause.nodeId} className="new-info__point">
          <legend>What led here</legend>
          <p className="entry-form__cause">
            <strong>{cause.headline}</strong>
            <small>
              {cause.storyline} · {formatDay(cause.occurredOn)}
            </small>
          </p>
          <label>
            How it led here, if you want to say
            <textarea
              rows={2}
              maxLength={TREE_LIMITS.causeNoteChars}
              value={cause.note}
              onChange={(event) =>
                onChange({
                  ...draft,
                  causes: causes.map((each) =>
                    each === cause ? { ...cause, note: event.target.value } : each,
                  ),
                })
              }
            />
          </label>
          <div className="account__links">
            <button
              type="button"
              onClick={() =>
                onChange({ ...draft, causes: causes.filter((each) => each !== cause) })
              }
            >
              Remove this link
            </button>
          </div>
        </fieldset>
      ))}
      {picking && (
        <CausePicker
          tree={tree}
          storylineId={storylineId}
          draft={draft}
          onPick={(cause) => {
            onChange({ ...draft, causes: [...causes, cause] });
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      )}

      <div className="account__links">
        {points.length < NODE_LIMITS.points && (
          <button
            type="button"
            onClick={() => onChange({ ...draft, points: [...points, EMPTY_WRITTEN_POINT] })}
          >
            {points.length === 0 ? 'Add a point' : 'Add another point'}
          </button>
        )}
        {!picking && causes.length < TREE_LIMITS.causes && (
          <button type="button" onClick={() => setPicking(true)}>
            Link what led here
          </button>
        )}
      </div>
    </>
  );
}
