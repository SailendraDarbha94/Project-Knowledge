'use client';

import type { TreeInvitation } from '@yggdrasil/shared';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useTrees } from './TreesProvider';

/** What accepting an invitation gives away. Said wherever one can be accepted. */
export const acceptingShows = (invitation: TreeInvitation) =>
  `If you accept, @${invitation.ownerHandle} sees your handle.`;

/** The two answers to an invitation. */
export function AnswerInvitation({
  invitation,
  onAccepted,
}: {
  invitation: TreeInvitation;
  onAccepted: () => void;
}) {
  const { accept, leave } = useTrees();
  const task = useTask();

  return (
    <>
      <button
        type="button"
        disabled={task.busy}
        onClick={() =>
          void task.run(async () => {
            await accept(invitation.id);
            onAccepted();
          })
        }
      >
        Accept
      </button>
      {/* Whoever sent it is not told. */}
      <button
        type="button"
        disabled={task.busy}
        onClick={() => void task.run(() => leave(invitation.id))}
      >
        No thanks
      </button>
      <Note message={task.message} />
    </>
  );
}
