import {
  RECAP_WAIT,
  awaitRecap,
  sourceNames,
  type BranchRecap,
  type RecapState,
} from '@yggdrasil/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecapError, catchUp } from '../src/lib/recaps/api';

const entry = {
  id: '0193a5b0-0000-7000-8000-000000000001',
  seq: 1,
  headline: 'It begins',
  occurredOn: '2024-01-01',
};
const recap: BranchRecap = {
  now: { text: 'Talks have stalled.', entries: [entry], sources: ['https://www.news.example/a'] },
  story: [{ text: 'It began in January 2024.', entries: [entry], sources: [] }],
  entriesRead: 1,
  entriesTotal: 1,
  through: '2024-01-01',
  writtenAt: '2024-01-02T03:04:05.000Z',
};

/** Answers in turn, and repeats the last answer after that. */
const answers = (...states: RecapState[]) => {
  let asked = 0;
  const ask = async () => states[Math.min(asked++, states.length - 1)];
  return { ask, asked: () => asked };
};
const noPause = async () => {};

describe('waiting for a recap', () => {
  it('asks again while it is being written, and hands over what comes', async () => {
    const pauses: number[] = [];
    const server = answers({ status: 'writing' }, { status: 'writing' }, { status: 'ready', recap });
    const state = await awaitRecap(server.ask, () => false, async (ms) => void pauses.push(ms));
    expect(state).toEqual({ status: 'ready', recap });
    expect(server.asked()).toBe(3);
    expect(pauses).toEqual([RECAP_WAIT.everyMs, RECAP_WAIT.everyMs]);

    const failed: RecapState = { status: 'failed', message: 'Not today.' };
    expect(await awaitRecap(answers(failed).ask, () => false, noPause)).toEqual(failed);
  });

  it('gives up after a while, without saying it will never come', async () => {
    const server = answers({ status: 'writing' });
    const state = await awaitRecap(server.ask, () => false, noPause);
    expect(state).toEqual({
      status: 'failed',
      message: 'The recap is taking longer than usual. Try again in a moment.',
    });
    expect(server.asked()).toBe(RECAP_WAIT.forMs / RECAP_WAIT.everyMs + 1);
  });

  it('stops asking once nobody is waiting', async () => {
    let gone = false;
    const server = answers({ status: 'writing' });
    const state = await awaitRecap(
      server.ask,
      () => gone,
      async () => {
        gone = true;
      },
    );
    expect(state).toBeNull();
    expect(server.asked()).toBe(1);
  });
});

describe('asking the site for a recap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Stands in for the site's `/api`, answering each request with the next of these. */
  const site = (...replies: { status?: number; body: unknown }[]) => {
    const asked: { url: string; method?: string; body?: unknown }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const reply = replies[Math.min(asked.length, replies.length - 1)];
      asked.push({ url, method: init.method, body: init.body });
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    });
    return asked;
  };

  it('posts to the storyline, with nothing in the request, until the recap is there', async () => {
    vi.useFakeTimers();
    const asked = site({ body: { status: 'writing' } }, { body: { status: 'ready', recap } });
    const waiting = catchUp('fusion', () => false);
    await vi.advanceTimersByTimeAsync(RECAP_WAIT.everyMs);
    expect(await waiting).toEqual(recap);
    expect(asked).toEqual([
      { url: '/api/v1/branches/fusion/recap', method: 'POST', body: undefined },
      { url: '/api/v1/branches/fusion/recap', method: 'POST', body: undefined },
    ]);
  });

  it('says why there is none, in words for the reader', async () => {
    site({ body: { status: 'failed', message: 'Recaps cannot be written right now.' } });
    await expect(catchUp('fusion', () => false)).rejects.toEqual(
      new RecapError('Recaps cannot be written right now.'),
    );

    site({ status: 404, body: { message: 'No recap is offered of the branch "fusion"' } });
    await expect(catchUp('fusion', () => false)).rejects.toEqual(
      new RecapError('There is no recap of this storyline.'),
    );

    site({ status: 429, body: { message: 'That is a lot in a short time. Try again in 2 minutes' } });
    await expect(catchUp('fusion', () => false)).rejects.toEqual(
      new RecapError('That is a lot in a short time. Try again in 2 minutes.'),
    );

    site({ status: 502, body: null });
    await expect(catchUp('fusion', () => false)).rejects.toBeInstanceOf(RecapError);
    // An answer in a shape this page does not know is no recap either.
    site({ body: { status: 'ready', recap: { summary: 'An older shape' } } });
    await expect(catchUp('fusion', () => false)).rejects.toBeInstanceOf(RecapError);
  });

  it('calls a source by the name of its site, and numbers a site that is named again', () => {
    expect(
      sourceNames([
        'https://www.reuters.com/world/europe/a-story-2024-01-01/',
        'https://news.un.org/en/story/2024/01/1',
        'https://www.reuters.com/world/europe/another-story-2024-02-01/',
        'https://reuters.com:443/a-third',
      ]),
    ).toEqual(['reuters.com', 'news.un.org', 'reuters.com (2)', 'reuters.com (3)']);
    expect(sourceNames([])).toEqual([]);
  });
});
