import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The Firebase web config: the same four values the website uses. They only
 * identify the project to Google and are public by design. What an account
 * may do is decided by the API, which verifies each sign-in token itself.
 *
 * `app.config.js` gathers them when the app is bundled: from the
 * `EXPO_PUBLIC_FIREBASE_*` variables when they are set, and otherwise from the
 * website's own settings, so developing needs nothing set up twice.
 */
const settings: Record<string, unknown> = Constants.expoConfig?.extra?.firebase ?? {};
const text = (name: string) => (typeof settings[name] === 'string' ? settings[name] : '');

export const firebaseConfig = {
  apiKey: text('apiKey'),
  authDomain: text('authDomain'),
  projectId: text('projectId'),
  appId: text('appId'),
};

/**
 * Set to talk to a local Firebase Auth emulator instead of the real service.
 */
export const authEmulatorUrl = text('authEmulatorUrl');

/**
 * True on a phone when the settings point at an emulator on the computer's own
 * `127.0.0.1`: to the phone that address is the phone itself, so nothing would
 * answer. Sign-in is switched off then, with the reason on the account screen,
 * which is kinder than a form whose every attempt fails. The browser preview
 * runs on the computer and reaches the emulator fine.
 */
export const emulatorOutOfReach =
  Platform.OS !== 'web' && /\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(authEmulatorUrl);

/** False in a fresh checkout, where the app only reads. */
export const signInConfigured =
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId) && !emulatorOutOfReach;
