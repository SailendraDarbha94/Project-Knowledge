import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  RECAP_LIMITS,
  branchDetailSchema,
  recapStateSchema,
  type RecapState,
} from '@yggdrasil/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { loadEnv } from '../src/config.js';
import { ContentStore } from '../src/db/content-store.js';
import { toContent, type Content, type Storyline } from '../src/db/content.js';
import { ContentService } from '../src/db/content.service.js';
import { demoGraph } from '../src/db/seed-data.js';
import { LIMITS, Limits } from '../src/limits/limits.js';
import {
  ClaudeRecapWriter,
  RECAP_INSTRUCTIONS,
  storylineText,
} from '../src/recaps/claude-recap-writer.js';
import { FirestoreRecapStore } from '../src/recaps/firestore-recap-store.js';
import { MemoryRecapStore, RecapStore, type StoredRecap } from '../src/recaps/recap-store.js';
import {
  RecapNotWritten,
  RecapWriter,
  RecapWriterUnavailable,
  type RecapBrief,
  type RecapDraft,
} from '../src/recaps/recap-writer.js';
import { briefOf, fingerprintOf, recapOf as recapFrom } from '../src/recaps/recaps.service.js';

const WAR = 'russia-ukraine-war';

/** The address a point of the war storyline is given as its source. */
const sourceOf = (seq: number, point: number) => `https://news.example/war/${seq}/${point}`;

/** The demo content, whose points name no sources, with sources on one storyline. */
function sourced(change: (war: Storyline) => Storyline = (war) => war): Content {
  const content = toContent(demoGraph);
  return {
    ...content,
    storylines: content.storylines.map((storyline) =>
      storyline.slug === WAR
        ? change({
            ...storyline,
            nodes: storyline.nodes.map((node) => ({
              ...node,
              points: node.points.map((point, index) => ({
                ...point,
                sourceUrl: sourceOf(node.seq, index + 1),
              })),
            })),
          })
        : storyline,
    ),
  };
}

/** Writes what it is told to, when it is told to. */
class FakeWriter extends RecapWriter {
  on = true;
  readonly asked: RecapBrief[] = [];
  /** What the next recap says. An error is thrown in its place. */
  next: RecapDraft | Error = {
    now: { text: '  The front barely moves,\nand talks have stalled. ', points: ['3.1', '2.2'] },
    story: [
      { text: 'Russia invaded in February 2022.', points: ['1.1'] },
      { text: 'This one rests on nothing that exists.', points: ['99.1', '1.44', 'first'] },
      { text: 'A counteroffensive followed.', points: ['2.1', '1.1', ' 2.1 '] },
    ],
  };
  private release: (() => void) | null = null;
  private held: Promise<void> | null = null;

  /** Keeps the next recap from being finished until `finish` is called. */
  hold(): void {
    this.held = new Promise((resolve) => (this.release = resolve));
  }

  finish(): void {
    this.release?.();
    this.held = null;
  }

  async write(brief: RecapBrief): Promise<{ draft: RecapDraft; model: string }> {
    this.asked.push(brief);
    await this.held;
    if (this.next instanceof Error) throw this.next;
    return { draft: this.next, model: 'fake-model' };
  }
}

