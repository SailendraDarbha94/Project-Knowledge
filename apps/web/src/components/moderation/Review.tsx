'use client';

import {
  DECISION_REASON_CHARS,
  type AccountAction,
  type SubjectAction,
  type SubjectBlock,
  type SubjectReview,
} from '@yggdrasil/shared';
import { useCallback, useState } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { formatDay, formatMoment } from '@/lib/format';
import {
  decideAccount,
  decideSubject,
  fetchReview,
  type SubjectRef,
} from '@/lib/moderation/api';
import { explainTreeError } from '@/lib/trees/api';
import { DecisionText, KIND_WORDS, Pending, useAnswer } from './Moderation';

/** What was written, laid out as text. Links are shown whole, so it is plain where they lead. */
function Blocks({ blocks }: { blocks: SubjectBlock[] }) {
  if (blocks.length === 0) return <p className="desk__lead">Nothing is written on it.</p>;
  return (
    <div className="desk__blocks">
      {blocks.map((block, index) => (
        <article key={index}>
          {block.part && block.part !== blocks[index - 1]?.part && <h4>{block.part}</h4>}
          {(block.heading || block.date) && (
            <h5>
              {block.heading}
              {block.date && <small> {formatDay(block.date)}</small>}
            </h5>
          )}
          {block.lines.map((line, at) => (
            <p key={at}>
              {line.date && <small>{formatDay(line.date)} </small>}
              {line.text}
              {line.sourceUrl && (
                <a href={line.sourceUrl} target="_blank" rel="nofollow noopener noreferrer">
                  {line.sourceUrl}
                </a>
              )}
            </p>
          ))}
        </article>
      ))}
    </div>
  );
}

/** What can be decided, with the reason to give for it. */
function Decide({ review, onDecided }: { review: SubjectReview; onDecided: () => void }) {
  const { idToken } = useAccount();
  const [reason, setReason] = useState('');
  const task = useTask();
  const { current, owner, reports } = review;
  const who = owner ? `@${owner.handle}` : 'its owner';

  const decide = (work: (token: string) => Promise<void>, needsReason: boolean, done: string) =>
    void task.run(async () => {
      if (needsReason && !reason.trim()) {
        throw new Error(`Write the reason first: ${who} is shown it.`);
      }
      try {
        await work(await idToken());
      } catch (error) {
        throw explainTreeError(error, `Write a reason of up to ${DECISION_REASON_CHARS} characters.`);
      }
      setReason('');
      onDecided();
    }, done);
  const about = (action: SubjectAction, done: string) =>
    decide(
      (token) => decideSubject(token, review, { action, reason }),
      action === 'take_down',
      done,
    );
  const person = (action: AccountAction, done: string) =>
    decide(
      (token) => decideAccount(token, owner!.id, { action, reason }),
      action === 'suspend',
      done,
    );

  return (
    <div className="desk__decide">
      <label>
        Reason
        <textarea
          rows={3}
          maxLength={DECISION_REASON_CHARS}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <small>
          Needed to take something down or to suspend an account: {who} is shown these words. For
          anything else it is only kept with the decision.
        </small>
      </label>
      <Note message={task.message} />
      <div className="desk__actions">
        {reports.length > 0 && (
          <button
            type="button"
            disabled={task.busy}
            onClick={() => about('dismiss', 'Dismissed. Nothing changed for anybody.')}
          >
            {current?.takenDown ? 'Leave it down' : 'Leave it up'}
          </button>
        )}
        {current && !current.takenDown && (
          <button
            type="button"
            data-danger
            disabled={task.busy}
            onClick={() => about('take_down', `Taken down. Only ${who} can see it now.`)}
          >
            Take it down
          </button>
        )}
        {current?.takenDown && (
          <button
            type="button"
            disabled={task.busy}
            onClick={() => about('put_back', 'Put back. People can see it again.')}
          >
            Put it back
          </button>
        )}
        {owner &&
          (owner.suspension ? (
            <button
              type="button"
              disabled={task.busy}
              onClick={() => person('reinstate', `${who} can use their account again.`)}
            >
              Reinstate {who}
            </button>
          ) : (
            <button
              type="button"
              data-danger
              disabled={task.busy}
              onClick={() =>
                person('suspend', `Suspended. ${who} can read and delete, and nothing else.`)
              }
            >
              Suspend {who}
            </button>
          ))}
      </div>
    </div>
  );
}

/** One reported thing: who said what about it, what is written on it, and what to do. */
export function Review({ subject, onBack }: { subject: SubjectRef; onBack: () => void }) {
  const { kind, id } = subject;
  const load = useCallback((token: string) => fetchReview(token, { kind, id }), [kind, id]);
  const answer = useAnswer(load);
  const review = answer.value;
  const current = review?.current;
  const lastReported = review?.reports.at(-1)?.createdAt;

  return (
    <>
      <button type="button" className="desk__back" onClick={onBack}>
        ← All reports
      </button>
      <h1>{current?.title ?? review?.title ?? 'Report'}</h1>
      <Pending answer={answer} />
      {review && (
        <>
          <p className="desk__lead">
            {KIND_WORDS[review.kind]}
            {review.owner ? ` by @${review.owner.handle}` : ''}
            {current ? ` · last changed on ${formatMoment(current.changedAt)}` : ''}
          </p>
          {!current && (
            <p className="account__note">
              Its owner deleted it, so there is nothing left to take down.
            </p>
          )}
          {current?.takenDown && (
            <p className="account__note">
              Taken down since {formatMoment(current.takenDown.since)}: “{current.takenDown.reason}”
            </p>
          )}
          {review.owner?.suspension && (
            <p className="account__note">
              @{review.owner.handle} is suspended since {formatMoment(review.owner.suspension.since)}
              : “{review.owner.suspension.reason}”
            </p>
          )}

          <h2>What people said</h2>
          {review.reports.length === 0 && <p className="desk__lead">No report of it is open.</p>}
          {review.reports.length > 0 && (
            <ul className="desk__list">
              {review.reports.map((report) => (
                <li key={report.id} className="desk__decision">
                  <div>
                    <small>
                      {report.reporter ? `@${report.reporter}` : 'Somebody'} on{' '}
                      {formatMoment(report.createdAt)}
                    </small>
                    <span>“{report.reason}”</span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {current && (
            <>
              <h2>What is on it now</h2>
              {lastReported && current.changedAt > lastReported && !current.takenDown && (
                <p className="account__note">
                  It was changed after the last report, so what people reported may be gone.
                </p>
              )}
              <Blocks blocks={current.blocks} />
            </>
          )}

          <h2>Decide</h2>
          <Decide review={review} onDecided={answer.reload} />

          {review.decisions.length > 0 && (
            <>
              <h2>Decided before about it or its owner</h2>
              <ul className="desk__list">
                {review.decisions.map((decision) => (
                  <li key={decision.id} className="desk__decision">
                    <DecisionText decision={decision} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}
