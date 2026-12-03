/** Who a sign-in token says the caller is. */
export interface Identity {
  /** The identity provider's permanent id for this person. */
  uid: string;
  emailVerified: boolean;
}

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
