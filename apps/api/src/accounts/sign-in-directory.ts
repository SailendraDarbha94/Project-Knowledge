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

  /**
   * The email address of a sign-in, once its holder has confirmed it. Null
   * until then, and for a sign-in that is gone. For writing to somebody who
   * is not here to hand over a token: this server keeps no copy of anybody's
   * address, so it asks each time.
   */
  abstract confirmedEmail(uid: string): Promise<string | null>;
}