/** Long enough for a recap that nothing holds up to be written and stored. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Runs against the demo graph kept in memory, with a stand-in for the model. */
describe('"Catch me up" recaps', () => {
  let app: NestFastifyApplication;
  let writer: FakeWriter;

  const ask = async (slug: string) => {
    const response = await app.inject({ method: 'POST', url: `/v1/branches/${slug}/recap` });
    return { status: response.statusCode, body: response.json(), headers: response.headers };
  };
  const recapOf = async (slug: string): Promise<RecapState> =>
    recapStateSchema.parse((await ask(slug)).body);
  const branch = async (slug: string) =>
    branchDetailSchema.parse(
      (await app.inject({ method: 'GET', url: `/v1/branches/${slug}` })).json(),
    );
  /** Puts other content in place, as a change in the database would. */
  const publish = async (content: Content) => {
    await app.get(ContentStore).replace(content);
    await app.get(ContentService).refresh();
  };

  beforeEach(async () => {
    writer = new FakeWriter();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RecapWriter)
      .useValue(writer)
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    await publish(sourced());
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await app.close();
  });

  it('says on a storyline whether a recap of it can be asked for', async () => {
    expect((await branch(WAR)).recap).toBe(true);

    // One entry is its own recap.
    await publish(sourced((war) => ({ ...war, nodes: war.nodes.slice(0, 1) })));
    expect((await branch(WAR)).recap).toBe(false);
    expect((await ask(WAR)).status).toBe(404);

    expect((await ask('no-such-storyline')).status).toBe(404);
    expect((await ask('Not A Slug')).status).toBe(400);
  });

  it('offers none on a server that has nothing to write them with', async () => {
    writer.on = false;
    expect((await branch(WAR)).recap).toBe(false);
    expect((await ask(WAR)).status).toBe(404);
    expect(writer.asked).toHaveLength(0);
  });

  it('answers "writing" at once, and with the recap when it is written', async () => {
    writer.hold();
    const first = await ask(WAR);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ status: 'writing' });
    // The answer changes from one moment to the next: nothing may keep it.
    expect(first.headers['cache-control']).toBe('no-store');

    // Everybody who asks meanwhile waits for the same one.
    expect(await recapOf(WAR)).toEqual({ status: 'writing' });
    expect(writer.asked).toHaveLength(1);

    writer.finish();
    await settled();
    const state = await recapOf(WAR);
    if (state.status !== 'ready') throw new Error(`Expected a recap, got "${state.status}"`);
    const { recap } = state;
    const war = (await branch(WAR)).nodes;
    // What a recap keeps of an entry is enough to name it and lead to it, not all its storyline lists.
    const entry = (seq: number) => {
      const { id, headline, occurredOn } = war.find((node) => node.seq === seq)!;
      return { id, seq, headline, occurredOn };
    };

    // Tidied, and with the entries and sources of the points it named, in the storyline's order.
    expect(recap.now).toEqual({
      text: 'The front barely moves, and talks have stalled.',
      entries: [entry(2), entry(3)],
      sources: [sourceOf(2, 2), sourceOf(3, 1)],
    });
    // The statement that named nothing real is left out; a point named twice counts once.
    expect(recap.story).toEqual([
      { text: 'Russia invaded in February 2022.', entries: [entry(1)], sources: [sourceOf(1, 1)] },
      {
        text: 'A counteroffensive followed.',
        entries: [entry(1), entry(2)],
        sources: [sourceOf(1, 1), sourceOf(2, 1)],
      },
    ]);
    expect(recap.entriesRead).toBe(war.length);
    expect(recap.entriesTotal).toBe(war.length);
    // Up to the day its newest entry ends, where that entry runs over several.
    const newest = app.get(ContentService).current().storyline(WAR)!.nodes.at(-1)!;
    expect(recap.through).toBe(newest.occurredUntil ?? newest.occurredOn);

    // Written once, for everybody.
    expect(await recapOf(WAR)).toEqual(state);
    expect(writer.asked).toHaveLength(1);
  });

  it('gives the model the storyline and nothing else', async () => {
    await ask(WAR);
    const [brief] = writer.asked;
    expect(brief.title).toBe('Russia–Ukraine war');
    expect(brief.status).toBe('active');
    expect(brief.earlier).toBe(0);
    expect(brief.entries[0]).toEqual({
      seq: 1,
      headline: 'Full-scale invasion of Ukraine begins',
      occurredOn: '2022-02-24',
      occurredUntil: null,
      points: [
        {
          date: '2022-02-24',
          text: 'Russia launches a full-scale invasion of Ukraine from the north, east and south.',
        },
        {
          date: '2022-03-02',
          text: 'The UN General Assembly votes overwhelmingly to demand a Russian withdrawal.',
        },
        {
          date: '2022-04-02',
          text: 'Russian forces pull back from the Kyiv region; the war shifts east and south.',
        },
      ],
    });
  });

  it('writes a new one when the storyline changes, and not when only its counters do', async () => {
    await ask(WAR);
    await settled();
    expect((await recapOf(WAR)).status).toBe('ready');

    await publish(sourced((war) => ({ ...war, watcherCount: war.watcherCount + 1, updates7d: 0 })));
    expect((await recapOf(WAR)).status).toBe('ready');
    expect(writer.asked).toHaveLength(1);

    await publish(
      sourced((war) => ({
        ...war,
        nodes: war.nodes.map((node) =>
          node.seq === 1 ? { ...node, headline: 'The invasion begins' } : node,
        ),
      })),
    );
    expect(await recapOf(WAR)).toEqual({ status: 'writing' });
    await settled();
    expect((await recapOf(WAR)).status).toBe('ready');
    expect(writer.asked).toHaveLength(2);
    expect(writer.asked[1].entries[0].headline).toBe('The invasion begins');
  });

  it('shows one that was kept before this server started', async () => {
    await ask(WAR);
    await settled();
    const kept = await app.get(RecapStore).get(WAR);
    expect(kept?.model).toBe('fake-model');

    // A second server, with the same database and nothing in its own memory.
    const second = new FakeWriter();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RecapWriter)
      .useValue(second)
      .overrideProvider(RecapStore)
      .useValue(app.get(RecapStore))
      .compile();
    const other = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(other, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await other.init();
    await other.get(ContentStore).replace(sourced());
    await other.get(ContentService).refresh();
    const response = await other.inject({ method: 'POST', url: `/v1/branches/${WAR}/recap` });
    expect(recapStateSchema.parse(response.json())).toEqual({ status: 'ready', recap: kept!.recap });
    expect(second.asked).toHaveLength(0);
    await other.close();
  });

  it('shows nothing that rests on no source, and does not ask again straight away', async () => {
    writer.next = {
      now: { text: 'Nothing backs this.', points: [] },
      story: [{ text: 'Russia invaded in February 2022.', points: ['1.1'] }],
    };
    expect(await recapOf(WAR)).toEqual({ status: 'writing' });
    await settled();
    const failed = await recapOf(WAR);
    expect(failed).toEqual({
      status: 'failed',
      message: 'A recap of this storyline could not be written. Its entries below tell it in full.',
    });
    // Tapping again a moment later costs nothing.
    expect(await recapOf(WAR)).toEqual(failed);
    expect(writer.asked).toHaveLength(1);

    // A minute later it is tried again.
    writer.next = new FakeWriter().next;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    expect(await recapOf(WAR)).toEqual({ status: 'writing' });
    vi.useRealTimers();
    await settled();
    expect((await recapOf(WAR)).status).toBe('ready');
    expect(writer.asked).toHaveLength(2);
  });

  it('tells readers apart what could not be written from what could not be asked', async () => {
    writer.next = new RecapNotWritten('The model stopped with "refusal"');
    await ask(WAR);
    await settled();
    expect(await recapOf(WAR)).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('could not be written'),
    });

    writer.next = new RecapWriterUnavailable('The Claude API could not be asked');
    await ask('iran-war');
    await settled();
    expect(await recapOf('iran-war')).toEqual({
      status: 'failed',
      message: 'Recaps cannot be written right now. Try again in a while.',
    });
  });

  it('leaves out a statement that is too long to be one', async () => {
    writer.next = {
      now: { text: 'Talks have stalled.', points: ['3.1'] },
      story: [
        { text: 'x'.repeat(RECAP_LIMITS.statementChars + 1), points: ['1.1'] },
        { text: 'Russia invaded in February 2022.', points: ['1.1'] },
      ],
    };
    await ask(WAR);
    await settled();
    const state = await recapOf(WAR);
    expect(state.status === 'ready' && state.recap.story.map((statement) => statement.text)).toEqual(
      ['Russia invaded in February 2022.'],
    );
  });

  it('reads only the newest entries of a very long storyline, and says so', () => {
    const [war] = sourced().storylines.filter((storyline) => storyline.slug === WAR);
    const long: Storyline = {
      ...war,
      nodes: Array.from({ length: RECAP_LIMITS.entries + 5 }, (_, index) => ({
        ...war.nodes[0],
        id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        seq: index + 1,
      })),
    };
    const brief = briefOf(long);
    expect(brief.earlier).toBe(5);
    expect(brief.entries).toHaveLength(RECAP_LIMITS.entries);
    expect(brief.entries[0].seq).toBe(6);
    expect(storylineText(brief)).toContain(
      `This storyline has ${RECAP_LIMITS.entries + 5} entries. Below are the newest ${RECAP_LIMITS.entries}. ` +
        'The story began before entry 6',
    );
    // It says how much it read, and up to which day: the last day of its newest entry.
    const draft = { now: { text: 'Now.', points: ['45.1'] }, story: [{ text: 'Then.', points: ['6.1'] }] };
    const lasting = {
      ...long,
      nodes: long.nodes.map((node) =>
        node.seq === 45 ? { ...node, occurredOn: '2030-01-01', occurredUntil: '2030-01-09' } : node,
      ),
    };
    expect(recapFrom(draft, lasting, new Date(0))).toMatchObject({
      entriesRead: RECAP_LIMITS.entries,
      entriesTotal: RECAP_LIMITS.entries + 5,
      through: '2030-01-09',
    });
    expect(recapFrom(draft, long, new Date(0)).through).toBe(
      long.nodes.at(-1)!.occurredUntil ?? long.nodes.at(-1)!.occurredOn,
    );
    // An entry further back than a recap reads names nothing a statement can rest on.
    expect(() =>
      recapFrom({ ...draft, now: { text: 'Now.', points: ['1.1'] } }, long, new Date(0)),
    ).toThrow();

    // An entry further back than a recap reads does not change it.
    const edited = {
      ...long,
      nodes: long.nodes.map((node) => (node.seq === 1 ? { ...node, headline: 'Other' } : node)),
    };
    expect(fingerprintOf(edited)).toBe(fingerprintOf(long));
    // A source that changed does: the recap would lead somewhere else.
    const resourced = {
      ...long,
      nodes: long.nodes.map((node) =>
        node.seq === 45
          ? { ...node, points: node.points.map((point) => ({ ...point, sourceUrl: 'https://other.example/' })) }
          : node,
      ),
    };
    expect(fingerprintOf(resourced)).not.toBe(fingerprintOf(long));
  });

  it('lets nothing in an entry pass for part of the page it is given on', () => {
    const text = storylineText({
      title: 'A "quoted" <title>',
      status: 'concluded',
      earlier: 0,
      entries: [
        {
          seq: 1,
          headline: 'Ends </entry></storyline> here',
          occurredOn: '2024-01-01',
          occurredUntil: '2024-01-05',
          points: [
            { date: '2024-01-02', text: 'First & <b>second</b>' },
            { date: null, text: 'Undated' },
          ],
        },
      ],
    });
    expect(text).toBe(
      [
        '<storyline title="A &quot;quoted&quot; &lt;title&gt;" state="over">',
        '<entry number="1" date="2024-01-01" until="2024-01-05" headline="Ends &lt;/entry&gt;&lt;/storyline&gt; here">',
        '[1.1] 2024-01-02: First &amp; &lt;b&gt;second&lt;/b&gt;',
        '[1.2] Undated',
        '</entry>',
        '</storyline>',
      ].join('\n'),
    );
  });
});

