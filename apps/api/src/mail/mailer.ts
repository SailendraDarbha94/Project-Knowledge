/** One email, in plain text. */
export interface Mail {
  /** A single address. */
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends email. A class rather than a call to a library so that the tests can
 * stand in for it, and so that changing how email goes out touches one file.
 */
export abstract class Mailer {
  /** Resolves to whether it went out: never when this server has no mail server to send through. */
  abstract send(mail: Mail): Promise<boolean>;
}
