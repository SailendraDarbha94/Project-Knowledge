/**
 * Firebase sign-in on a phone. Metro picks this file over `firebase.ts` for
 * iOS and Android.
 *
 * A phone has no browser storage, so the SDK is told to keep the session in
 * the app's own storage; without that, people would be signed out every time
 * the app closed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { authEmulatorUrl, firebaseConfig } from './config';

let auth: Auth | undefined;

/** The one sign-in session of this app. Made on first use, so an app with no Firebase project never touches the SDK. */
export function openAuth(): Auth {
  if (auth) return auth;
  if (getApps().length > 0) {
    // A fast refresh evaluates this module again; the session made before it stands.
    auth = getAuth(getApp());
  } else {
    auth = initializeAuth(initializeApp(firebaseConfig), {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  }
  if (authEmulatorUrl && !auth.emulatorConfig) {
    connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  }
  return auth;
}
