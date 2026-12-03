/**
 * The Firebase web config. These values only identify the project to Google
 * and are public by design: they ship in every page. What an account may do
 * is decided by the API, which verifies each sign-in token itself.
 */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
};

/** Set to talk to a local Firebase Auth emulator instead of the real service. */
export const authEmulatorUrl =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ?? '';

/** False in a fresh checkout, where the site is read-only. */
export const signInConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId,
);
