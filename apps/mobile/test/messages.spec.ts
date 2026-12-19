import { describe, expect, it } from 'vitest';
import { ApiError, explain } from '../src/account/messages';

describe('what a person is told when signing in goes wrong', () => {
  it('puts Firebase’s codes into words', () => {
    expect(explain({ code: 'auth/invalid-credential' }).message).toBe(
      'That email and password do not match an account.',
    );
    expect(explain({ code: 'auth/email-already-in-use' }).message).toMatch(/Sign in instead/);
    expect(explain({ code: 'auth/network-request-failed' }).message).toMatch(/connection/);
  });

  it('says so when Google refuses the Firebase key, however the code is spelled', () => {
    for (const code of [
      'auth/invalid-api-key',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
    ]) {
      expect(explain({ code }).message).toMatch(/rejected its Firebase API key/);
    }
  });

  it('never shows a code it has no words for', () => {
    expect(explain({ code: 'auth/something-new' }).message).toBe('Something went wrong. Try again.');
    expect(explain(null).message).toBe('Something went wrong. Try again.');
  });

  it('passes on what the API says about a handle, and its own words otherwise', () => {
    expect(explain(new ApiError(409, 'That handle is taken')).message).toBe('That handle is taken.');
    expect(explain(new ApiError(400, 'Validation failed')).message).toMatch(/3 to 24/);
    expect(explain(new ApiError(401, 'Unauthorized')).message).toMatch(/Sign in again/);
    expect(explain(new ApiError(503, 'Unavailable')).message).toMatch(/could not be reached/);
  });

  it('keeps a plain sentence as it is', () => {
    expect(explain(new Error('You are signed out. Sign in again.')).message).toBe(
      'You are signed out. Sign in again.',
    );
  });
});
