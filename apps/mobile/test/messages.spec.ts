import { describe, expect, it } from 'vitest';
import { ApiError, explain, explainDeletion } from '../src/account/messages';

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

  it('passes on that the account is suspended, or that it was too much at once', () => {
    const suspended = 'Your account is suspended. You can read and delete, but not add or change anything';
    expect(explain(new ApiError(403, suspended)).message).toBe(`${suspended}.`);
    expect(
      explain(new ApiError(429, 'That is a lot in a short time. Try again in 20 seconds')).message,
    ).toBe('That is a lot in a short time. Try again in 20 seconds.');
  });

  it('keeps a plain sentence as it is', () => {
    expect(explain(new Error('You are signed out. Sign in again.')).message).toBe(
      'You are signed out. Sign in again.',
    );
  });
});

describe('what a person is told when deleting their account goes wrong', () => {
  it('speaks of the password alone, since that is all they typed', () => {
    for (const code of ['auth/invalid-credential', 'auth/wrong-password']) {
      expect(explainDeletion({ code }).message).toBe('That password is not right.');
    }
  });

  it('passes on whether anything was removed', () => {
    const refused = 'Accounts cannot be deleted right now, so nothing was removed';
    expect(explainDeletion(new ApiError(503, refused)).message).toBe(`${refused}.`);
    expect(explainDeletion(new ApiError(403, 'Type your password again')).message).toBe(
      'Type your password again.',
    );
  });

  it('says the rest as signing in does', () => {
    expect(explainDeletion({ code: 'auth/too-many-requests' }).message).toMatch(/Wait a few/);
    expect(explainDeletion(new ApiError(500, 'Internal server error')).message).toMatch(
      /could not be reached/,
    );
  });
});
