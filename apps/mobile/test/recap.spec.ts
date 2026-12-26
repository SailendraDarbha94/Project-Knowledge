import { RECAP_WAIT, type BranchRecap } from '@yggdrasil/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecapError, catchUp } from '../src/recap/catchUp';

const entry = {
  id: '0193a5b0-0000-7000-8000-000000000001',
  seq: 1,
  headline: 'It begins',
  occurredOn: '2024-01-01',
};
const recap: BranchRecap = {
  now: { text: 'Talks have stalled.', entries: [entry], sources: ['https://news.example/a'] },
  story: [{ text: 'It began in January 2024.', entries: [entry], sources: [] }],
  entriesRead: 1,
  entriesTotal: 1,
  through: '2024-01-01',
  writtenAt: '2024-01-02T03:04:05.000Z',
};

describe('“Catch me up”', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Stands in for the API, answering each request with the next of these. */
  const api = (...replies: ({ status?: number; body: unknown } | 'unreachable')[]) => {
    const asked: { url: string; method?: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const reply = replies[Math.min(asked.length, replies.length - 1)];
      asked.push({ url, method: init.method });
      if (reply === 'unreachable') throw new TypeError('Network request failed');
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    });
    return asked;
  };
  const here = 'http://192.168.1.20:4000';

  it('asks until the recap is written', async () => {
    vi.useFakeTimers();
    const asked = api(
      { body: { status: 'writing' } },
      { body: { status: 'writing' } },
      { body: { status: 'ready', recap } },
    );
    const waiting = catchUp(here, 'fusion', () => false);
    await vi.advanceTimersByTimeAsync(2 * RECAP_WAIT.everyMs);
    expect(await waiting).toEqual(recap);
    expect(asked).toHaveLength(3);
    expect(asked[0]).toEqual({ url: `${here}/v1/branches/fusion/recap`, method: 'POST' });
  });

  it('drops the answer when the reader has gone elsewhere', async () => {
    api({ body: { status: 'ready', recap } });
    expect(await catchUp(here, 'fusion', () => true)).toBeNull();
  });

  it('says why there is none, in words for the reader', async () => {
    const refusal = async () =>
      catchUp(here, 'fusion', () => false).then(
        () => 'a recap',
        (error: unknown) => (error instanceof RecapError ? error.message : `not ours: ${error}`),
      );

    api({ body: { status: 'failed', message: 'Recaps cannot be written right now.' } });
    expect(await refusal()).toBe('Recaps cannot be written right now.');

    api({ status: 404, body: { message: 'No recap is offered of the branch "fusion"' } });
    expect(await refusal()).toBe('There is no recap of this storyline.');

    api({ status: 429, body: { message: 'That is a lot in a short time. Try again in 2 minutes' } });
    expect(await refusal()).toBe('That is a lot in a short time. Try again in 2 minutes.');

    api('unreachable');
    expect(await refusal()).toBe('Could not reach Yggdrasil. Check your connection and try again.');

    api({ status: 502, body: null });
    expect(await refusal()).toBe('The recap could not be fetched. Try again in a moment.');
    // An answer in a shape this version of the app does not know is no recap either.
    api({ body: { status: 'ready', recap: { summary: 'An older shape' } } });
    expect(await refusal()).toBe('The recap could not be fetched. Try again in a moment.');
  });
});
