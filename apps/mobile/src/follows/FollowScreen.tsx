import { useEffect } from 'react';
import { useAccount } from '../account/AccountProvider';
import { SignInForm } from '../account/AccountScreen';
import { Lead, Note, Screen, useTask } from '../forms';
import { useFollows } from './FollowsProvider';

/**
 * What "Follow" on a storyline opens for somebody who is not signed in: the
 * way to sign in. Once they have, the storyline is followed and this closes.
 */
export function FollowScreen({
  slug,
  title,
  onClose,
}: {
  slug: string;
  title: string;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const { follow } = useFollows();
  const task = useTask();
  const signedIn = account.status === 'signedIn';

  useEffect(() => {
    if (!signedIn) return;
    void task.run(async () => {
      await follow(slug);
      onClose();
    });
    // Only the moment of signing in matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  return (
    <Screen title="Follow this storyline" onClose={onClose}>
      {signedIn || account.status === 'loading' ? (
        task.message ? (
          <Note message={task.message} />
        ) : (
          <Lead>One moment…</Lead>
        )
      ) : account.status === 'unconfigured' ? (
        <Lead>This copy of the app has no sign-in set up, so nothing can be followed here.</Lead>
      ) : (
        <SignInForm lead={`Sign in to follow ${title} and be told when it grows.`} />
      )}
    </Screen>
  );
}
