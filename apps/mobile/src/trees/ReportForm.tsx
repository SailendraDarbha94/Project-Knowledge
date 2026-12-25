import { TREE_LIMITS } from '@yggdrasil/shared';
import { useState, type ReactNode } from 'react';
import { Field, Lead, Note, PrimaryButton, useTask } from '../forms';

/** Tells the people who run Yggdrasil what is wrong with something somebody else made. */
export function ReportForm({
  lead,
  sent,
  send,
  onDone,
}: {
  lead: ReactNode;
  /** What happens next, once it is sent. */
  sent: string;
  send: (reason: string) => Promise<void>;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(false);
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      if (!reason.trim()) throw new Error('Say briefly what is wrong.');
      await send(reason);
      setDone(true);
    });

  if (done) {
    return (
      <>
        <Lead>{sent}</Lead>
        <PrimaryButton label="Done" onPress={onDone} />
      </>
    );
  }

  return (
    <>
      <Lead>{lead}</Lead>
      <Field
        label="What is wrong"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={TREE_LIMITS.reportChars}
        hint={`${reason.length} / ${TREE_LIMITS.reportChars}`}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Sending…' : 'Send report'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
  );
}
