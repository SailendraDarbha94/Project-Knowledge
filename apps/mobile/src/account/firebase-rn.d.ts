/*
 * `firebase/auth` ships one build for phones and another for browsers, and
 * only the phone build has `getReactNativePersistence`. Metro picks the phone
 * build for iOS and Android, but the package lists its browser types first,
 * so TypeScript does not see the function. This tells it what Metro will find.
 */
import type { Persistence, ReactNativeAsyncStorage } from 'firebase/auth';

declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
