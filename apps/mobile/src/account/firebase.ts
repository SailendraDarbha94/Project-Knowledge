/**
 * Firebase sign-in in the browser preview (`expo start --web`). On a phone,
 * `firebase.native.ts` takes this file's place: there the session has to be
 * kept in the app's own storage, which a browser does by itself.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { authEmulatorUrl, firebaseConfig } from './config';

let auth: Auth | undefined;

/** The one sign-in session of this app. Made on first use, so an app with no Firebase project never touches the SDK. */
export function openAuth(): Auth {
  if (auth) return auth;
  auth = getAuth(getApps().length > 0 ? getApp() : initializeApp(firebaseConfig));
  if (authEmulatorUrl && !auth.emulatorConfig) {
    connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  }
  return auth;
}
