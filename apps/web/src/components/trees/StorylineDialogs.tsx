'use client';

import {
  STORYLINE_COLOR_NAMES,
  STORYLINE_COLORS,
  storylineColorSchema,
  TREE_LIMITS,
  writtenEntryDraft,
  writtenEntryFrom,
  type NodeDetail,
  type PersonalTreeSummary,
  type StorylineColor,
  type WrittenStatus,
  type WrittenStoryline,
} from '@yggdrasil/shared';
import { useRouter } from 'next/navigation';
import { useId, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { storylineHref } from '@/lib/links';
import { Dialog } from './Dialog';
import { EntryFields, newEntryDraft } from './EntryFields';
import { entriesWord } from './TreesDialog';
import { useTrees } from './TreesProvider';

/*
 * The forms an owner writes with: a storyline with its first entry, a further
 * entry, and changes to either. What is saved is on the tree at once; nobody
 * reviews it.
 */

interface StorylineDraft {
  title: string;
  color: StorylineColor;
  status: WrittenStatus;
}

function StorylineFields({
  draft,
  onChange,
}: {
  draft: StorylineDraft;
  onChange: (draft: StorylineDraft) => void;
}) {
  const name = useId();
  return (
    <>
      <label>
        Title
        <input
          required
          autoComplete="off"
          maxLength={TREE_LIMITS.titleChars}
          value={draft.title}
          onChange={(event) => onChange({ ...draft, title: event.target.value })}
        />
      </label>
      <fieldset className="swatches">
        <legend>Colour</legend>
        {STORYLINE_COLORS.map((color) => (
          <label key={color} style={{ '--branch': color } as CSSProperties}>
            <input
              type="radio"
              name={name}
              checked={draft.color === color}
              onChange={() => onChange({ ...draft, color })}
            />
            <span className="sr-only">{STORYLINE_COLOR_NAMES[color]}</span>
          </label>
        ))}
      </fieldset>
      <label className="entry-form__check">
        <input
          type="checkbox"
          checked={draft.status === 'concluded'}
          onChange={(event) =>
            onChange({ ...draft, status: event.target.checked ? 'concluded' : 'active' })
          }
        />
        <span>It is over: nothing more will happen in it</span>
      </label>
    </>
  );
}

/** "Delete …", then the question, then the deed. */
function Delete({
  label,
  question,
  busy,
  onDelete,
}: {
  label: string;
  question: ReactNode;
  busy: boolean;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="account__links">
      {confirming ? (
        <>
          <span
            className="tree-edit__ask"
            // The question appears at the foot of a long form; bring its answers into view.
            ref={(element) => element?.parentElement?.scrollIntoView({ block: 'nearest' })}
          >
            {question} This cannot be undone.
          </span>
          <button type="button" disabled={busy} onClick={onDelete}>
            Delete it
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          {label}
        </button>
      )}
    </div>
  );
}

/** The next colour that no written storyline of the tree has, so that two are not started alike. */
function freshColor(tree: PersonalTreeSummary): StorylineColor {
  const used = new Set(tree.written.map((storyline) => storyline.color));
  return (
    STORYLINE_COLORS.find((color) => !used.has(color)) ??
    STORYLINE_COLORS[tree.written.length % STORYLINE_COLORS.length]
  );
}

/** Starts a storyline, together with its first entry. */
export function WriteStorylineDialog({
  tree,
  onClose,
}: {
  tree: PersonalTreeSummary;
  onClose: () => void;
}) {
  const { writeStoryline } = useTrees();
  const router = useRouter();
  const [storyline, setStoryline] = useState<StorylineDraft>(() => ({
    title: '',
    color: freshColor(tree),
    status: 'active',
  }));
  const [entry, setEntry] = useState(newEntryDraft);
  const [touched, setTouched] = useState(false);
  const task = useTask();

  const submit = (event: FormEvent, close: () => void) => {
    event.preventDefault();
    void task.run(async () => {
      if (!storyline.title.trim()) throw new Error('Give the storyline a title.');
      const saved = await writeStoryline(tree.id, { ...storyline, first: writtenEntryFrom(entry) });
      close();
      router.push(storylineHref({ slug: saved.storylineId, written: true }, tree.id));
    });
  };

  return (
    <Dialog label="Write a storyline" wide held={touched} onClose={onClose}>
      {(close) => (
        <>
          <h2>Write a storyline</h2>
          <p className="account__lead">
            Anything with a timeline. It is yours alone: only you and the people you share{' '}
            <strong>{tree.title}</strong> with can read it, and nobody reviews it.
          </p>
          <form
            className="account__form"
            onSubmit={(event) => submit(event, close)}
            onChange={() => setTouched(true)}
            noValidate
          >
            <StorylineFields draft={storyline} onChange={setStoryline} />
            <h3>Its first entry</h3>
            <EntryFields tree={tree} storylineId={null} draft={entry} onChange={setEntry} />
            <Note message={task.message} />
            <button type="submit" className="account__primary" disabled={task.busy}>
              {task.busy ? 'Saving…' : 'Start the storyline'}
            </button>
          </form>
        </>
      )}
    </Dialog>
  );
}

/** Changes a storyline's title, colour or state, or deletes it. */
export function EditStorylineDialog({
  tree,
  storyline,
  onDeleted,
  onClose,
}: {
  tree: PersonalTreeSummary;
  storyline: WrittenStoryline;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { changeStoryline, removeStoryline } = useTrees();
  const [draft, setDraft] = useState<StorylineDraft>(() => ({
    title: storyline.title,
    color: storylineColorSchema.catch(STORYLINE_COLORS[0]).parse(storyline.color),
    status: storyline.status,
  }));
  const task = useTask();

  const submit = (event: FormEvent, close: () => void) => {
    event.preventDefault();
    void task.run(async () => {
      if (!draft.title.trim()) throw new Error('A storyline needs a title.');
      await changeStoryline(tree.id, storyline.id, draft);
      close();
    });
  };

  return (
    <Dialog label="Edit storyline" onClose={onClose}>
      {(close) => (
        <>
          <h2>Edit storyline</h2>
          <form
            className="account__form"
            onSubmit={(event) => submit(event, close)}
            noValidate
          >
            <StorylineFields draft={draft} onChange={setDraft} />
            <Note message={task.message} />
            <button type="submit" className="account__primary" disabled={task.busy}>
              Save
            </button>
          </form>
          <Delete
            label="Delete this storyline"
            question={`Delete “${storyline.title}” with its ${entriesWord(storyline.nodeCount)}?`}
            busy={task.busy}
            onDelete={() =>
              void task.run(async () => {
                await removeStoryline(tree.id, storyline.id);
                close();
                onDeleted();
              })
            }
          />
        </>
      )}
    </Dialog>
  );
}

/** Adds an entry to a storyline. Its date decides where in the storyline it goes. */
export function AddEntryDialog({
  tree,
  storyline,
  onClose,
}: {
  tree: PersonalTreeSummary;
  storyline: WrittenStoryline;
  onClose: () => void;
}) {
  const { writeEntry } = useTrees();
  const [draft, setDraft] = useState(newEntryDraft);
  const [touched, setTouched] = useState(false);
  const task = useTask();

  const submit = (event: FormEvent, close: () => void) => {
    event.preventDefault();
    void task.run(async () => {
      await writeEntry(tree.id, storyline.id, writtenEntryFrom(draft));
      close();
    });
  };

  return (
    <Dialog label="Add an entry" wide held={touched} onClose={onClose}>
      {(close) => (
        <>
          <h2>Add an entry</h2>
          <p className="account__lead">
            To <strong>{storyline.title}</strong>. Entries run in the order of their dates, so you
            can add one from any time.
          </p>
          <form
            className="account__form"
            onSubmit={(event) => submit(event, close)}
            onChange={() => setTouched(true)}
            noValidate
          >
            <EntryFields tree={tree} storylineId={storyline.id} draft={draft} onChange={setDraft} />
            <Note message={task.message} />
            <button type="submit" className="account__primary" disabled={task.busy}>
              {task.busy ? 'Saving…' : 'Add the entry'}
            </button>
          </form>
        </>
      )}
    </Dialog>
  );
}

/** Changes an entry, or deletes it. */
export function EditEntryDialog({
  tree,
  node,
  only,
  onDeleted,
  onClose,
}: {
  tree: PersonalTreeSummary;
  node: NodeDetail;
  /** Whether it is its storyline's only entry, which can go only with the storyline. */
  only: boolean;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { changeEntry, removeEntry } = useTrees();
  const [draft, setDraft] = useState(() => writtenEntryDraft(node));
  const [touched, setTouched] = useState(false);
  const task = useTask();

  const submit = (event: FormEvent, close: () => void) => {
    event.preventDefault();
    void task.run(async () => {
      await changeEntry(tree.id, node.id, writtenEntryFrom(draft));
      close();
    });
  };

  return (
    <Dialog label="Edit entry" wide held={touched} onClose={onClose}>
      {(close) => (
        <>
          <h2>Edit entry</h2>
          <form
            className="account__form"
            onSubmit={(event) => submit(event, close)}
            onChange={() => setTouched(true)}
            noValidate
          >
            <EntryFields
              tree={tree}
              storylineId={node.branch.id}
              draft={draft}
              onChange={setDraft}
            />
            <Note message={task.message} />
            <button type="submit" className="account__primary" disabled={task.busy}>
              {task.busy ? 'Saving…' : 'Save'}
            </button>
          </form>
          {only ? (
            <p className="account__lead">
              This is the storyline’s only entry. To be rid of it, delete the storyline.
            </p>
          ) : (
            <Delete
              label="Delete this entry"
              question={`Delete “${node.headline}”?`}
              busy={task.busy}
              onDelete={() =>
                void task.run(async () => {
                  await removeEntry(tree.id, node.id);
                  close();
                  onDeleted();
                })
              }
            />
          )}
        </>
      )}
    </Dialog>
  );
}
