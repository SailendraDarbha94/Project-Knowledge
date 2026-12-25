'use client';

import type { Decision, ReportedSubject, SubjectKind } from '@yggdrasil/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AccountDialog, Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { formatMoment } from '@/lib/format';
import {
  decideAccount,
  fetchDecisions,
  fetchQueue,
  type SubjectRef,
} from '@/lib/moderation/api';
import { explainTreeError } from '@/lib/trees/api';
import { Review } from './Review';

/** What each kind of thing that can be reported is called. */
export const KIND_WORDS: Record<SubjectKind, string> = {
  shared_tree: 'Shared tree',
  community_tree: 'Published tree',
  community_comment: 'Comment',
};

const ACTION_WORDS: Record<Decision['action'], string> = {
  dismiss: 'Reports dismissed',
  take_down: 'Taken down',
  put_back: 'Put back',
  suspend: 'Account suspended',
  reinstate: 'Account reinstated',
};

const reportsWord = (count: number) => `${count} ${count === 1 ? 'report' : 'reports'}`;

/** Something fetched for this page, and the way to ask for it again. */
export function useAnswer<T>(load: (token: string) => Promise<T>) {
  const { idToken } = useAccount();
  const [answer, setAnswer] = useState<{ value: T | null; error: string | null }>({
    value: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    idToken()
      .then(load)
      .then(
        (value) => {
          if (!cancelled) setAnswer({ value, error: null });
        },
        (error: unknown) => {
          if (cancelled) return;
          const { message } = explainTreeError(error, 'There is no such report.');
          setAnswer((previous) => ({ ...previous, error: message }));
        },
      );
    return () => {
      cancelled = true;
    };
  }, [idToken, load, attempt]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  return { ...answer, reload };
}

/** What stands in for an answer while there is none, or says that it could not be refreshed. */
export function Pending({ answer }: { answer: ReturnType<typeof useAnswer<unknown>> }) {
  if (answer.error) {
    return (
      <p className="account__note" data-kind="error" role="alert">
        {answer.error}{' '}
        <button type="button" onClick={answer.reload}>
          Try again
        </button>
      </p>
    );
  }
  return answer.value === null ? <p className="desk__lead">Loading…</p> : null;
}

/** One reported thing in the queue. */
function Waiting({ item, onOpen }: { item: ReportedSubject; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="desk__item" onClick={onOpen}>
        <strong>{item.title}</strong>
        <small>
          {KIND_WORDS[item.kind]}
          {item.owner ? ` by @${item.owner.handle}` : ''}
          {item.owner?.suspension ? ' (suspended)' : ''} · {reportsWord(item.reports.length)}, the
          first on {formatMoment(item.reports[0].createdAt)}
        </small>
        <span>“{item.reports[0].reason}”</span>
      </button>
    </li>
  );
}

function Queue({ onOpen }: { onOpen: (subject: SubjectRef) => void }) {
  const queue = useAnswer(fetchQueue);

  return (
    <>
      <Pending answer={queue} />
      {queue.value?.items.length === 0 && (
        <p className="desk__lead">Nothing is waiting. What people report is listed here.</p>
      )}
      {queue.value && queue.value.items.length > 0 && (
        <ul className="desk__list">
          {queue.value.items.map((item) => (
            <Waiting key={item.id} item={item} onOpen={() => onOpen(item)} />
          ))}
        </ul>
      )}
      {queue.value?.more && (
        <p className="desk__lead">
          More are waiting than fit here. They come up as you decide about these.
        </p>
      )}
    </>
  );
}

/** A decision as it was recorded, for the log and for what came before a new one. */
export function DecisionText({ decision }: { decision: Decision }) {
  const { action, subject, account, moderator, reason, createdAt } = decision;
  return (
    <div>
      <strong>
        {ACTION_WORDS[action]}
        {subject ? `: ${subject.title}` : account ? `: @${account.handle}` : ''}
      </strong>
      <small>
        {formatMoment(createdAt)}
        {moderator ? ` by @${moderator}` : ''}
        {subject && account ? ` · its owner is @${account.handle}` : ''}
        {subject && account?.suspension ? ' (suspended)' : ''}
      </small>
      {reason && <span>“{reason}”</span>}
    </div>
  );
}

function Decided({ onOpen }: { onOpen: (subject: SubjectRef) => void }) {
  const { idToken } = useAccount();
  const first = useAnswer(fetchDecisions);
  const [earlier, setEarlier] = useState<{ items: Decision[]; nextBefore: string | null } | null>(
    null,
  );
  const task = useTask();
  const items = [...(first.value?.items ?? []), ...(earlier?.items ?? [])];
  const nextBefore = earlier ? earlier.nextBefore : (first.value?.nextBefore ?? null);

  const more = () =>
    void task.run(async () => {
      try {
        const page = await fetchDecisions(await idToken(), nextBefore!);
        setEarlier((shown) => ({
          items: [...(shown?.items ?? []), ...page.items],
          nextBefore: page.nextBefore,
        }));
      } catch (error) {
        throw explainTreeError(error, 'Those could not be found.');
      }
    });
  const reinstate = (accountId: string, handle: string) =>
    void task.run(async () => {
      try {
        await decideAccount(await idToken(), accountId, { action: 'reinstate', reason: '' });
      } catch (error) {
        throw explainTreeError(error, 'That could not be decided.');
      }
      setEarlier(null);
      first.reload();
    }, `@${handle} can use their account again.`);

  /** Undoing a suspension is offered once for each person, at the latest one. */
  const offered = new Set<string>();
  const canReinstate = ({ action, account }: Decision) => {
    if (action !== 'suspend' || !account?.suspension || offered.has(account.id)) return false;
    offered.add(account.id);
    return true;
  };

  return (
    <>
      <Pending answer={first} />
      <Note message={task.message} />
      {first.value && items.length === 0 && (
        <p className="desk__lead">Nothing has been decided yet.</p>
      )}
      {items.length > 0 && (
        <ul className="desk__list">
          {items.map((decision) => {
            const { subject, account } = decision;
            return (
              <li key={decision.id} className="desk__decision">
                <DecisionText decision={decision} />
                {subject && (
                  <button type="button" onClick={() => onOpen(subject)}>
                    Look again<span className="sr-only"> at {subject.title}</span>
                  </button>
                )}
                {account && canReinstate(decision) && (
                  <button
                    type="button"
                    disabled={task.busy}
                    onClick={() => reinstate(account.id, account.handle)}
                  >
                    Reinstate<span className="sr-only"> @{account.handle}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {nextBefore && (
        <button type="button" className="desk__more" disabled={task.busy} onClick={more}>
          Show earlier ones
        </button>
      )}
    </>
  );
}

function Desk() {
  const [tab, setTab] = useState<'waiting' | 'decided'>('waiting');
  const [open, setOpen] = useState<SubjectRef | null>(null);

  if (open) return <Review key={open.id} subject={open} onBack={() => setOpen(null)} />;
  return (
    <>
      <h1>Reports</h1>
      <div className="desk__tabs">
        <button type="button" aria-pressed={tab === 'waiting'} onClick={() => setTab('waiting')}>
          Waiting
        </button>
        <button type="button" aria-pressed={tab === 'decided'} onClick={() => setTab('decided')}>
          Decided
        </button>
      </div>
      {tab === 'waiting' ? <Queue onOpen={setOpen} /> : <Decided onOpen={setOpen} />}
    </>
  );
}

/**
 * The moderators' page: what people reported, and what was decided. To
 * anybody else it says only that it is not for them.
 */
export function Moderation() {
  const { account } = useAccount();
  const [signingIn, setSigningIn] = useState(false);
  const me = account.status === 'signedIn' ? account.me : null;

  if (me?.moderator) {
    return (
      <section className="desk" aria-label="Reports">
        <Desk />
      </section>
    );
  }
  return (
    <div className="notice">
      <h1>Reports</h1>
      <p>
        {account.status === 'loading' || (account.status === 'signedIn' && !me && !account.meFailed)
          ? 'Loading…'
          : account.status === 'signedIn' && !me
            ? 'The server could not be reached for your account. Reload the page to try again.'
            : 'This page is for the people who look after this site.'}
      </p>
      {account.status === 'signedOut' && (
        <button type="button" aria-haspopup="dialog" onClick={() => setSigningIn(true)}>
          Sign in
        </button>
      )}
      <Link href="/">Back to the world tree</Link>
      {/* Out of the notice, whose styles would reach into the dialog. */}
      {signingIn &&
        createPortal(<AccountDialog onClose={() => setSigningIn(false)} />, document.body)}
    </div>
  );
}
