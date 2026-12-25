'use client';

import {
  emailAddressSchema,
  handleSchema,
  inviteMailto,
  TREE_LIMITS,
  type PersonalTreeSummary,
  type SentInvite,
  type TreeReaders,
} from '@yggdrasil/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmEmail, Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { formatDay } from '@/lib/format';
import { personalTreeHref } from '@/lib/links';
import { useTrees } from './TreesProvider';

/**
 * Who a tree is shared with, and the way to add somebody, by their handle or
 * their email address, or take them off.
 */
export function ShareTree({ tree, close }: { tree: PersonalTreeSummary; close: () => void }) {
  const { account } = useAccount();
  const { readers, share, unshare, invite, uninvite } = useTrees();
  const [sharedWith, setSharedWith] = useState<TreeReaders | null>(null);
  const [failed, setFailed] = useState(false);
  const [whom, setWhom] = useState('');
  const task = useTask();

  useEffect(() => {
    let cancelled = false;
    readers(tree.id).then(
      (list) => {
        if (!cancelled) setSharedWith(list);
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
      const email = emailAddressSchema.safeParse(whom);
      if (email.success) {
        const { emailed, ...list } = await invite(tree.id, email.data);
        setSharedWith(list);
        setWhom('');
        return emailed
          ? `An invitation is on its way to ${email.data}.`
          : `${email.data} is invited, but no email was sent. Use “Write to them” below to tell them.`;
      }
      // People write a handle with its @, and phones like to capitalise it.
      const handle = handleSchema.safeParse(whom.trim().replace(/^@/, '').toLowerCase());
      if (!handle.success) {
        throw new Error(
          'That is neither an email address nor a handle, which is 3 to 24 letters, digits or underscores.',
        );
      }
      setSharedWith(await share(tree.id, handle.data));
      setWhom('');
      return `Shared with @${handle.data}.`;
    });
  };

  const stop = (work: () => Promise<TreeReaders>) =>
    void task.run(async () => setSharedWith(await work()));

  /** An invitation in the owner's own words, or nearly, from their own mail program. */
  const mailto = ({ email, expiresAt }: SentInvite) =>
    inviteMailto({
      email,
      title: tree.title,
      address: `${window.location.origin}${personalTreeHref(tree.id)}`,
      until: formatDay(expiresAt.slice(0, 10)),
    });
  const count = sharedWith && sharedWith.items.length + sharedWith.invited.length;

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
              Their handle or email address
              <input
                name="whom"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="@handle or name@example.com"
                value={whom}
                onChange={(event) => setWhom(event.target.value)}
              />
            </label>
            <button type="submit" disabled={task.busy}>
              Share
            </button>
          </div>
          <small>
            By handle, they are told the next time they open Yggdrasil. An email address gets an
            invitation, open for {TREE_LIMITS.inviteDays} days.
          </small>
          <Note message={task.message} />
        </form>
      )}
      <h3>
        Shared with <small>{sharedWith && `${count} of ${TREE_LIMITS.readers}`}</small>
      </h3>
      {!sharedWith && (
        <p className="account__lead" role={failed ? 'alert' : undefined}>
          {failed ? 'The list could not be loaded. Close this and try again.' : 'Loading…'}
        </p>
      )}
      {count === 0 && <p className="account__lead">Nobody yet. Only you can see it.</p>}
      {sharedWith && count !== 0 && (
        <ul className="tree-list">
          {sharedWith.items.map(({ handle }) => (
            <li key={handle} className="tree-list__row">
              <strong>@{handle}</strong>
              <button
                type="button"
                disabled={task.busy}
                onClick={() => stop(() => unshare(tree.id, handle))}
              >
                Stop sharing<span className="sr-only"> with @{handle}</span>
              </button>
            </li>
          ))}
          {sharedWith.invited.map((sent) => (
            <li key={sent.id} className="tree-list__row">
              <span>
                <strong>{sent.email}</strong>
                <small>Invited · open until {formatDay(sent.expiresAt.slice(0, 10))}</small>
              </span>
              <span className="tree-list__actions">
                <a href={mailto(sent)}>
                  Write to them<span className="sr-only"> at {sent.email}</span>
                </a>
                <button
                  type="button"
                  disabled={task.busy}
                  onClick={() => stop(() => uninvite(tree.id, sent.id))}
                >
                  Take back<span className="sr-only"> the invitation to {sent.email}</span>
                </button>
              </span>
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
