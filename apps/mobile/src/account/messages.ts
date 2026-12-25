/** Thrown when the API refuses a signed-in request, with its status and its own words. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const SIGN_IN_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match an account.',
  'auth/wrong-password': 'That email and password do not match an account.',
  'auth/user-not-found': 'That email and password do not match an account.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/missing-email': 'Type your email address.',
  'auth/missing-password': 'Type your password.',
  'auth/weak-password': 'Choose a longer password.',
  'auth/password-does-not-meet-requirements':
    'That password does not meet the requirements. Try a longer one with mixed characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed':
    'Could not reach the sign-in service. Check your connection and try again.',
  // The Firebase project exists but email sign-in has not been enabled in its console.
  'auth/configuration-not-found': 'Email sign-in is not switched on for Yggdrasil yet.',
  'auth/operation-not-allowed': 'Email sign-in is not switched on for Yggdrasil yet.',
};

/**
 * Turns whatever went wrong while signing in, or while changing the account,
 * into a sentence a person can act on. The same wording as the website.
 */
export function explain(error: unknown): Error {
  if (error instanceof ApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    // The API's own words: the handle is taken, the account is suspended, or too much at once.
    if ([403, 409, 429].includes(error.status)) return new Error(`${error.message}.`);
    if (error.status === 400) {
      return new Error('Use 3 to 24 lower-case letters, digits or underscores.');
    }
    return new Error('The server could not be reached. Try again in a moment.');
  }
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  // Google's wording for a refused key becomes the code itself, full stops and
  // all ("auth/api-key-not-valid.-please-pass-a-valid-api-key."), so match its start.
  if (code.startsWith('auth/api-key-not-valid') || code === 'auth/invalid-api-key') {
    return new Error(
      'Sign-in is set up wrongly in this copy of the app: Google rejected its Firebase API key.',
    );
  }
  if (!code && error instanceof Error && error.message) return error;
  return new Error(SIGN_IN_MESSAGES[code] ?? 'Something went wrong. Try again.');
}

/** The same for deleting the account, where a password is all the person typed. */
export function explainDeletion(error: unknown): Error {
  // The API's own words: they say whether anything was removed.
  if (error instanceof ApiError && [401, 403, 503].includes(error.status)) {
    return new Error(`${error.message}.`);
  }
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return new Error('That password is not right.');
  }
  return explain(error);
}
