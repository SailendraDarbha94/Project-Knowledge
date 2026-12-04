import { getApps, initializeApp, type App } from 'firebase-admin/app';

const APP_NAME = 'yggdrasil-api';

/**
 * The one Firebase app of this process, shared by sign-in checks and the
 * database. Checking a sign-in token needs only the project id. Reaching
 * Firestore also needs credentials, which the SDK finds by itself: on Google's
 * hosting they are built in, and elsewhere `GOOGLE_APPLICATION_CREDENTIALS`
 * names a service-account key file.
 */
export function firebaseApp(projectId: string): App {
  return (
    getApps().find((existing) => existing.name === APP_NAME) ??
    initializeApp({ projectId }, APP_NAME)
  );
}
