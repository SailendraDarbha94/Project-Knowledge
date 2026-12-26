'use client';

import {
  handleSchema,
  MAX_BLOCKED,
  NODE_ORDERS,
  type NodeOrder,
  type Restriction,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTrees } from '@/components/trees/TreesProvider';
import {
  LOW_POWER_SETTINGS,
  setLowPowerSetting,
  useLowPower,
  type LowPowerSetting,
} from '@/components/universe/power';
import { authEmulatorUrl } from '@/lib/account/config';
import { formatMoment } from '@/lib/format';
import { fetchQueue } from '@/lib/moderation/api';
import { useAccount, type AccountState } from './AccountProvider';
import { ObjectTo } from './ObjectTo';

type SignedIn = Extract<AccountState, { status: 'signedIn' }>;

/** What the dialog last told the person: a problem, or a plain confirmation. */
type Message = { kind: 'error' | 'info'; text: string } | null;

/**
 * Runs one action at a time for a form: disables it while busy and reports the
 * outcome in words: `done`, or what the work itself has to say.
 */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const run = async (work: () => Promise<string | void>, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = (await work()) ?? done;
      if (text) setMessage({ kind: 'info', text });
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Something went wrong. Try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return { busy, message, run, clear: () => setMessage(null) };
}

export function Note({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p
      className="account__note"
      data-kind={message.kind}
      role={message.kind === 'error' ? 'alert' : 'status'}
    >
      {message.text}
    </p>
  );
}

export function SignInForm() {
  const { signIn, signUp, resetPassword } = useAccount();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const task = useTask();
  const creating = mode === 'signUp';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(() => (creating ? signUp(email, password) : signIn(email, password)));
  };

  const forgot = () => {
    if (!email) {
      void task.run(async () => {
        throw new Error('Type your email address first, then choose "Forgot password?".');
      });
      return;
    }
    // The same words whether or not the address has an account, so this
    // cannot be used to find out who is registered.
    void task.run(
      () => resetPassword(email),
      'If that address has an account, a reset link is on its way.',
    );
  };

  return (
    <>
      <h2>{creating ? 'Create your account' : 'Sign in'}</h2>
      <p className="account__lead">
        Reading needs no account. You will need one to contribute.
      </p>
      <form className="account__form" onSubmit={submit}>
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete={creating ? 'new-password' : 'current-password'}
            required
            minLength={creating ? 8 : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {creating && <small>At least 8 characters.</small>}
        </label>
        <Note message={task.message} />
        <button type="submit" className="account__primary" disabled={task.busy}>
          {creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <div className="account__links">
        <button
          type="button"
          onClick={() => {
            setMode(creating ? 'signIn' : 'signUp');
            task.clear();
          }}
        >
          {creating ? 'Have an account? Sign in' : 'New here? Create an account'}
        </button>
        {!creating && (
          <button type="button" onClick={forgot} disabled={task.busy}>
            Forgot password?
          </button>
        )}
      </div>
    </>
  );
}

function HandleRow({ handle }: { handle: string }) {
  const { rename } = useAccount();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(handle);
  const task = useTask();

  if (!editing) {
    return (
      <div className="account__row">
        <dt>Handle</dt>
        <dd>
          @{handle}
          <button
            type="button"
            onClick={() => {
              setDraft(handle);
              task.clear();
              setEditing(true);
            }}
          >
            Change
          </button>
        </dd>
      </div>
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      await rename(draft);
      setEditing(false);
    });
  };

  return (
    <div className="account__row account__row--editing">
      <dt>Handle</dt>
      <dd>
        <form className="account__handle" onSubmit={save}>
          <label>
            <span className="sr-only">New handle</span>
            <span aria-hidden>@</span>
            <input
              name="handle"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              maxLength={24}
              value={draft}
              onChange={(event) => setDraft(event.target.value.toLowerCase())}
            />
          </label>
          <button type="submit" disabled={task.busy}>
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={task.busy}>
            Cancel
          </button>
        </form>
        <small>3 to 24 lower-case letters, digits or underscores.</small>
        <Note message={task.message} />
      </dd>
    </div>
  );
}

const NODE_ORDER_LABELS: Record<NodeOrder, string> = {
  newest_at_trunk: 'Newest at the trunk',
  newest_at_tip: 'Newest at the tip',
};

