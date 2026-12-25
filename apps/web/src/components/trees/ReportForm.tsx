'use client';

import { TREE_LIMITS } from '@yggdrasil/shared';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';

/** Tells the people who run the site what is wrong with something somebody else made. */
export function ReportForm({
  title,
  lead,
  sent,
  send,
  close,
}: {
  title: string;
  lead: ReactNode;
  /** What happens next, once it is sent. */
  sent: string;
  send: (reason: string) => Promise<void>;
  close: () => void;
}) {
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(false);
  const task = useTask();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      if (!reason.trim()) throw new Error('Say briefly what is wrong.');
      await send(reason);
      setDone(true);
    });
  };

  if (done) {
    return (
      <>
        <h2>Report sent</h2>
        <p className="account__lead">{sent}</p>
        <button type="button" className="account__primary" onClick={close}>
          Done
        </button>
      </>
    );
  }

  return (
    <>
      <h2>{title}</h2>
      <p className="account__lead">{lead}</p>
      <form className="account__form" onSubmit={submit} noValidate>
        <label>
          What is wrong
          <textarea
            required
            rows={4}
            maxLength={TREE_LIMITS.reportChars}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <small>
            {reason.length} / {TREE_LIMITS.reportChars}
          </small>
        </label>
        <Note message={task.message} />
        <button type="submit" className="account__primary" disabled={task.busy}>
          Send report
        </button>
      </form>
    </>
  );
}
