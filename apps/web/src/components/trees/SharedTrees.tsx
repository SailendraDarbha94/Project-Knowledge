'use client';

import type { PersonalTreeSummary } from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { personalTreeHref } from '@/lib/links';
import { Dialog } from './Dialog';
import { ReportForm } from './ReportForm';
import { storylinesWord } from './TreesDialog';
import { useTrees } from './TreesProvider';

/** Tells what is wrong with a tree that somebody shared. */
export function ReportTree({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
  const { report } = useTrees();
  return (
    <ReportForm
      title="Report this tree"
      lead={
        <>
          For something that should not be here: abuse, private information about somebody, or
          anything unlawful. Whoever shared <strong>{tree.title}</strong> is not told.
        </>
      }
      sent="Thank you. The people who run this site will look at it. The tree stays on your list until you remove it."
      send={(reason) => report(tree.id, reason)}
      close={close}
    />
  );
}

/** Takes a tree that somebody shared off the reader's list. */
export function LeaveTree({
  tree,
  sharedBy,
  close,
}: {
  tree: PersonalTreeSummary;
  sharedBy: string;
  close: () => void;
}) {
  const { leave } = useTrees();
  const router = useRouter();
  const task = useTask();

  return (
    <>
      <h2>Remove from my list</h2>
      <p className="account__lead">
        You will no longer see <strong>{tree.title}</strong>. Only @{sharedBy} can share it with
        you again.
      </p>
      <Note message={task.message} />
      <button
        type="button"
        className="account__primary"
        disabled={task.busy}
        onClick={() =>
          void task.run(async () => {
            await leave(tree.id);
            close();
            router.push('/');
          })
        }
      >
        Remove it
      </button>
      <div className="account__links">
        <button type="button" disabled={task.busy} onClick={close}>
          Keep it
        </button>
      </div>
    </>
  );
}

/** Keeps a person away from the reader: the one who shared a tree, published one or commented on one. */
export function BlockPerson({
  handle,
  onBlocked,
  close,
}: {
  handle: string;
  /** Leaves what they made, which the reader no longer sees. */
  onBlocked: () => void;
  close: () => void;
}) {
  const { block } = useTrees();
  const task = useTask();

  return (
    <>
      <h2>Block @{handle}</h2>
      <p className="account__lead">
        You will no longer see what <strong>@{handle}</strong> publishes or writes in the
        community tab, and they cannot like or comment on what you publish. Neither of you can
        share a tree with the other, and what you share now stops being shared. They are not told.
        You can unblock them in your account.
      </p>
      <Note message={task.message} />
      <button
        type="button"
        className="account__primary"
        disabled={task.busy}
        onClick={() =>
          void task.run(async () => {
            await block(handle);
            onBlocked();
          })
        }
      >
        Block
      </button>
      <div className="account__links">
        <button type="button" disabled={task.busy} onClick={close}>
          Cancel
        </button>
      </div>
    </>
  );
}

function SharedTrees({ close }: { close: () => void }) {
  const { shared, reloadShared } = useTrees();
  // Somebody may have shared another one since the page was opened.
  useEffect(reloadShared, [reloadShared]);

  return (
    <>
      <h2>Shared trees</h2>
      <p className="account__lead">
        Trees other people put together and share with you. Nobody has reviewed what they wrote on
        them.
      </p>
      {shared?.length === 0 && (
        <p className="account__lead">Nobody shares a tree with you any more.</p>
      )}
      {shared && shared.length > 0 && (
        <ul className="tree-list">
          {shared.map((tree) => (
            <li key={tree.id}>
              <Link href={personalTreeHref(tree)} onClick={close}>
                <strong>{tree.title}</strong>
                <small>
                  @{tree.ownerHandle} · {storylinesWord(tree.storylineCount)}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** "Shared trees" in the header, once somebody shares one with the reader. */
export function SharedTreesButton({ current }: { current: boolean }) {
  const { account } = useAccount();
  const { shared } = useTrees();
  const [open, setOpen] = useState(false);
  if (account.status !== 'signedIn') return null;
  if (!open && !current && !shared?.length) return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-current={current ? 'true' : undefined}
        onClick={() => setOpen(true)}
      >
        Shared trees
      </button>
      {open && (
        <Dialog label="Shared trees" onClose={() => setOpen(false)}>
          {(close) => <SharedTrees close={close} />}
        </Dialog>
      )}
    </>
  );
}
