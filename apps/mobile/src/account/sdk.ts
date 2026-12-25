/**
 * Everything the app asks of Firebase Authentication, in the same words the
 * website uses (`apps/web/src/lib/account/firebase.ts`).
 */
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { openAuth } from './firebase';

export type { User };

/** Calls back on sign-in, sign-out and whenever the token is renewed. */
export function watchUser(listener: (user: User | null) => void): () => void {
  return onIdTokenChanged(openAuth(), listener);
}

export function currentUser(): User | null {
  return openAuth().currentUser;
}

export async function signUp(email: string, password: string): Promise<void> {
  const { user } = await createUserWithEmailAndPassword(openAuth(), email, password);
  await sendEmailVerification(user);
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(openAuth(), email, password);
}

export function signOut(): Promise<void> {
  return firebaseSignOut(openAuth());
}

/**
 * Checks the password of whoever is signed in once more, and hands back a
 * token that says it was typed just now. The API asks for one before it
 * deletes an account.
 */
export async function confirmPassword(password: string): Promise<string> {
  const user = openAuth().currentUser;
  if (!user?.email) throw new Error('You are signed out. Sign in again.');
  const confirmed = await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password),
  );
  return confirmed.user.getIdToken();
}

export function resetPassword(email: string): Promise<void> {
  return sendPasswordResetEmail(openAuth(), email);
}

export async function resendVerification(): Promise<void> {
  const user = openAuth().currentUser;
  if (user) await sendEmailVerification(user);
}

/**
 * Asks Firebase again whether the email address is confirmed, and replaces
 * the token with one that says so: the API reads that fact from the token.
 */
export async function refreshUser(): Promise<User | null> {
  const auth = openAuth();
  if (!auth.currentUser) return null;
  // In this order: "confirmed" reaches the app with `reload`, and by then the
  // token must say so too, or what the app asks the API next is refused.
  await auth.currentUser.getIdToken(true);
  await reload(auth.currentUser);
  return auth.currentUser;
}
