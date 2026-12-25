'use client';

import {
  DEFAULT_NODE_ORDER,
  DEFAULT_SPARKLES,
  nodeOrderSchema,
  type Me,
  type NodeOrder,
} from '@yggdrasil/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccountApiError, deleteMe, fetchMe, updateMe } from '@/lib/account/api';
import { signInConfigured } from '@/lib/account/config';

type Sdk = typeof import('@/lib/account/firebase');
type User = import('@/lib/account/firebase').User;

let sdkPromise: Promise<Sdk> | undefined;
/** The Firebase SDK is a separate chunk, fetched once, after the page is readable. */
const loadSdk = (): Promise<Sdk> =>
  (sdkPromise ??= import('@/lib/account/firebase'));

export type AccountState =
  | { status: 'unconfigured' | 'loading' | 'signedOut' }
  | {
      status: 'signedIn';
      email: string;
      emailVerified: boolean;
      /** The account record. Null until the API answers. */
      me: Me | null;
      /** The API could not be reached for the account record. */
      meFailed: boolean;
    };

interface AccountActions {
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  resendVerification(): Promise<void>;
  /** Looks again at whether the email address has been confirmed, and says whether it is. */
  recheck(): Promise<boolean>;
  rename(handle: string): Promise<void>;
  /** Saves which way this person wants threads to run on the tree. */
  setNodeOrder(nodeOrder: NodeOrder): Promise<void>;
  /** Saves whether this person wants the decorative sparkles around the tree. */
  setSparkles(sparkles: boolean): Promise<void>;
  /**
   * Deletes the account and everything in it, for good, and signs out here.
   * Asks for the password so that a computer left signed in is not enough.
   */
  deleteAccount(password: string): Promise<void>;
  /** A fresh sign-in token for a call to the API. Fails when nobody is signed in. */
  idToken(): Promise<string>;
}

/** How the tree is drawn for one reader. */
interface TreeDisplay {
  nodeOrder: NodeOrder;
  sparkles: boolean;
}

const AccountContext = createContext<
  (AccountActions & TreeDisplay & { account: AccountState }) | null
>(null);

/**
 * The signed-in reader's choices about the tree are also kept in this
 * browser, so it can be drawn their way at once on the next visit, before the
 * server has answered. They are forgotten on signing out.
 */
const NODE_ORDER_KEY = 'yggdrasil:node-order';
const SPARKLES_KEY = 'yggdrasil:sparkles';

function rememberedDisplay(): Partial<TreeDisplay> {
  try {
    const nodeOrder = nodeOrderSchema.safeParse(window.localStorage.getItem(NODE_ORDER_KEY));
    const sparkles = window.localStorage.getItem(SPARKLES_KEY);
    return {
      nodeOrder: nodeOrder.success ? nodeOrder.data : undefined,
      sparkles: sparkles === 'on' ? true : sparkles === 'off' ? false : undefined,
    };
  } catch {
    // Storage can be switched off; the preferences still come from the server.
    return {};
  }
}

function rememberDisplay(display: TreeDisplay | null): void {
  try {
    if (display) {
      window.localStorage.setItem(NODE_ORDER_KEY, display.nodeOrder);
      window.localStorage.setItem(SPARKLES_KEY, display.sparkles ? 'on' : 'off');
    } else {
      window.localStorage.removeItem(NODE_ORDER_KEY);
      window.localStorage.removeItem(SPARKLES_KEY);
    }
  } catch {
    // Nothing depends on this having worked.
  }
}

const SIGN_IN_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match an account.',
  'auth/wrong-password': 'That email and password do not match an account.',
  'auth/user-not-found': 'That email and password do not match an account.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/weak-password': 'Choose a longer password.',
  'auth/password-does-not-meet-requirements':
    'That password does not meet the requirements. Try a longer one with mixed characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed':
    'Could not reach the sign-in service. Check your connection and try again.',
  // The Firebase project exists but email sign-in has not been enabled in its console.
  'auth/configuration-not-found': 'Email sign-in is not switched on for this site yet.',
  'auth/operation-not-allowed': 'Email sign-in is not switched on for this site yet.',
};

/** Turns whatever went wrong into a sentence a person can act on. */
function explain(error: unknown): Error {
  if (error instanceof AccountApiError) {
    // The API's own words: the handle is taken, the account is suspended, or too much at once.
    if ([403, 409, 429].includes(error.status)) return new Error(`${error.message}.`);
    if (error.status === 400) {
      return new Error('Use 3 to 24 lower-case letters, digits or underscores.');
    }
    return new Error('The server could not be reached. Try again in a moment.');
  }
  const code =
    error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  // Google's wording for a refused key becomes the code itself, full stops and
  // all ("auth/api-key-not-valid.-please-pass-a-valid-api-key."), so match its start.
  if (code.startsWith('auth/api-key-not-valid') || code === 'auth/invalid-api-key') {
    return new Error(
      'Sign-in is set up wrongly on this copy of the site: Google rejected its Firebase API key.',
    );
  }
  return new Error(SIGN_IN_MESSAGES[code] ?? 'Something went wrong. Try again.');
}

