/** One email, in plain text. */
export interface Mail {
  /** A single address. */
  to: string;
  subject: string;
  text: string;
  /**
   * For email that keeps coming, such as a digest: an address that stops it
   * when a mail program calls it, with no sign-in and nothing to read. It
   * becomes the "unsubscribe" that mail programs show beside the sender.
   */
  unsubscribe?: string;
}

/**
 * Sends email. A class rather than a call to a library so that the tests can
 * stand in for it, and so that changing how email goes out touches one file.
 */
export abstract class Mailer {
  /** False when this server has no mail server to send through, so that nothing it sends will ever arrive. */
  abstract readonly configured: boolean;

  /** Resolves to whether it went out: never when this server has no mail server to send through. */
  abstract send(mail: Mail): Promise<boolean>;
}