function NodeOrderRow({ nodeOrder }: { nodeOrder: NodeOrder }) {
  const { setNodeOrder } = useAccount();
  const task = useTask();

  return (
    <div className="account__row account__row--editing">
      <dt>Branches</dt>
      <dd>
        <label>
          <span className="sr-only">Which way branches run</span>
          <select
            value={nodeOrder}
            disabled={task.busy}
            onChange={(event) => {
              const next = event.target.value as NodeOrder;
              void task.run(() => setNodeOrder(next));
            }}
          >
            {NODE_ORDERS.map((order) => (
              <option key={order} value={order}>
                {NODE_ORDER_LABELS[order]}
              </option>
            ))}
          </select>
        </label>
        <small>
          {nodeOrder === 'newest_at_tip'
            ? 'Each storyline grows outward: the oldest entry by the trunk, the newest at the end.'
            : 'Where things stand sits by the trunk, and the past runs out to the end.'}
        </small>
        <Note message={task.message} />
      </dd>
    </div>
  );
}

function SparklesRow({ sparkles }: { sparkles: boolean }) {
  const { setSparkles } = useAccount();
  const task = useTask();

  return (
    <div className="account__row account__row--editing">
      <dt>Sparkles</dt>
      <dd>
        <label>
          <span className="sr-only">Sparkles around the tree</span>
          <select
            value={sparkles ? 'on' : 'off'}
            disabled={task.busy}
            onChange={(event) => {
              const next = event.target.value === 'on';
              void task.run(() => setSparkles(next));
            }}
          >
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
        <small>
          The small lights that drift around the branches. They are decoration and mean
          nothing.
        </small>
        <Note message={task.message} />
      </dd>
    </div>
  );
}

const LOW_POWER_LABELS: Record<LowPowerSetting, string> = {
  auto: 'Automatic',
  on: 'On',
  off: 'Off',
};