/** The same for deleting the account, where a password is all the person typed. */
function explainDeletion(error: unknown): Error {
  // The API's own words: they say whether anything was removed.
  if (error instanceof AccountApiError && [401, 403, 503].includes(error.status)) {
    return new Error(`${error.message}.`);
  }
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return new Error('That password is not right.');
  }
  return explain(error);
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountState>({
    status: signInConfigured ? 'loading' : 'unconfigured',
  });
  /** Guards against an older, slower answer overwriting a newer one. */
  const turn = useRef(0);

  const sync = useCallback(async (user: User | null) => {
    const mine = ++turn.current;
    if (!user) {
      setAccount({ status: 'signedOut' });
      return;
    }
    setAccount((previous) => ({
      status: 'signedIn',
      email: user.email ?? '',
      emailVerified: user.emailVerified,
      me: previous.status === 'signedIn' ? previous.me : null,
      meFailed: false,
    }));
    const me = await user
      .getIdToken()
      .then(fetchMe)
      .catch(() => null);
    if (mine !== turn.current) return;
    setAccount((previous) =>
      previous.status === 'signedIn'
        ? { ...previous, me: me ?? previous.me, meFailed: me === null }
        : previous,
    );
  }, []);

  useEffect(() => {
    if (!signInConfigured) return;
    let stopped = false;
    let stopWatching = () => {};
    loadSdk().then(
      (sdk) => {
        if (!stopped) stopWatching = sdk.watchUser((user) => void sync(user));
      },
      // Without the SDK nobody can sign in, but the site is still readable.
      () => setAccount({ status: 'signedOut' }),
    );
    return () => {
      stopped = true;
      stopWatching();
    };
  }, [sync]);

  const actions = useMemo<AccountActions>(() => {
    const run = async <T,>(work: (sdk: Sdk) => Promise<T>): Promise<T> => {
      try {
        return await work(await loadSdk());
      } catch (error) {
        throw explain(error);
      }
    };
    const idToken = (sdk: Sdk) => {
      const user = sdk.currentUser();
      if (!user) throw new Error('Signed out');
      return user.getIdToken();
    };
    return {
      idToken: () => run(idToken),
      signIn: (email, password) => run((sdk) => sdk.signIn(email, password)),
      signUp: (email, password) => run((sdk) => sdk.signUp(email, password)),
      signOut: () => run((sdk) => sdk.signOut()),
      resetPassword: (email) => run((sdk) => sdk.resetPassword(email)),
      resendVerification: () => run((sdk) => sdk.resendVerification()),
      recheck: () =>
        run(async (sdk) => {
          const user = await sdk.refreshUser();
          await sync(user);
          return user?.emailVerified ?? false;
        }),
      rename: (handle) =>
        run(async (sdk) => {
          const me = await updateMe(await idToken(sdk), { handle });
          setAccount((previous) =>
            previous.status === 'signedIn' ? { ...previous, me, meFailed: false } : previous,
          );
        }),
      setNodeOrder: (nodeOrder) =>
        run(async (sdk) => {
          const me = await updateMe(await idToken(sdk), { nodeOrder });
          setAccount((previous) =>
            previous.status === 'signedIn' ? { ...previous, me, meFailed: false } : previous,
          );
        }),
      setSparkles: (sparkles) =>
        run(async (sdk) => {
          const me = await updateMe(await idToken(sdk), { sparkles });
          setAccount((previous) =>
            previous.status === 'signedIn' ? { ...previous, me, meFailed: false } : previous,
          );
        }),
      deleteAccount: async (password) => {
        try {
          const sdk = await loadSdk();
          await deleteMe(await sdk.confirmPassword(password));
          // The sign-in is gone already; this makes the browser forget it.
          await sdk.signOut();
        } catch (error) {
          throw explainDeletion(error);
        }
      },
    };
  }, [sync]);

  // People confirm their address in another tab, then come back to this one.
  const awaitingConfirmation = account.status === 'signedIn' && !account.emailVerified;
  const { recheck } = actions;
  useEffect(() => {
    if (!awaitingConfirmation) return;
    let checking = false;
    const onReturn = () => {
      // Both events fire when a tab regains focus; one check is enough.
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      recheck()
        .catch(() => {})
        .finally(() => {
          checking = false;
        });
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [awaitingConfirmation, recheck]);

  // Read after mounting, so the first render matches the server's HTML.
  const [remembered, setRemembered] = useState<Partial<TreeDisplay>>({});
  useEffect(() => setRemembered(rememberedDisplay()), []);

  const me = account.status === 'signedIn' ? account.me : null;
  const savedOrder = me?.nodeOrder;
  const savedSparkles = me?.sparkles;
  const signedOut = account.status === 'signedOut';
  useEffect(() => {
    if (savedOrder !== undefined && savedSparkles !== undefined) {
      const saved = { nodeOrder: savedOrder, sparkles: savedSparkles };
      rememberDisplay(saved);
      setRemembered(saved);
    } else if (signedOut) {
      rememberDisplay(null);
      setRemembered({});
    }
  }, [savedOrder, savedSparkles, signedOut]);

  // Signed out, everyone sees the defaults. While the account is still
  // loading, what this browser remembers stands in for the server's answer.
  const standIn = account.status === 'unconfigured' ? {} : remembered;
  const nodeOrder = savedOrder ?? standIn.nodeOrder ?? DEFAULT_NODE_ORDER;
  const sparkles = savedSparkles ?? standIn.sparkles ?? DEFAULT_SPARKLES;

  const value = useMemo(
    () => ({ account, nodeOrder, sparkles, ...actions }),
    [account, nodeOrder, sparkles, actions],
  );
  return <AccountContext value={value}>{children}</AccountContext>;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error('useAccount must be used inside <AccountProvider>');
  return context;
}

/** Which way threads run on the tree for whoever is reading. */
export function useNodeOrder(): NodeOrder {
  return useAccount().nodeOrder;
}

/** Whether the decorative sparkles are drawn for whoever is reading. */
export function useSparkles(): boolean {
  return useAccount().sparkles;
}
