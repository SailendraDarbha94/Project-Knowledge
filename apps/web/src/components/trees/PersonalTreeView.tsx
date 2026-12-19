'use client';

import {
  REALMS,
  TREE_LIMITS,
  type BranchStats,
  type PersonalTree,
  type PersonalTreeSummary,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { useShowTree } from '@/components/universe/TreeProvider';
import { fetchTree, listBranches, TreeApiError } from '@/lib/trees/api';
import { Dialog } from './Dialog';
import { storylinesWord, TreesDialog } from './TreesDialog';
import { useTrees } from './TreesProvider';

type Loaded =
  | { status: 'loading' | 'missing' | 'failed' }
  | { status: 'ready'; tree: PersonalTree };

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
  const full = !pinned && tree.branches.length >= TREE_LIMITS.branches;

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

function EditTree({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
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
  const count = tree.branches.length;

  return (
    <>
      <h2>Edit tree</h2>
      <TitleForm tree={tree} />
      <h3>
        Storylines <small>{count} of {TREE_LIMITS.branches} pinned</small>
      </h3>
      <p className="account__lead">
        Tick the storylines this tree should show. You can also pin one from its own page.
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
              Delete “{tree.title}”? This cannot be undone.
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

/**
 * A reader's own tree: fetched here, in the browser, with their sign-in, and
 * handed to the scene. Along the foot it says what the tree is and opens the
 * dialog that edits it.
 */
export function PersonalTreeView({ id, fallback }: { id: string; fallback: TreeSnapshot }) {
  const { account, idToken } = useAccount();
  const { trees } = useTrees();
  const show = useShowTree();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [editing, setEditing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const signedIn = account.status === 'signedIn';
  const who = signedIn ? account.email : null;
  // The copy the header and the dialogs change. Its time of last change moves
  // when something is pinned or taken off, and the scene is fetched again.
  const summary = trees?.find((tree) => tree.id === id);
  const revision = summary?.updatedAt;

  /** Which state of the tree is on screen, so the same one is not fetched twice. */
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (who === null) {
      shown.current = null;
      return;
    }
    if (shown.current !== null && (revision === undefined || revision === shown.current)) return;
    let cancelled = false;
    idToken()
      .then((token) => fetchTree(token, id))
      .then(
        (tree) => {
          if (cancelled) return;
          shown.current = tree.updatedAt;
          setLoaded({ status: 'ready', tree });
          show(tree.tree);
        },
        (error: unknown) => {
          if (cancelled) return;
          const gone = error instanceof TreeApiError && (error.status === 404 || error.status === 400);
          setLoaded({ status: gone ? 'missing' : 'failed' });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [who, id, revision, idToken, show]);

  // With no tree of the reader's to show, the public one stands behind the page.
  const cannotShow =
    account.status === 'signedOut' ||
    account.status === 'unconfigured' ||
    (signedIn && loaded.status !== 'ready' && loaded.status !== 'loading');
  useEffect(() => {
    if (cannotShow) show(fallback);
  }, [cannotShow, fallback, show]);

  if (account.status === 'loading') return null;

  if (!signedIn) {
    return (
      <>
        <div className="tree-bar">
          <span>This is somebody’s own tree. Sign in to see it if it is yours.</span>
          {account.status === 'signedOut' && (
            <button type="button" aria-haspopup="dialog" onClick={() => setSigningIn(true)}>
              Sign in
            </button>
          )}
        </div>
        {signingIn && <TreesDialog onClose={() => setSigningIn(false)} />}
      </>
    );
  }

  if (loaded.status === 'loading') return null;
  if (loaded.status !== 'ready') {
    return (
      <div className="tree-bar" role="alert">
        <span>
          {loaded.status === 'missing'
            ? 'This tree could not be found. It may have been deleted, or belong to another account.'
            : 'This tree could not be loaded. Reload the page to try again.'}
        </span>
        <Link href="/">Back to the world tree</Link>
      </div>
    );
  }

  const tree: PersonalTreeSummary = summary ?? loaded.tree;
  const count = tree.branches.length;

  return (
    <>
      <div className="tree-bar">
        <span>
          <strong>{tree.title}</strong> · your own tree ·{' '}
          {count === 0 ? 'nothing pinned yet' : storylinesWord(count)}
        </span>
        <button type="button" aria-haspopup="dialog" onClick={() => setEditing(true)}>
          {count === 0 ? 'Add storylines' : 'Edit tree'}
        </button>
      </div>
      <nav className="sr-only" aria-label="Storylines on this tree">
        <h1>{tree.title}</h1>
        <ul>
          {loaded.tree.tree.branches
            .filter((branch) => branch.attachToNodeId === null)
            .map((branch) => (
              <li key={branch.id}>
                <Link href={`/b/${branch.slug}`}>{branch.title}</Link>
              </li>
            ))}
        </ul>
      </nav>
      {editing && (
        <Dialog label="Edit tree" wide onClose={() => setEditing(false)}>
          {(close) => <EditTree tree={tree} close={close} />}
        </Dialog>
      )}
    </>
  );
}
