import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { loadEnv } from '../config.js';
import { TokenVerifier, type Identity } from './token-verifier.js';

const APP_NAME = 'yggdrasil-api';

/**
 * Accepts ID tokens issued by Firebase Authentication for one project.
 * Verifying needs only the project id: the SDK checks the signature against
 * Google's public keys, so the API holds no Firebase secret.
 */
@Injectable()
export class FirebaseTokenVerifier extends TokenVerifier {
  private readonly logger = new Logger('SignIn');
  private readonly auth: Auth | null;

  constructor() {
    super();
    const env = loadEnv();
    if (!env.FIREBASE_PROJECT_ID) {
      this.auth = null;
      this.logger.warn(
        'Sign-in is off: set FIREBASE_PROJECT_ID to accept Firebase accounts',
      );
      return;
    }
    const app =
      getApps().find((existing) => existing.name === APP_NAME) ??
      initializeApp({ projectId: env.FIREBASE_PROJECT_ID }, APP_NAME);
    this.auth = getAuth(app);
    this.logger.log(
      env.FIREBASE_AUTH_EMULATOR_HOST
        ? `Accepting accounts from the Firebase Auth emulator at ${env.FIREBASE_AUTH_EMULATOR_HOST}`
        : `Accepting accounts from Firebase project "${env.FIREBASE_PROJECT_ID}"`,
    );
  }

  get configured(): boolean {
    return this.auth !== null;
  }

  async verify(token: string): Promise<Identity | null> {
    if (!this.auth) return null;
    try {
      const claims = await this.auth.verifyIdToken(token);
      return { uid: claims.uid, emailVerified: claims.email_verified === true };
    } catch (error) {
      // The SDK reports "could not download Google's keys" with the same code
      // as a forged token. That one is our outage, not the caller's mistake.
      if (error instanceof Error && /fetching public keys/i.test(error.message)) {
        this.logger.error(`Cannot reach Google to verify sign-in tokens: ${error.message}`);
        throw new ServiceUnavailableException('Sign-in is temporarily unavailable');
      }
      return null;
    }
  }
}
