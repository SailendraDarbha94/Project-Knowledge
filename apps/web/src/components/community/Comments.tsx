'use client';

import { COMMUNITY_LIMITS, type Comment, type TakenDownComments } from '@yggdrasil/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmEmail, Note, SignInForm, useTask } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { ObjectTo } from '@/components/account/ObjectTo';
import { Dialog } from '@/components/trees/Dialog';
import { usePersonalTree } from '@/components/trees/PersonalTreeScope';
import { ReportForm } from '@/components/trees/ReportForm';
import { BlockPerson } from '@/components/trees/SharedTrees';
import {
  addComment,
  deleteComment,
  listComments,
  listTakenDownComments,
  reportToModerators,
} from '@/lib/community/api';
import { formatDay } from '@/lib/format';
import { useBlockedHandles, useSigned } from './account';
import { useCommunityTree } from './CommunityTreeScope';

/** The form a comment is written in, or the step that is missing before there can be one. */
function Write({
  text,
  setText,
  onAdded,
}: {
  text: string;
  setText: (text: string) => void;
  onAdded: (comment: Comment) => void;
}) {
  const { account } = useAccount();
  const { at } = usePersonalTree();
  const signed = useSigned();
  const task = useTask();
  const [signingIn, setSigningIn] = useState(false);

  // A copy of the site with no sign-in only shows what is there.
  if (account.status === 'unconfigured' || account.status === 'loading') return null;
  if (account.status !== 'signedIn') {
    return signingIn ? (
      <SignInForm />
    ) : (
      <div className="account__links">
        <button type="button" onClick={() => setSigningIn(true)}>
          Sign in to comment
        </button>
      </div>
    );
  }
  if (!account.emailVerified) return <ConfirmEmail email={account.email} />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run(async () => {
      if (!text.trim()) throw new Error('Write something first.');
      onAdded(
        await signed(
          (token) => addComment(token, at.id, text),
          `A comment can be up to ${COMMUNITY_LIMITS.commentChars} characters long.`,
        ),
      );
      setText('');
    });
  };

  return (
    <form className="account__form" onSubmit={submit} noValidate>
      <label>
        Your comment{account.me ? `, as @${account.me.handle}` : ''}
        <textarea
          required
          rows={3}
          maxLength={COMMUNITY_LIMITS.commentChars}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <small>
          {text.length} / {COMMUNITY_LIMITS.commentChars}. Everybody can read it.
        </small>
      </label>
      <Note message={task.message} />
      <button type="submit" className="account__primary" disabled={task.busy}>
        Comment
      </button>
    </form>
  );
}

