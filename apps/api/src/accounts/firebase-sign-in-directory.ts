import { Injectable, Logger } from '@nestjs/common';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { loadEnv } from '../config.js';
import { firebaseApp } from '../firebase.js';
import { SignInDirectory } from './sign-in-directory.js';

const isGone = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'auth/user-not-found';

/**
 * Firebase Authentication's own list of users. Unlike checking a token, this
 * needs credentials: the service-account key the API already uses to reach
 * Firestore, or what Google's hosting provides. The Auth emulator needs none.
 */
@Injectable()
export class FirebaseSignInDirectory extends SignInDirectory {
  private readonly logger = new Logger('SignIn');
  private readonly auth: Auth | null;

  constructor() {
    super();
    const env = loadEnv();
    this.auth = env.FIREBASE_PROJECT_ID ? getAuth(firebaseApp(env.FIREBASE_PROJECT_ID)) : null;
  }

  async canRemove(uid: string): Promise<boolean> {
    if (!this.auth) return false;
    try {
      // Reading a user takes the same credentials and role as deleting one.
      await this.auth.getUser(uid);
      return true;
    } catch (error) {
      if (isGone(error)) return true;
      this.logger.error(
        'Accounts cannot be deleted: Firebase Authentication refused this server. It needs ' +
          'a service account that may manage users (see "Deleting an account" in the ' +
          `README). Google's library said: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async confirmedEmail(uid: string): Promise<string | null> {
    if (!this.auth) return null;
    try {
      const user = await this.auth.getUser(uid);
      return user.emailVerified && user.email ? user.email.toLowerCase() : null;
    } catch (error) {
      if (isGone(error)) return null;
      throw error;
    }
  }

  async remove(uid: string): Promise<void> {
    if (!this.auth) throw new Error('Sign-in is not set up on this server');
    try {
      await this.auth.deleteUser(uid);
    } catch (error) {
      if (!isGone(error)) throw error;
    }
  }
}
