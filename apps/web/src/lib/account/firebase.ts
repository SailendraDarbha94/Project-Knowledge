/**
 * Everything that touches the Firebase SDK. Imported on demand, after the page
 * is readable, so sign-in adds nothing to the first paint.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onIdTokenChanged,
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
  await reload(user);
  await user.getIdToken(true);
  return auth.currentUser;
}
