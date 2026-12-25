import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useAccount } from '../account/AccountProvider';
import { ConfirmEmail, SignInForm } from '../account/AccountScreen';
import { Lead } from '../forms';
import { explainTreeError } from '../trees/api';
import { useTrees } from '../trees/TreesProvider';

/** Makes a call with the reader's sign-in, and turns a refusal into a sentence they can act on. */
export function useSigned() {
  const { idToken } = useAccount();
  return useCallback(
    async <T,>(
      work: (token: string) => Promise<T>,
      unfilled = 'Something in the form was not accepted.',
    ): Promise<T> => {
      try {
        return await work(await idToken());
      } catch (error) {
        throw explainTreeError(error, unfilled);
      }
    },
    [idToken],
  );
}

/**
 * The handles of the people the reader blocked. What is published reads the
 * same for everybody, so what those people made is left out here, on the phone.
 */
export function useBlockedHandles(): ReadonlySet<string> {
  const { account } = useAccount();
  const { blocked, loadBlocked } = useTrees();
  const signedIn = account.status === 'signedIn';

  useEffect(() => {
    // Without the list everything is shown, as to anybody else.
    if (signedIn && blocked === null) loadBlocked().catch(() => {});
  }, [signedIn, blocked, loadBlocked]);

  return useMemo(() => new Set(blocked), [blocked]);
}

/**
 * Around what only somebody with a confirmed address may do: shows `children`
 * to them, and to everybody else the step they are missing. `lead` says what
 * signing in is for.
 */
export function Confirmed({ lead, children }: { lead: string; children: ReactNode }) {
  const { account } = useAccount();
  if (account.status === 'loading') return <Lead>Loading…</Lead>;
  if (account.status !== 'signedIn') return <SignInForm lead={lead} />;
  return account.emailVerified ? children : <ConfirmEmail email={account.email} />;
}
