/**
 * The Firebase web config: the same four values the website uses. They only
 * identify the project to Google and are public by design. What an account
 * may do is decided by the API, which verifies each sign-in token itself.
 *
 * Each variable is read in full (`process.env.EXPO_PUBLIC_…`) because Expo
 * swaps exactly that text for its value when it bundles the app.
 */
export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
};

/**
 * Set to talk to a local Firebase Auth emulator instead of the real service.
 * A phone cannot reach an emulator that listens on the computer's own
 * `127.0.0.1`, so this is for the browser preview.
 */
export const authEmulatorUrl = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ?? '';

/** False in a fresh checkout, where the app only reads. */
export const signInConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
