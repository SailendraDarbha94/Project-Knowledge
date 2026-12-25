'use client';

import { handleSchema, TREE_LIMITS, type PersonalTreeSummary } from '@yggdrasil/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmEmail, Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { useTrees } from './TreesProvider';

/** Who a tree is shared with, and the way to add somebody by their handle or take them off. */
export function ShareTree({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
  const { account } = useAccount();
  const { readers, share, unshare } = useTrees();
  const [handles, setHandles] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [handle, setHandle] = useState('');
  const task = useTask();

  useEffect(() => {
    let cancelled = false;
    readers(tree.id).then(
      ({ items }) => {
        if (!cancelled) setHandles(items.map((reader) => reader.handle));
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [readers, tree.id]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      // People write a handle with its @, and phones like to capitalise it.
      const wanted = handleSchema.safeParse(handle.trim().replace(/^@/, '').toLowerCase());
      if (!wanted.success) {
        throw new Error('A handle is 3 to 24 lower-case letters, digits or underscores.');
      }
      const { items } = await share(tree.id, wanted.data);
      setHandles(items.map((reader) => reader.handle));
      setHandle('');
    });
  };

  const remove = (who: string) =>
    void task.run(async () => {
      const { items } = await unshare(tree.id, who);
      setHandles(items.map((reader) => reader.handle));
    });

  return (
    <>
      <h2>Share this tree</h2>
      <p className="account__lead">
        {tree.takenDown ? (
          <>
            <strong>{tree.title}</strong> was taken down, so it cannot be shared. The people below
            cannot see it either.
          </>
        ) : (
          <>
            The people you add can read everything on <strong>{tree.title}</strong>, also what you
            write on it later. They cannot change it.
          </>
        )}
      </p>
      {tree.takenDown ? null : account.status === 'signedIn' && !account.emailVerified ? (
        <ConfirmEmail email={account.email} />
      ) : (
        <form className="account__form" onSubmit={submit} noValidate>
          <div className="tree-edit__title">
            <label>
              Their handle
              <input
                name="handle"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="@handle"
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
              />
            </label>
            <button type="submit" disabled={task.busy}>
              Share
            </button>
          </div>
          <small>
            They find it in the header under “Shared trees”. No message is sent, so tell them
            yourself.
          </small>
          <Note message={task.message} />
        </form>
      )}
      <h3>
        Shared with <small>{handles && `${handles.length} of ${TREE_LIMITS.readers}`}</small>
      </h3>
      {!handles && (
        <p className="account__lead" role={failed ? 'alert' : undefined}>
          {failed ? 'The list could not be loaded. Close this and try again.' : 'Loading…'}
        </p>
      )}
      {handles?.length === 0 && <p className="account__lead">Nobody yet. Only you can see it.</p>}
      {handles && handles.length > 0 && (
        <ul className="tree-list">
          {handles.map((who) => (
            <li key={who} className="tree-list__row">
              <strong>@{who}</strong>
              <button type="button" disabled={task.busy} onClick={() => remove(who)}>
                Stop sharing<span className="sr-only"> with @{who}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="account__primary" onClick={close}>
        Done
      </button>
    </>
  );
}
