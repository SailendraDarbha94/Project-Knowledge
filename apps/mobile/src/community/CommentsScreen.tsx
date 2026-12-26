import {
  COMMUNITY_LIMITS,
  type Comment,
  type CommunityCard,
  type TakenDownComments,
} from '@yggdrasil/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { ConfirmEmail, SignInForm } from '../account/AccountScreen';
import { ObjectTo } from '../account/ObjectTo';
import {
  Actions,
  Field,
  Group,
  Lead,
  Note,
  PlainButton,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { formatDay } from '../format';
import { colors } from '../theme';
import { BlockForm } from '../trees/BlockForm';
import { ReportForm } from '../trees/ReportForm';
import { useBlockedHandles, useSigned } from './account';
import {
  addComment,
  deleteComment,
  listComments,
  listTakenDownComments,
  reportToModerators,
} from './api';

/** The form a comment is written in, or the step that is missing before there can be one. */
function Write({
  treeId,
  text,
  setText,
  onAdded,
}: {
  treeId: string;
  text: string;
  setText: (text: string) => void;
  onAdded: (comment: Comment) => void;
}) {
  const { account } = useAccount();
  const signed = useSigned();
  const task = useTask();
  const [signingIn, setSigningIn] = useState(false);

  // A copy of the app with no sign-in only shows what is there.
  if (account.status === 'unconfigured' || account.status === 'loading') return null;
  if (account.status !== 'signedIn') {
    return signingIn ? (
      <SignInForm lead="Sign in to comment." />
    ) : (
      <Actions>
        <PlainButton label="Sign in to comment" onPress={() => setSigningIn(true)} />
      </Actions>
    );
  }
  if (!account.emailVerified) return <ConfirmEmail email={account.email} />;

  const submit = () =>
    void task.run(async () => {
      if (!text.trim()) throw new Error('Write something first.');
      onAdded(
        await signed(
          (token) => addComment(token, treeId, text),
          `A comment can be up to ${COMMUNITY_LIMITS.commentChars} characters long.`,
        ),
      );
      setText('');
    });

  return (
    <>
      <Field
        label={account.me ? `Your comment, as @${account.me.handle}` : 'Your comment'}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={COMMUNITY_LIMITS.commentChars}
        hint={`${text.length} / ${COMMUNITY_LIMITS.commentChars}. Everybody can read it.`}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : 'Comment'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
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
  const of = `the comment by @${comment.authorHandle}`;
  return (
    <View style={styles.comment}>
      <Text style={styles.by}>
        <Text style={styles.strong}>@{comment.authorHandle}</Text>
        {'  '}
        {formatDay(comment.createdAt)}
      </Text>
      {/* Plain text: nothing in it is read as markup or turned into a link. */}
      <Text style={styles.text}>{comment.text}</Text>
      {(onDelete || onReport) && (
        <Actions>
          {asking && onDelete ? (
            <>
              <PlainButton
                danger
                label="Delete it for good"
                disabled={task.busy}
                onPress={() => void task.run(onDelete)}
              />
              <PlainButton label="Keep it" disabled={task.busy} onPress={() => setAsking(false)} />
            </>
          ) : (
            <>
              {onDelete && (
                <PlainButton
                  quiet
                  label="Delete"
                  accessibilityLabel={`Delete ${of}`}
                  onPress={() => setAsking(true)}
                />
              )}
              {onReport && (
                <PlainButton
                  quiet
                  label="Report"
                  accessibilityLabel={`Report ${of}`}
                  onPress={onReport}
                />
              )}
              {onBlock && (
                <PlainButton
                  quiet
                  label="Block"
                  accessibilityLabel={`Block @${comment.authorHandle}`}
                  onPress={onBlock}
                />
              )}
            </>
          )}
        </Actions>
      )}
      <Note message={task.message} />
    </View>
  );
}

/** The comments on a published tree, newest first, and the form to add one. */
export function CommentsScreen({
  card,
  onCount,
  onClose,
}: {
  card: CommunityCard;
  /** Told when there is one more or one fewer. */
  onCount: (by: 1 | -1) => void;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const signed = useSigned();
  const blocked = useBlockedHandles();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState<TakenDownComments['items']>([]);
  /** A comment being reported, or whose writer is being blocked. In this same screen, as one that opens while another closes gets dropped on an iPhone. */
  const [about, setAbout] = useState<{ step: 'report' | 'block'; comment: Comment } | null>(null);
  const [text, setText] = useState('');
  const more = useTask();

  useEffect(() => {
    let cancelled = false;
    listComments(card.id).then(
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
  }, [card.id]);

  const who = account.status === 'signedIn' ? account.email : null;
  useEffect(() => {
    setHidden([]);
    if (who === null) return;
    let cancelled = false;
    signed((token) => listTakenDownComments(token, card.id)).then(
      ({ items }) => {
        if (!cancelled) setHidden(items);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [who, card.id, signed]);

  const loadMore = () =>
    void more.run(async () => {
      const page = await listComments(card.id, cursor);
      setComments((all) => [...(all ?? []), ...page.items]);
      setCursor(page.nextCursor);
    });
  const remove = async (comment: Comment) => {
    await signed((token) => deleteComment(token, card.id, comment.id));
    setComments((all) => all && all.filter(({ id }) => id !== comment.id));
    onCount(-1);
  };

  const me = account.status === 'signedIn' ? account.me?.handle : undefined;
  const shown = comments?.filter((comment) => !blocked.has(comment.authorHandle));
  const back = () => setAbout(null);

  if (about) {
    const { step, comment } = about;
    return (
      <Screen
        title={step === 'report' ? 'Report this comment' : `Block @${comment.authorHandle}`}
        unsaved={text.trim() !== ''}
        onClose={onClose}
      >
        <Actions>
          <PlainButton quiet label="← Comments" onPress={back} />
        </Actions>
        {step === 'report' ? (
          <ReportForm
            lead={`For abuse, private information about somebody, or anything unlawful. @${comment.authorHandle} is not told.`}
            sent="Thank you. The people who run Yggdrasil will read it and decide."
            send={(reason) =>
              signed((token) => reportToModerators(token, card.id, comment.id, reason))
            }
            onDone={back}
          />
        ) : (
          <BlockForm handle={comment.authorHandle} onBlocked={back} onCancel={back} />
        )}
      </Screen>
    );
  }

  return (
    <Screen title="Comments" unsaved={text.trim() !== ''} onClose={onClose}>
      <Lead>
        On <Text style={styles.strong}>{card.title}</Text> by @{card.authorHandle}.
      </Lead>
      <Write
        treeId={card.id}
        text={text}
        setText={setText}
        onAdded={(comment) => {
          setComments((all) => [comment, ...(all ?? [])]);
          onCount(1);
        }}
      />
      {hidden.map((comment) => (
        <Note
          key={comment.id}
          message={{
            kind: 'error',
            text: `A moderator took down your comment “${comment.text}” The reason given: “${comment.takenDown.reason}”`,
          }}
        >
          <ObjectTo />
        </Note>
      ))}
      {!shown &&
        (failed ? (
          <Note
            message={{
              kind: 'error',
              text: 'The comments could not be loaded. Close this and try again.',
            }}
          />
        ) : (
          <Lead>Loading…</Lead>
        ))}
      {shown?.length === 0 && !cursor && <Lead>Nobody has commented yet.</Lead>}
      {shown && shown.length > 0 && (
        <Group>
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
                me && me !== comment.authorHandle
                  ? () => setAbout({ step: 'report', comment })
                  : undefined
              }
              onBlock={
                me && me !== comment.authorHandle
                  ? () => setAbout({ step: 'block', comment })
                  : undefined
              }
            />
          ))}
        </Group>
      )}
      <Note message={more.message} />
      {cursor && (
        <Actions>
          <PlainButton
            label={more.busy ? 'One moment…' : 'Older comments'}
            disabled={more.busy}
            onPress={loadMore}
          />
        </Actions>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
  comment: {
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  by: {
    fontSize: 12.5,
    color: colors.mute,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
  },
});