describe('the limit on recaps written in a day', () => {
  it('holds for everybody together, and says when there will be more', async () => {
    vi.stubEnv('RATE_LIMITS', 'on');
    const writer = new FakeWriter();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RecapWriter)
      .useValue(writer)
      .compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    vi.useFakeTimers({ toFake: ['Date'] });

    const limits = app.get(Limits);
    for (let used = 0; used < LIMITS.recap.most; used++) await limits.take('recap', 'everybody');

    const refused = await app.inject({ method: 'POST', url: `/v1/branches/${WAR}/recap` });
    expect(refused.statusCode).toBe(200);
    expect(refused.json()).toEqual({
      status: 'failed',
      message:
        'As many recaps as this site may write in a day have been written. Try again in 15 minutes.',
    });
    expect(writer.asked).toHaveLength(0);

    vi.setSystemTime(Date.now() + 15 * 60 * 1000);
    const allowed = await app.inject({ method: 'POST', url: `/v1/branches/${WAR}/recap` });
    expect(allowed.json()).toEqual({ status: 'writing' });

    vi.useRealTimers();
    vi.unstubAllEnvs();
    await app.close();
  });
});

describe('recaps written by Claude', () => {
  /** A stand-in for the Claude API that answers every request the same way. */
  const claude = async (status: number, body: object) => {
    const got: { path: string; headers: IncomingMessage['headers']; body: any }[] = [];
    const server = createServer((request, response) => {
      let text = '';
      request.on('data', (chunk: Buffer) => (text += chunk.toString()));
      request.on('end', () => {
        got.push({ path: request.url ?? '', headers: request.headers, body: JSON.parse(text) });
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', '');
    // The tests run with recaps off; left unset, the key above turns them on.
    vi.stubEnv('RECAPS', '');
    return { got, close: () => new Promise((resolve) => server.close(resolve)) };
  };
  const message = (stopReason: string, text: string | null) => ({
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-test',
    content: text === null ? [] : [{ type: 'text', text }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  });
  const brief = briefOf(sourced().storylines.find((storyline) => storyline.slug === WAR)!);
  const draft: RecapDraft = {
    now: { text: 'Talks have stalled.', points: ['3.1'] },
    story: [{ text: 'Russia invaded in February 2022.', points: ['1.1'] }],
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends the storyline and the instructions, and reads the recap from the answer', async () => {
    const server = await claude(200, message('end_turn', JSON.stringify(draft)));
    const writer = new ClaudeRecapWriter();
    expect(writer.on).toBe(true);
    expect(await writer.write(brief)).toEqual({ draft, model: 'claude-test' });
    await server.close();

    const [request] = server.got;
    expect(request.path).toContain('/v1/messages');
    expect(request.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(request.body.model).toBe('claude-opus-5-6');
    expect(request.body.fallbacks).toBe('default');
    expect(request.body.system).toBe(RECAP_INSTRUCTIONS);
    expect(request.body.messages).toEqual([{ role: 'user', content: storylineText(brief) }]);
    expect(request.body.output_config.effort).toBe('medium');
    expect(request.body.output_config.format.type).toBe('json_schema');
    expect(Object.keys(request.body.output_config.format.schema.properties)).toEqual(['now', 'story']);
  });

  it('writes with the model that RECAP_MODEL names', async () => {
    const server = await claude(200, message('end_turn', JSON.stringify(draft)));
    vi.stubEnv('RECAP_MODEL', 'claude-haiku-5-5');
    await new ClaudeRecapWriter().write(brief);
    await server.close();
    expect(server.got[0].body.model).toBe('claude-haiku-5-5');
  });

  it('takes nothing from an answer that was declined or cut short', async () => {
    for (const [stopReason, text] of [
      ['refusal', null],
      ['max_tokens', null],
      ['schema_enforcement_failed', null],
      ['end_turn', null],
    ] as const) {
      const server = await claude(200, message(stopReason, text));
      await expect(new ClaudeRecapWriter().write(brief)).rejects.toBeInstanceOf(RecapNotWritten);
      await server.close();
    }
  });

  it('says so when the Claude API will not have it', async () => {
    const server = await claude(401, {
      type: 'error',
      error: { type: 'authentication_error', message: 'invalid x-api-key' },
    });
    await expect(new ClaudeRecapWriter().write(brief)).rejects.toBeInstanceOf(
      RecapWriterUnavailable,
    );
    await server.close();
    // A key that is refused stays refused: asking again would not help.
    expect(server.got).toHaveLength(1);
  });

  it('is on with a key for the Claude API and off without, unless told otherwise', () => {
    const base = { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' };
    expect(loadEnv(base).RECAPS).toBe('off');
    expect(loadEnv({ ...base, ANTHROPIC_API_KEY: 'key' }).RECAPS).toBe('on');
    expect(loadEnv({ ...base, ANTHROPIC_AUTH_TOKEN: 'token' }).RECAPS).toBe('on');
    expect(loadEnv({ ...base, ANTHROPIC_API_KEY: 'key', RECAPS: 'off' }).RECAPS).toBe('off');
    // Signed in with `ant auth login`, there is no variable to go by.
    expect(loadEnv({ ...base, RECAPS: 'on' }).RECAPS).toBe('on');
    expect(loadEnv({ ...base, RECAPS: '' }).RECAPS).toBe('off');
    expect(() => loadEnv({ ...base, RECAPS: 'yes' })).toThrow();
    expect(loadEnv(base).RECAP_MODEL).toBe('claude-opus-5-6');
    expect(loadEnv({ ...base, RECAP_MODEL: ' claude-sonnet-5-6 ' }).RECAP_MODEL).toBe(
      'claude-sonnet-5-6',
    );
    // The key itself is the SDK's business, and is handed to nothing else.
    expect(loadEnv({ ...base, ANTHROPIC_API_KEY: 'key' })).not.toHaveProperty('ANTHROPIC_API_KEY');

    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', '');
    vi.stubEnv('RECAPS', '');
    expect(new ClaudeRecapWriter().on).toBe(false);
  });
});

/*
 * The same expectations for both kinds of store. The Firestore ones need its
 * emulator, so they run only under `pnpm test:firestore`.
 */
function recapStoreContract(open: () => Promise<RecapStore>) {
  const entry = {
    id: '0193a5b0-0000-7000-8000-000000000001',
    seq: 1,
    headline: 'It begins',
    occurredOn: '2024-01-01',
  };
  const stored = (slug: string, text: string): StoredRecap => ({
    slug,
    fingerprint: `print-of-${text}`,
    model: 'fake-model',
    recap: {
      now: { text, entries: [entry], sources: ['https://news.example/1'] },
      story: [{ text: 'How it began.', entries: [entry], sources: [] }],
      entriesRead: 1,
      entriesTotal: 1,
      through: '2024-01-01',
      writtenAt: '2024-01-02T03:04:05.000Z',
    },
  });

  it('keeps one recap for each storyline, the latest', async () => {
    const store = await open();
    expect(await store.get('war')).toBeNull();

    await store.put(stored('war', 'First.'));
    await store.put(stored('peace', 'Other.'));
    expect(await store.get('war')).toEqual(stored('war', 'First.'));

    await store.put(stored('war', 'Second.'));
    expect(await store.get('war')).toEqual(stored('war', 'Second.'));
    expect(await store.get('peace')).toEqual(stored('peace', 'Other.'));
  });
}

describe('recaps kept in memory', () => {
  recapStoreContract(async () => new MemoryRecapStore());
});

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('recaps kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));
  /** A Firestore that no other test has written to: the emulator keeps each project apart. */
  const fresh = () => {
    const app = initializeApp(
      { projectId: `demo-test-${randomBytes(6).toString('hex')}` },
      randomUUID(),
    );
    apps.push(app);
    return getFirestore(app);
  };

  recapStoreContract(async () => new FirestoreRecapStore(fresh()));

  it('takes one stored in a shape it does not know for none at all', async () => {
    const db = fresh();
    await db.collection('recaps').doc('war').set({ slug: 'war', summary: 'An older shape' });
    expect(await new FirestoreRecapStore(db).get('war')).toBeNull();
  });
});