/** Unlike the rows above it, this one is about the device, so it is kept in this browser. */
function LowPowerRow() {
  const { setting, low } = useLowPower();

  return (
    <div className="account__row account__row--editing">
      <dt>Low power</dt>
      <dd>
        <label>
          <span className="sr-only">Low power mode</span>
          <select
            value={setting}
            onChange={(event) => setLowPowerSetting(event.target.value as LowPowerSetting)}
          >
            {LOW_POWER_SETTINGS.map((option) => (
              <option key={option} value={option}>
                {LOW_POWER_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <small>
          {setting === 'auto'
            ? low
              ? 'On right now, because the tree was running slowly.'
              : 'Comes on by itself when the tree runs slowly, such as while you share your screen on a call.'
            : setting === 'on'
              ? 'The tree is drawn less sharply and less often, and without sparkles.'
              : 'The tree is always drawn in full detail.'}{' '}
          Kept on this device.
        </small>
      </dd>
    </div>
  );
}

/** The people this person blocked, with the way to block somebody and to let them back. */
function BlockedRow() {
  const { blocked: handles, loadBlocked, block, unblock } = useTrees();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const task = useTask();

  useEffect(() => {
    loadBlocked().catch(() => setFailed(true));
  }, [loadBlocked]);

  if (!open || !handles) {
    return (
      <div className="account__row">
        <dt>Blocked</dt>
        <dd>
          {!handles
            ? failed
              ? 'Could not load'
              : 'Loading…'
            : handles.length === 0
              ? 'Nobody'
              : `${handles.length} ${handles.length === 1 ? 'person' : 'people'}`}
          {handles && (
            <button type="button" onClick={() => setOpen(true)}>
              {handles.length === 0 ? 'Block someone' : 'Change'}
            </button>
          )}
        </dd>
      </div>
    );
  }

  const add = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      const wanted = handleSchema.safeParse(draft.trim().replace(/^@/, '').toLowerCase());
      if (!wanted.success) {
        throw new Error('A handle is 3 to 24 lower-case letters, digits or underscores.');
      }
      await block(wanted.data);
      setDraft('');
    });
  };

  return (
    <div className="account__row account__row--editing">
      <dt>Blocked</dt>
      <dd>
        {handles.length > 0 && (
          <ul className="account__people">
            {handles.map((handle) => (
              <li key={handle}>
                @{handle}
                <button
                  type="button"
                  disabled={task.busy}
                  onClick={() => void task.run(() => unblock(handle))}
                >
                  Unblock<span className="sr-only"> @{handle}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {handles.length < MAX_BLOCKED && (
          <form className="account__handle" onSubmit={add} noValidate>
            <label>
              <span className="sr-only">Handle of the person to block</span>
              <span aria-hidden>@</span>
              <input
                name="block"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <button type="submit" disabled={task.busy}>
              Block
            </button>
            <button type="button" disabled={task.busy} onClick={() => setOpen(false)}>
              Close
            </button>
          </form>
        )}
        <small>
          You do not see what somebody you block publishes or writes in the community tab, and
          they cannot like or comment on what you publish. You cannot share trees with each other,
          and what you shared before stops being shared. They are not told.
        </small>
        <Note message={task.message} />
      </dd>
    </div>
  );
}

/** For somebody who looks after the site: how much waits for them, and the way there. */
function ReportsRow({ onLeave }: { onLeave: () => void }) {
  const { idToken } = useAccount();
  const [waiting, setWaiting] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    idToken()
      .then(fetchQueue)
      .then(
        ({ items, more }) => {
          if (cancelled) return;
          setWaiting(
            items.length === 0 ? 'Nothing waiting' : `${items.length}${more ? '+' : ''} waiting`,
          );
        },
        () => {
          if (!cancelled) setWaiting('Could not load');
        },
      );
    return () => {
      cancelled = true;
    };
  }, [idToken]);

  return (
    <div className="account__row">
      <dt>Reports</dt>
      <dd>
        {waiting ?? 'Loading…'}
        <Link href="/moderation" onClick={onLeave}>
          Open
        </Link>
      </dd>
    </div>
  );
}

/** Tells somebody that their account is suspended, why, and what they can still do. */
function Suspended({ suspension }: { suspension: Restriction }) {
  return (
    <p className="account__note" data-kind="error" role="alert">
      Your account has been suspended since {formatMoment(suspension.since)}. The reason given:
      “{suspension.reason}” You can read, and delete what is yours, but not add or change
      anything. Nobody else sees the trees you shared or published, or your comments.
      <ObjectTo />
    </p>
  );
}

export function ConfirmEmail({ email }: { email: string }) {
  const { resendVerification, recheck } = useAccount();
  const task = useTask();

  // Once the address is confirmed this whole section disappears, so only the
  // "not yet" case needs words.
  const check = () =>
    void task.run(async () => {
      if (!(await recheck())) {
        throw new Error('Not confirmed yet. Open the link in the email first.');
      }
    });

  return (
    <section className="account__confirm">
      <h3>Confirm your email</h3>
      <p>
        We sent a link to <strong>{email}</strong>. Open it, then come back here.
      </p>
      {authEmulatorUrl && (
        <p>
          Local test mode: no email is sent. The link is printed in the emulator’s
          terminal.
        </p>
      )}
      <div className="account__links">
        <button type="button" onClick={check} disabled={task.busy}>
          I’ve confirmed it
        </button>
        <button
          type="button"
          disabled={task.busy}
          onClick={() =>
            void task.run(resendVerification, 'Sent. Check your inbox and spam folder.')
          }
        >
          Send the link again
        </button>
      </div>
      <Note message={task.message} />
    </section>
  );
}

/** What deleting removes, and the password that confirms it. */
function DeleteAccountForm({
  email,
  onDeleted,
  onCancel,
}: {
  email: string;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  const { account, deleteAccount, resetPassword } = useAccount();
  const [password, setPassword] = useState('');
  const task = useTask();
  const suspended = account.status === 'signedIn' && Boolean(account.me?.suspension);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      await deleteAccount(password);
      onDeleted();
    });
  };

  return (
    <section
      className="account__delete"
      // It opens at the foot of a long dialog; bring all of it into view.
      ref={(element) => element?.scrollIntoView({ block: 'nearest' })}
    >
      <h3>Delete your account</h3>
      <p>
        This removes your handle and settings, your own trees, what you published, your likes
        and comments, the suggestions and reports you have sent, and your email address and
        password. It happens at once and cannot be undone.
        {suspended &&
          ' The suspension stays: an account made with this email address later starts out suspended.'}
      </p>
      <form className="account__form" onSubmit={submit}>
        <label>
          Your password, to confirm
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <Note message={task.message} />
        <button type="submit" className="account__primary" data-danger disabled={task.busy}>
          {task.busy ? 'Deleting…' : 'Delete my account'}
        </button>
      </form>
      <div className="account__links">
        <button type="button" onClick={onCancel} disabled={task.busy}>
          Keep my account
        </button>
        <button
          type="button"
          disabled={task.busy}
          onClick={() =>
            void task.run(
              () => resetPassword(email),
              'A reset link is on its way. Sign in with the new password, then come back here.',
            )
          }
        >
          Forgot password?
        </button>
      </div>
    </section>
  );
}

function AccountView({
  account,
  startDeleting,
  onDeleted,
  onLeave,
}: {
  account: SignedIn;
  startDeleting: boolean;
  onDeleted: () => void;
  /** Closes the dialog on the way to another page. */
  onLeave: () => void;
}) {
  const { signOut, recheck } = useAccount();
  const [deleting, setDeleting] = useState(startDeleting);
  const task = useTask();

  return (
    <>
      <h2>Your account</h2>
      {account.me?.suspension && <Suspended suspension={account.me.suspension} />}
      <dl className="account__details">
        {account.me ? (
          <HandleRow handle={account.me.handle} />
        ) : (
          <div className="account__row">
            <dt>Handle</dt>
            <dd>{account.meFailed ? 'Could not load' : 'Loading…'}</dd>
          </div>
        )}
        <div className="account__row">
          <dt>Email</dt>
          <dd>
            {account.email}
            <span className="account__tag" data-ok={account.emailVerified || undefined}>
              {account.emailVerified ? 'Confirmed' : 'Not confirmed'}
            </span>
          </dd>
        </div>
        {account.me && (
          <div className="account__row">
            <dt>Trust</dt>
            <dd>{account.me.trustPoints} points</dd>
          </div>
        )}
        {account.me && <NodeOrderRow nodeOrder={account.me.nodeOrder} />}
        {account.me && <SparklesRow sparkles={account.me.sparkles} />}
        <LowPowerRow />
        {account.me && <BlockedRow />}
        {account.me?.moderator && <ReportsRow onLeave={onLeave} />}
      </dl>
      {account.meFailed && (
        <p className="account__note" data-kind="error" role="alert">
          You are signed in, but the server could not be reached for your account.{' '}
          <button
            type="button"
            disabled={task.busy}
            onClick={() =>
              void task.run(async () => {
                await recheck();
              })
            }
          >
            Try again
          </button>
        </p>
      )}
      {!account.emailVerified && <ConfirmEmail email={account.email} />}
      <Note message={task.message} />
      {deleting ? (
        <DeleteAccountForm
          email={account.email}
          onDeleted={onDeleted}
          onCancel={() => setDeleting(false)}
        />
      ) : (
        <div className="account__links">
          <button type="button" onClick={() => void task.run(signOut)} disabled={task.busy}>
            Sign out
          </button>
          <button type="button" onClick={() => setDeleting(true)} disabled={task.busy}>
            Delete account
          </button>
        </div>
      )}
    </>
  );
}

function Deleted({ onClose }: { onClose: () => void }) {
  return (
    <>
      <h2>Your account is deleted</h2>
      <p className="account__lead" role="status">
        Your account and everything in it are gone. You can go on reading without one.
      </p>
      <button type="button" className="account__primary" onClick={onClose}>
        Close
      </button>
    </>
  );
}

function NotSetUp() {
  return (
    <>
      <h2>Sign-in is not set up</h2>
      <p className="account__lead">
        This copy of the site has no Firebase project connected, so it is read-only. The
        README explains how to connect one, or how to try sign-in with the local emulator.
      </p>
    </>
  );
}

export function AccountDialog({
  startDeleting = false,
  onClose,
}: {
  /** Opens at the question whether to delete the account, once somebody is signed in. */
  startDeleting?: boolean;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const [deleted, setDeleted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  // A modal <dialog> traps focus, closes on Escape and makes the page behind inert.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  let body: ReactNode;
  if (account.status === 'unconfigured') body = <NotSetUp />;
  else if (account.status === 'signedIn') {
    body = (
      <AccountView
        account={account}
        startDeleting={startDeleting}
        onDeleted={() => setDeleted(true)}
        onLeave={() => dialog.current?.close()}
      />
    );
  } else if (deleted) body = <Deleted onClose={() => dialog.current?.close()} />;
  else body = <SignInForm />;

  return (
    <dialog
      ref={dialog}
      className="account"
      aria-label="Account"
      onClose={onClose}
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      // The node overlay listens for Escape and the arrow keys on the window.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="account__panel">{body}</div>
      <button
        type="button"
        className="overlay__close"
        aria-label="Close"
        onClick={() => dialog.current?.close()}
      >
        ×
      </button>
    </dialog>
  );
}
