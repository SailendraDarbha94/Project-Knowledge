'use client';

import { storylineCount, TREE_LIMITS, type PersonalTreeSummary } from '@yggdrasil/shared';
import { useState } from 'react';
import { Note, SignInForm, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { Dialog } from './Dialog';
import { NewTreeForm, TreesPending } from './TreesDialog';
import { useTrees } from './TreesProvider';

function TreeRow({ tree, slug }: { tree: PersonalTreeSummary; slug: string }) {
  const { pin, unpin } = useTrees();
  const task = useTask();
  const pinned = tree.branches.includes(slug);
  const full = !pinned && storylineCount(tree) >= TREE_LIMITS.branches;

  return (
    <li>
      <label>
        <input
          type="checkbox"
          checked={pinned}
          disabled={task.busy || full}
          onChange={() => void task.run(() => (pinned ? unpin(tree.id, slug) : pin(tree.id, slug)))}
        />
        <span>
          <strong>{tree.title}</strong>
          <small>
            {full
              ? `Full: it holds ${TREE_LIMITS.branches} storylines`
              : `${storylineCount(tree)} of ${TREE_LIMITS.branches} storylines`}
          </small>
        </span>
      </label>
      <Note message={task.message} />
    </li>
  );
}

function PinTo({ slug, title, close }: { slug: string; title: string; close: () => void }) {
  const { trees, pin } = useTrees();
  const [adding, setAdding] = useState(false);

  return (
    <>
      <h2>Pin to a tree</h2>
      <p className="account__lead">
        Choose which of your trees show <strong>{title}</strong>. It stays where it is on the
        public trees.
      </p>
      <TreesPending />
      {trees && trees.length > 0 && (
        <ul className="tree-list tree-list--choose">
          {trees.map((tree) => (
            <TreeRow key={tree.id} tree={tree} slug={slug} />
          ))}
        </ul>
      )}
      {/* With no tree yet, making one is the only thing to do; with some, it is an aside. */}
      {trees && trees.length < TREE_LIMITS.trees && (trees.length === 0 || adding) && (
        <NewTreeForm
          label={trees.length === 0 ? 'Make a tree and pin it' : 'Make the tree and pin it'}
          onCreated={async (tree) => {
            await pin(tree.id, slug);
            setAdding(false);
          }}
        />
      )}
      {trees && trees.length > 0 && trees.length < TREE_LIMITS.trees && !adding && (
        <div className="account__links">
          <button type="button" onClick={() => setAdding(true)}>
            Pin to a new tree
          </button>
        </div>
      )}
      {trees && trees.length > 0 && (
        <button type="button" className="account__primary" onClick={close}>
          Done
        </button>
      )}
    </>
  );
}

/**
 * "Pin to a tree" on a storyline: puts it on one of the reader's own trees,
 * or takes it off. Asks them to sign in first when nobody is.
 */
export function PinButton({ slug, title }: { slug: string; title: string }) {
  const { account } = useAccount();
  const { trees } = useTrees();
  const [open, setOpen] = useState(false);
  // A copy of the site with no sign-in has no personal trees to pin to.
  if (account.status === 'unconfigured') return null;

  const on = trees?.filter((tree) => tree.branches.includes(slug)).length ?? 0;

  return (
    <>
      <button
        type="button"
        className="pin-button"
        aria-haspopup="dialog"
        data-pinned={on > 0 || undefined}
        onClick={() => setOpen(true)}
      >
        {on > 0 ? `Pinned to ${on === 1 ? 'your tree' : `${on} of your trees`}` : 'Pin to a tree'}
      </button>
      {open && (
        <Dialog label="Pin to a tree" onClose={() => setOpen(false)}>
          {(close) =>
            account.status === 'signedIn' ? (
              <PinTo slug={slug} title={title} close={close} />
            ) : account.status === 'loading' ? (
              <p className="account__lead">Loading…</p>
            ) : (
              <>
                <p className="account__lead">
                  Sign in to pin <strong>{title}</strong> to a tree of your own.
                </p>
                <SignInForm />
              </>
            )
          }
        </Dialog>
      )}
    </>
  );
}
