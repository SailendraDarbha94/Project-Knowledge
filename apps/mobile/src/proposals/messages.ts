import { ApiError } from '../account/messages';

/** Turns a refusal from the server into a sentence a person can act on. */
export function explainRefusal(error: unknown): Error {
  if (error instanceof ApiError) {
    if (error.status === 401) return new Error('Your session has expired. Sign in again.');
    if (error.status === 400) {
      return new Error('Something in the form was not accepted. Check each date, text and source.');
    }
    if (error.status >= 500) {
      return new Error('The server could not take it just now. Try again in a moment.');
    }
    return new Error(`${error.message}.`);
  }
  return error instanceof Error ? error : new Error('Something went wrong. Try again.');
}
