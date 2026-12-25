import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_NODE_ORDER,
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
import { AppState } from 'react-native';
import { deleteMe, fetchMe, updateMe } from './api';
import { signInConfigured } from './config';
import { explain, explainDeletion } from './messages';
import * as sdk from './sdk';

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
  /**
   * Deletes the account and everything in it, for good, and signs out here.
   * Asks for the password so that a phone left unlocked is not enough.
   */
  deleteAccount(password: string): Promise<void>;
  /** A fresh sign-in token for a call to the API. Fails when nobody is signed in. */
  idToken(): Promise<string>;
}

const AccountContext = createContext<
  (AccountActions & { account: AccountState; nodeOrder: NodeOrder }) | null
>(null);

/**
 * The signed-in reader's branch order is also kept on the phone, so the tree
 * can be drawn their way at once on the next launch, before the server has
 * answered. It is forgotten on signing out.
 */
const NODE_ORDER_KEY = 'yggdrasil:node-order';

/**
 * Who is signed in, and what they may do about it. The same account as on the
 * website: Firebase holds the email address and password, the API holds the
 * handle and the preferences, and every call to the API carries a token that
 * the API checks for itself.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountState>({
    status: signInConfigured ? 'loading' : 'unconfigured',
  });
  /** Guards against an older, slower answer overwriting a newer one. */
  const turn = useRef(0);

  const sync = useCallback(async (user: sdk.User | null) => {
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
    try {
      return sdk.watchUser((user) => void sync(user));
    } catch {
      // Without the SDK nobody can sign in, but the app still reads.
      setAccount({ status: 'signedOut' });
    }
  }, [sync]);

  const actions = useMemo<AccountActions>(() => {
    const run = async <T,>(work: () => Promise<T>): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        throw explain(error);
      }
    };
    const idToken = async () => {
      const user = sdk.currentUser();
      if (!user) throw new Error('You are signed out. Sign in again.');
      return user.getIdToken();
    };
    const change = (body: Parameters<typeof updateMe>[1]) =>
      run(async () => {
        const me = await updateMe(await idToken(), body);
        setAccount((previous) =>
          previous.status === 'signedIn' ? { ...previous, me, meFailed: false } : previous,
        );
      });
    return {
      idToken: () => run(idToken),
      signIn: (email, password) => run(() => sdk.signIn(email.trim(), password)),
      signUp: (email, password) => run(() => sdk.signUp(email.trim(), password)),
      signOut: () => run(() => sdk.signOut()),
      resetPassword: (email) => run(() => sdk.resetPassword(email.trim())),
      resendVerification: () => run(() => sdk.resendVerification()),
      recheck: () =>
        run(async () => {
          const user = await sdk.refreshUser();
          await sync(user);
          return user?.emailVerified ?? false;
        }),
      rename: (handle) => change({ handle }),
      setNodeOrder: (nodeOrder) => change({ nodeOrder }),
      deleteAccount: async (password) => {
        try {
          await deleteMe(await sdk.confirmPassword(password));
          // The sign-in is gone already; this makes the phone forget it.
          await sdk.signOut();
        } catch (error) {
          throw explainDeletion(error);
        }
      },
    };
  }, [sync]);

  // People confirm their address in their mail app or browser, then come back to this one.
  const awaitingConfirmation = account.status === 'signedIn' && !account.emailVerified;
  const { recheck } = actions;
  useEffect(() => {
    if (!awaitingConfirmation) return;
    let checking = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || checking) return;
      checking = true;
      recheck()
        .catch(() => {})
        .finally(() => {
          checking = false;
        });
    });
    return () => subscription.remove();
  }, [awaitingConfirmation, recheck]);

  const [remembered, setRemembered] = useState<NodeOrder | undefined>(undefined);
  useEffect(() => {
    AsyncStorage.getItem(NODE_ORDER_KEY).then(
      (stored) => {
        const order = nodeOrderSchema.safeParse(stored);
        if (order.success) setRemembered(order.data);
      },
      // Storage can fail; the preference still comes from the server.
      () => {},
    );
  }, []);

  const savedOrder = account.status === 'signedIn' ? account.me?.nodeOrder : undefined;
  const signedOut = account.status === 'signedOut';
  useEffect(() => {
    if (savedOrder !== undefined) {
      setRemembered(savedOrder);
      AsyncStorage.setItem(NODE_ORDER_KEY, savedOrder).catch(() => {});
    } else if (signedOut) {
      setRemembered(undefined);
      AsyncStorage.removeItem(NODE_ORDER_KEY).catch(() => {});
    }
  }, [savedOrder, signedOut]);

  // Signed out, everyone sees the default. While the account is still
  // loading, what this phone remembers stands in for the server's answer.
  const nodeOrder =
    savedOrder ?? (account.status === 'unconfigured' ? undefined : remembered) ?? DEFAULT_NODE_ORDER;

  const value = useMemo(() => ({ account, nodeOrder, ...actions }), [account, nodeOrder, actions]);
  return <AccountContext value={value}>{children}</AccountContext>;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error('useAccount must be used inside <AccountProvider>');
  return context;
}
