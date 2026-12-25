/**
 * The sign-ins themselves, as the identity provider keeps them: the email
 * address and the password. A class rather than a call to Firebase for the
 * same reasons as `TokenVerifier`. Checking a token needs no secret; changing
 * this does, so the two are kept apart.
 */
export abstract class SignInDirectory {
  /**
   * Whether this server can remove sign-ins at all. Asked before anything
   * else is deleted, so a server that lacks the permission deletes nothing.
   */
  abstract canRemove(uid: string): Promise<boolean>;

  /**
   * Removes a sign-in for good, email address and password included. Removing
   * one that is not there is not an error.
   */
  abstract remove(uid: string): Promise<void>;
}
