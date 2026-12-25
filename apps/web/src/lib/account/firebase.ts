/**
 * Everything that touches the Firebase SDK. Imported on demand, after the page
 * is readable, so sign-in adds nothing to the first paint.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { authEmulatorUrl, firebaseConfig } from './config';

// Hot reload evaluates this module again; the app and emulator link must survive it.
const auth = getAuth(getApps().length > 0 ? getApp() : initializeApp(firebaseConfig));
if (authEmulatorUrl && !auth.emulatorConfig) {
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
}

export type { User };

/** Calls back on sign-in, sign-out and whenever the token is renewed. */
export function watchUser(listener: (user: User | null) => void): () => void {
  return onIdTokenChanged(auth, listener);
}

export function currentUser(): User | null {
  return auth.currentUser;
}

export async function signUp(email: string, password: string): Promise<void> {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(user);
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password);
}

export function signOut(): Promise<void> {
  return firebaseSignOut(auth);
}

/**
 * Checks the password of whoever is signed in once more, and hands back a
 * token that says it was typed just now. The API asks for one before it
 * deletes an account.
 */
export async function confirmPassword(password: string): Promise<string> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('Signed out');
  const confirmed = await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password),
  );
  return confirmed.user.getIdToken();
}

export function resetPassword(email: string): Promise<void> {
  return sendPasswordResetEmail(auth, email);
}

export async function resendVerification(): Promise<void> {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser);
}

/**
 * Asks Firebase again whether the email address is confirmed, and replaces
 * the token with one that says so: the API reads that fact from the token.
 */
export async function refreshUser(): Promise<User | null> {
  const user = auth.currentUser;
  if (!user) return null;
  // In this order: "confirmed" reaches the page with `reload`, and by then the
  // token must say so too, or what the page asks the API next is refused.
  await user.getIdToken(true);
  await reload(user);
  return auth.currentUser;
}
