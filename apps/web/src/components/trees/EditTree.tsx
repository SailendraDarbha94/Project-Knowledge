'use client';

import {
  REALMS,
  storylineCount,
  TREE_LIMITS,
  type BranchStats,
  type PersonalTreeSummary,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { storylineHref } from '@/lib/links';
import { listBranches } from '@/lib/trees/api';
import { entriesWord, storylinesWord } from './TreesDialog';
import { useTrees } from './TreesProvider';

function TitleForm({ tree }: { tree: PersonalTreeSummary }) {
  const { rename } = useTrees();
  const [title, setTitle] = useState(tree.title);
  const task = useTask();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      if (!title.trim()) throw new Error('A tree needs a name.');
      await rename(tree.id, title);
    }, 'Renamed.');
  };

  return (
    <form className="account__form" onSubmit={submit} noValidate>
      <div className="tree-edit__title">
        <label>
          Name
          <input
            name="title"
            autoComplete="off"
            required
            maxLength={TREE_LIMITS.titleChars}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <button type="submit" disabled={task.busy || title.trim() === tree.title}>
          Rename
        </button>
      </div>
      <Note message={task.message} />
    </form>
  );
}

/** One storyline in the list to choose from, with the switch that pins it or takes it off. */
function BranchRow({
  tree,
  branch,
  close,
}: {
  tree: PersonalTreeSummary;
  branch: BranchStats;
  close: () => void;
}) {
  const { pin, unpin } = useTrees();
  const task = useTask();
  const pinned = tree.branches.includes(branch.slug);
  const full = !pinned && storylineCount(tree) >= TREE_LIMITS.branches;

  return (
    <li style={{ '--branch': branch.color } as CSSProperties}>
      <label>
        <input
          type="checkbox"
          checked={pinned}
          disabled={task.busy || full}
          onChange={() =>
            void task.run(() => (pinned ? unpin(tree.id, branch.slug) : pin(tree.id, branch.slug)))
          }
        />
        <span>
          <strong>{branch.title}</strong>
          <small>
            {branch.nodeCount} entries{branch.status === 'concluded' ? ' · concluded' : ''}
          </small>
        </span>
      </label>
      <Link href={`/b/${branch.slug}`} onClick={close} aria-label={`Open ${branch.title}`}>
        Open
      </Link>
      <Note message={task.message} />
    </li>
  );
}

/** Everything about one's own tree that is not written on it: its name, what is pinned, and its end. */
export function EditTree({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
  const { remove } = useTrees();
  const router = useRouter();
  const [branches, setBranches] = useState<BranchStats[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const task = useTask();

  useEffect(() => {
    let cancelled = false;
    listBranches().then(
      (list) => {
        if (!cancelled) setBranches(list);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // The list arrives realm by realm; each realm gets a heading.
  const groups = new Map<string, BranchStats[]>();
  for (const branch of branches ?? []) {
    const name = branch.realm ? REALMS[branch.realm].name : 'Other';
    groups.set(name, [...(groups.get(name) ?? []), branch]);
  }

  return (
    <>
      <h2>Edit tree</h2>
      <TitleForm tree={tree} />
      <h3>
        Storylines{' '}
        <small>
          {storylineCount(tree)} of {TREE_LIMITS.branches}
        </small>
      </h3>
      {tree.written.length > 0 && (
        <section>
          <h4 className="tree-edit__realm">Written by you</h4>
          <ul className="tree-list">
            {tree.written.map((storyline) => (
              <li key={storyline.id} style={{ '--branch': storyline.color } as CSSProperties}>
                <Link
                  href={storylineHref({ slug: storyline.id, written: true }, tree)}
                  onClick={close}
                >
                  <strong>{storyline.title}</strong>
                  <small>{entriesWord(storyline.nodeCount)}</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="account__lead">
        Tick the public storylines this tree should show. You can also pin one from its own page.
      </p>
      {!branches && (
        <p className="account__lead" role={failed ? 'alert' : undefined}>
          {failed ? 'The storylines could not be loaded. Close this and try again.' : 'Loading…'}
        </p>
      )}
      {[...groups].map(([realm, list]) => (
        <section key={realm}>
          <h4 className="tree-edit__realm">{realm}</h4>
          <ul className="tree-list tree-list--choose">
            {list.map((branch) => (
              <BranchRow key={branch.slug} tree={tree} branch={branch} close={close} />
            ))}
          </ul>
        </section>
      ))}
      <button type="button" className="account__primary" onClick={close}>
        Done
      </button>
      <Note message={task.message} />
      <div className="account__links">
        {confirming ? (
          <>
            <span
              className="tree-edit__ask"
              // The question appears at the foot of a long list; bring its answers into view.
              ref={(element) => element?.parentElement?.scrollIntoView({ block: 'nearest' })}
            >
              Delete “{tree.title}”
              {tree.written.length > 0 &&
                ` and the ${storylinesWord(tree.written.length)} you wrote on it`}
              {tree.readerCount ? ', also for the people you share it with' : ''}? If you published
              it, it leaves the community tab with its likes and comments. This cannot be undone.
            </span>
            <button
              type="button"
              disabled={task.busy}
              onClick={() =>
                void task.run(async () => {
                  await remove(tree.id);
                  close();
                  router.push('/');
                })
              }
            >
              Delete it
            </button>
            <button type="button" disabled={task.busy} onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)}>
            Delete this tree
          </button>
        )}
      </div>
    </>
  );
}
