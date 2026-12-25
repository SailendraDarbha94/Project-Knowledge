'use client';

import type { PersonalTree, PersonalTreeSummary, TreeSnapshot } from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';
import Link from 'next/link';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ConfirmEmail } from '@/components/account/AccountDialog';
import { useAccount } from '@/components/account/AccountProvider';
import { useShowTree } from '@/components/universe/TreeProvider';
import { fetchTree, TreeApiError } from '@/lib/trees/api';
import { Dialog } from './Dialog';
import { acceptingShows, AnswerInvitation } from './Invitation';
import { TreesDialog } from './TreesDialog';
import { useTrees } from './TreesProvider';

/** The personal tree that a page is about, or the published copy of one. */
export interface PersonalTreeState {
  /** What its own pages, and the calls for what is written on it, are addressed by. */
  at: TreeRef;
  title: string;
  /** What the scene draws of it. */
  scene: TreeSnapshot;
  /** The handle of its owner, when it is somebody else's or a published copy. */
  sharedBy: string | null;
  /**
   * What is on it. For the reader's own tree this follows every change they
   * make at once. Null for a published copy, on which nobody changes anything.
   */
  tree: PersonalTreeSummary | null;
}

/** Filled in by `<PersonalTreeScope>`, and for a published copy by `<CommunityTreeScope>`. */
export const PersonalTreeContext = createContext<PersonalTreeState | null>(null);

type Loaded =
  | { status: 'loading' | 'missing' | 'failed' }
  | { status: 'ready'; tree: PersonalTree };

/** Whether the server's answer means the reader cannot see it, rather than that something went wrong. */
export const isGone = (error: unknown) =>
  error instanceof TreeApiError && (error.status === 404 || error.status === 400);

/**
 * Fetches a personal tree in the browser, with the reader's sign-in, and
 * hands it to the scene and to the page. When there is no tree to show, this
 * says why.
 */
