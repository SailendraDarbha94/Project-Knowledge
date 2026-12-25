'use client';

import { storylineCount, TREE_LIMITS, type PersonalTreeSummary } from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Note, SignInForm, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { personalTreeHref } from '@/lib/links';
import { Dialog } from './Dialog';
import { useTrees } from './TreesProvider';

export const storylinesWord = (count: number) =>
  `${count} ${count === 1 ? 'storyline' : 'storylines'}`;

export const entriesWord = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;

/** Names a new tree and makes it. Tells the caller which tree was made. */
export function NewTreeForm({
  label = 'Make a tree',
  onCreated,
}: {
  label?: string;
  onCreated: (tree: PersonalTreeSummary) => void | Promise<void>;
}) {
  const { create } = useTrees();
  const [title, setTitle] = useState('');
  const task = useTask();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      if (!title.trim()) throw new Error('Give the tree a name first.');
      const created = await create(title);
      setTitle('');
      await onCreated(created);
    });
  };

  return (
    <form className="account__form" onSubmit={submit} noValidate>
      <label>
        Name of the new tree
        <input
          name="title"
          autoComplete="off"
          required
          maxLength={TREE_LIMITS.titleChars}
          placeholder="What I follow"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <Note message={task.message} />
      <button type="submit" className="account__primary" disabled={task.busy}>
        {label}
      </button>
    </form>
  );
}

/** What stands in for the list while it cannot be shown. Null once there is a list. */
export function TreesPending() {
  const { trees, failed, reload } = useTrees();
  if (trees) return null;
  if (failed) {
    return (
      <p className="account__note" data-kind="error" role="alert">
        Your trees could not be loaded.{' '}
        <button type="button" onClick={reload}>
          Try again
        </button>
      </p>
    );
  }
  return <p className="account__lead">Loading…</p>;
}

function MyTrees({ close }: { close: () => void }) {
  const { trees } = useTrees();
  const router = useRouter();

  return (
    <>
      <h2>My trees</h2>
      <p className="account__lead">
        A tree of your own holds the public storylines you choose to follow and the ones you
        write yourself, up to {TREE_LIMITS.branches} on each. Only you can see it, and the people
        you share it with, unless you publish it in the community tab.
      </p>
      <TreesPending />
      {trees && trees.length > 0 && (
        <ul className="tree-list">
          {trees.map((tree) => (
            <li key={tree.id}>
              <Link href={personalTreeHref(tree)} onClick={close}>
                <strong>{tree.title}</strong>
                <small>
                  {storylinesWord(storylineCount(tree))}
                  {tree.takenDown ? ' · taken down' : tree.readerCount ? ' · shared' : ''}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {trees &&
        (trees.length < TREE_LIMITS.trees ? (
          <NewTreeForm
            onCreated={(tree) => {
              close();
              router.push(personalTreeHref(tree));
            }}
          />
        ) : (
          <p className="account__lead">
            You have {TREE_LIMITS.trees} trees, which is the most an account can keep. Delete
            one to make another.
          </p>
        ))}
    </>
  );
}

/** The reader's own trees, or the way in when nobody is signed in. */
export function TreesDialog({ onClose }: { onClose: () => void }) {
  const { account } = useAccount();
  return (
    <Dialog label="My trees" onClose={onClose}>
      {(close) =>
        account.status === 'signedIn' ? (
          <MyTrees close={close} />
        ) : account.status === 'loading' ? (
          <p className="account__lead">Loading…</p>
        ) : (
          <>
            <p className="account__lead">
              Sign in to keep trees of your own, with the storylines you choose and the ones you
              write, and to see the trees others share with you.
            </p>
            <SignInForm />
          </>
        )
      }
    </Dialog>
  );
}

/**
 * "My trees" in the header, beside the realms. Hidden on a copy of the site
 * that has no sign-in, where nobody could have a tree.
 */
export function MyTreesButton({ current }: { current: boolean }) {
  const { account } = useAccount();
  const [open, setOpen] = useState(false);
  if (account.status === 'unconfigured') return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-current={current ? 'true' : undefined}
        onClick={() => setOpen(true)}
      >
        My trees
      </button>
      {open && <TreesDialog onClose={() => setOpen(false)} />}
    </>
  );
}
