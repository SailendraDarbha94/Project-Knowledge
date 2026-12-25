/** Who a sign-in token says the caller is. */
export interface Identity {
  /** The identity provider's permanent id for this person. */
  uid: string;
  /**
   * The address they sign in with, in lower case. Anybody can sign up with
   * anybody's address, so it says who somebody is only once it is confirmed:
   * see `confirmedEmail`.
   */
  email?: string;
  emailVerified: boolean;
  /**
   * When this person last proved who they are by typing their password. A
   * token is renewed for as long as they stay signed in, so it can be much
   * newer than this. Left out when the token does not say.
   */
  signedInAt?: Date;
}

/** The email address that certainly belongs to this person. Null until they have confirmed it. */
export const confirmedEmail = (identity: Identity): string | null =>
  identity.emailVerified && identity.email ? identity.email : null;

/**
 * Checks sign-in tokens. A class rather than a call to Firebase so that the
 * tests can stand in for it, and so that changing provider touches one file.
 */
export abstract class TokenVerifier {
  /** False when no identity provider is set up, as in a fresh checkout. */
  abstract readonly configured: boolean;

  /** Resolves to null for a token that is malformed, expired or forged. */
  abstract verify(token: string): Promise<Identity | null>;
}