export function PersonalTreeScope({
  id,
  fallback,
  children,
}: {
  id: string;
  fallback: TreeSnapshot;
  children: ReactNode;
}) {
  const { account, idToken } = useAccount();
  const { trees, shared, invitations, markSeen } = useTrees();
  const show = useShowTree();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [signingIn, setSigningIn] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** Counts the invitations accepted here: each lets the reader see a tree they could not see before. */
  const [accepted, setAccepted] = useState(0);

  const signedIn = account.status === 'signedIn';
  const who = signedIn ? account.email : null;
  // The copy the header and the dialogs change, when the tree is the reader's
  // own. Its time of last change moves when anything drawn on the tree does,
  // and the scene is fetched again.
  const summary = trees?.find((tree) => tree.id === id);
  const revision = summary?.updatedAt;

  /** The reader's own tree as it was last fetched, so the same state of it is not fetched twice. */
  const own = useRef<string | null>(null);
  useEffect(() => {
    if (who === null) {
      // Nothing of this reader's may be left for the next one to sign in here.
      own.current = null;
      setLoaded({ status: 'loading' });
      return;
    }
    // Somebody else's tree is fetched whenever the reader comes to it: only
    // the server knows whether it has changed, or is still shared with them.
    if (own.current !== null && (revision === undefined || revision === own.current)) return;
    let cancelled = false;
    idToken()
      .then((token) => fetchTree(token, id))
      .then(
        (tree) => {
          if (cancelled) return;
          own.current = tree.tree.personal?.sharedBy ? null : tree.updatedAt;
          setLoaded({ status: 'ready', tree });
        },
        (error: unknown) => {
          if (cancelled) return;
          setLoaded((current) =>
            isGone(error)
              ? { status: 'missing' }
              : // A copy that could not be refreshed is better than none.
                current.status === 'ready'
                ? current
                : { status: 'failed' },
          );
        },
      );
    return () => {
      cancelled = true;
    };
  }, [who, id, revision, accepted, idToken]);

  // Whoever has the tree open need not be told that it was shared with them.
  const isNews = loaded.status === 'ready' && shared?.some((tree) => tree.id === id && tree.isNew);
  useEffect(() => {
    if (isNews) markSeen([id]);
  }, [isNews, id, markSeen]);

  const invitation = invitations.find((each) => each.id === id);
  const unconfirmed = account.status === 'signedIn' && !account.emailVerified;

  // With no tree of the reader's to show, the public one stands behind the page.
  const cannotShow =
    account.status === 'signedOut' ||
    account.status === 'unconfigured' ||
    (signedIn && (loaded.status === 'missing' || loaded.status === 'failed'));
  const scene = signedIn && loaded.status === 'ready' ? loaded.tree.tree : null;
  // Runs again each time the reader comes back to a page of this tree, which
  // Next keeps mounted out of sight: another tree may be on screen by then.
  useEffect(() => {
    if (scene) show(scene);
    else if (cannotShow) show(fallback);
  }, [scene, cannotShow, fallback, show]);

  const state = useMemo<PersonalTreeState | null>(
    () =>
      signedIn && loaded.status === 'ready'
        ? {
            at: { id },
            title: (summary ?? loaded.tree).title,
            scene: loaded.tree.tree,
            sharedBy: loaded.tree.tree.personal?.sharedBy ?? null,
            tree: summary ?? loaded.tree,
          }
        : null,
    [signedIn, loaded, summary, id],
  );

  return (
    <PersonalTreeContext value={state}>
      {(account.status === 'signedOut' || account.status === 'unconfigured') && (
        <div className="tree-bar">
          <span>
            This is somebody’s own tree. Sign in to see it, if it is yours, was shared with you, or
            you were invited to it.
          </span>
          {account.status === 'signedOut' && (
            <button type="button" aria-haspopup="dialog" onClick={() => setSigningIn(true)}>
              Sign in
            </button>
          )}
        </div>
      )}
      {/* Gone once signed in: the tree is then behind it. */}
      {signingIn && !signedIn && <TreesDialog onClose={() => setSigningIn(false)} />}
      {signedIn && loaded.status === 'missing' && invitation && (
        <div className="tree-bar" role="status">
          <span>
            <strong>@{invitation.ownerHandle}</strong> invites you to read{' '}
            <strong>{invitation.title}</strong>. {acceptingShows(invitation)}
          </span>
          <span className="tree-bar__actions">
            <AnswerInvitation
              invitation={invitation}
              onAccepted={() => setAccepted((count) => count + 1)}
            />
          </span>
        </div>
      )}
      {/* Not before it is known whether there is an invitation. */}
      {signedIn && loaded.status === 'missing' && !invitation && shared && (
        <div className="tree-bar" role="alert">
          <span>
            {unconfirmed
              ? 'This tree could not be found. If you were invited to it, confirm your email address first.'
              : `This tree could not be found. It may have been deleted, or not be shared with you. You are signed in as ${who}.`}
          </span>
          {unconfirmed && (
            <button type="button" aria-haspopup="dialog" onClick={() => setConfirming(true)}>
              Confirm it
            </button>
          )}
          <Link href="/">Back to the world tree</Link>
        </div>
      )}
      {confirming && unconfirmed && (
        <Dialog label="Confirm your email" onClose={() => setConfirming(false)}>
          {() => <ConfirmEmail email={account.email} />}
        </Dialog>
      )}
      {signedIn && loaded.status === 'failed' && (
        <div className="tree-bar" role="alert">
          <span>This tree could not be loaded. Reload the page to try again.</span>
          <Link href="/">Back to the world tree</Link>
        </div>
      )}
      {/* Always rendered, as Next asks of a layout; `<OnceShown>` keeps a page waiting for the tree. */}
      {children}
    </PersonalTreeContext>
  );
}

/** Around what a page shows of a personal tree: nothing, until the tree is there. */
export function OnceShown({ children }: { children: ReactNode }) {
  return useContext(PersonalTreeContext) ? children : null;
}

/** The personal tree around this page. For what is inside `<OnceShown>`. */
export function usePersonalTree(): PersonalTreeState {
  const state = useContext(PersonalTreeContext);
  if (!state) throw new Error('usePersonalTree must be used inside <OnceShown>');
  return state;
}

export type Written<T> =
  | { status: 'loading' | 'missing' | 'failed' }
  | { status: 'ready'; value: T };

/**
 * Something written on the personal tree around this page, fetched in the
 * browser each time the reader comes to it and again after every change they
 * make to what is written. `load` must be the same function from one render
 * to the next.
 */
export function useWritten<T>(
  load: (token: string | null, tree: TreeRef, id: string) => Promise<T>,
  id: string,
): Written<T> {
  const { at } = usePersonalTree();
  const { idToken } = useAccount();
  const { edits } = useTrees();
  const [written, setWritten] = useState<Written<T>>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    // Anybody may read what is published, signed in or not.
    (at.published ? Promise.resolve(null) : idToken())
      .then((token) => load(token, at, id))
      .then(
        (value) => {
          if (!cancelled) setWritten({ status: 'ready', value });
        },
        (error: unknown) => {
          if (cancelled) return;
          setWritten((current) =>
            isGone(error)
              ? { status: 'missing' }
              : current.status === 'ready'
                ? current
                : { status: 'failed' },
          );
        },
      );
    return () => {
      cancelled = true;
    };
  }, [load, at, id, edits, idToken]);

  return written;
}