/** One comment, with what this reader may do with it. */
function CommentRow({
  comment,
  onDelete,
  onReport,
  onBlock,
}: {
  comment: Comment;
  /** Given to its writer, and to whoever published the tree. */
  onDelete?: () => Promise<void>;
  /** Given to everybody signed in but its writer. */
  onReport?: () => void;
  onBlock?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const task = useTask();
  return (
    <li>
      <p className="comment__by">
        <strong>@{comment.authorHandle}</strong>
        <time dateTime={comment.createdAt}>{formatDay(comment.createdAt.slice(0, 10))}</time>
      </p>
      {/* Plain text: nothing in it is read as markup or turned into a link. */}
      <p className="comment__text">{comment.text}</p>
      <div className="comment__actions">
        {onDelete &&
          (asking ? (
            <>
              <button type="button" disabled={task.busy} onClick={() => void task.run(onDelete)}>
                Delete it for good
              </button>
              <button type="button" disabled={task.busy} onClick={() => setAsking(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setAsking(true)}>
              Delete<span className="sr-only"> the comment by @{comment.authorHandle}</span>
            </button>
          ))}
        {onReport && !asking && (
          <button type="button" onClick={onReport}>
            Report<span className="sr-only"> the comment by @{comment.authorHandle}</span>
          </button>
        )}
        {onBlock && !asking && (
          <button type="button" onClick={onBlock}>
            Block<span className="sr-only"> @{comment.authorHandle}</span>
          </button>
        )}
      </div>
      <Note message={task.message} />
    </li>
  );
}

/** The comments on a published tree, newest first, and the form to add one. */
export function CommentsDialog({ onClose }: { onClose: () => void }) {
  const { at } = usePersonalTree();
  const { card, count } = useCommunityTree();
  const { account } = useAccount();
  const signed = useSigned();
  const blocked = useBlockedHandles();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState<TakenDownComments['items']>([]);
  const [reporting, setReporting] = useState<Comment | null>(null);
  const [blocking, setBlocking] = useState<string | null>(null);
  const [text, setText] = useState('');
  const more = useTask();

  useEffect(() => {
    let cancelled = false;
    listComments(at.id).then(
      (page) => {
        if (cancelled) return;
        setComments(page.items);
        setCursor(page.nextCursor);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [at.id]);

  const who = account.status === 'signedIn' ? account.email : null;
  useEffect(() => {
    setHidden([]);
    if (who === null) return;
    let cancelled = false;
    signed((token) => listTakenDownComments(token, at.id)).then(
      ({ items }) => {
        if (!cancelled) setHidden(items);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [who, at.id, signed]);

  const loadMore = () =>
    void more.run(async () => {
      const page = await listComments(at.id, cursor);
      setComments((all) => [...(all ?? []), ...page.items]);
      setCursor(page.nextCursor);
    });
  const added = (comment: Comment) => {
    setComments((all) => [comment, ...(all ?? [])]);
    count(({ commentCount }) => ({ commentCount: commentCount + 1 }));
  };
  const remove = async (comment: Comment) => {
    await signed((token) => deleteComment(token, at.id, comment.id));
    setComments((all) => all && all.filter(({ id }) => id !== comment.id));
    count(({ commentCount }) => ({ commentCount: Math.max(0, commentCount - 1) }));
  };

  const me = account.status === 'signedIn' ? account.me?.handle : undefined;
  const shown = comments?.filter((comment) => !blocked.has(comment.authorHandle));

  return (
    <Dialog label="Comments" held={text.trim() !== ''} onClose={onClose}>
      {() =>
        reporting ? (
          <ReportForm
            title="Report this comment"
            lead={
              <>
                For abuse, private information about somebody, or anything unlawful. @
                {reporting.authorHandle} is not told.
              </>
            }
            sent="Thank you. The people who run this site will read it and decide."
            send={(reason) =>
              signed((token) => reportToModerators(token, at.id, reporting.id, reason))
            }
            close={() => setReporting(null)}
          />
        ) : blocking ? (
          <BlockPerson
            handle={blocking}
            onBlocked={() => setBlocking(null)}
            close={() => setBlocking(null)}
          />
        ) : (
          <>
            <h2>Comments</h2>
            <p className="account__lead">
              On <strong>{card.title}</strong> by @{card.authorHandle}.
            </p>
            <Write text={text} setText={setText} onAdded={added} />
            {hidden.map((comment) => (
              <p key={comment.id} className="account__note" data-kind="error">
                A moderator took down your comment “{comment.text}” The reason given: “
                {comment.takenDown.reason}”
                <ObjectTo />
              </p>
            ))}
            {!shown && (
              <p className="account__lead" role={failed ? 'alert' : undefined}>
                {failed
                  ? 'The comments could not be loaded. Close this and try again.'
                  : 'Loading…'}
              </p>
            )}
            {shown?.length === 0 && !cursor && <p className="account__lead">Nobody has commented yet.</p>}
            {shown && shown.length > 0 && (
              <ol className="comment-list">
                {shown.map((comment) => (
                  <CommentRow
                    key={comment.id}
                    comment={comment}
                    onDelete={
                      me && (me === comment.authorHandle || me === card.authorHandle)
                        ? () => remove(comment)
                        : undefined
                    }
                    onReport={
                      me && me !== comment.authorHandle ? () => setReporting(comment) : undefined
                    }
                    onBlock={
                      me && me !== comment.authorHandle
                        ? () => setBlocking(comment.authorHandle)
                        : undefined
                    }
                  />
                ))}
              </ol>
            )}
            <Note message={more.message} />
            {cursor && (
              <div className="account__links">
                <button type="button" disabled={more.busy} onClick={loadMore}>
                  Older comments
                </button>
              </div>
            )}
          </>
        )
      }
    </Dialog>
  );
}
