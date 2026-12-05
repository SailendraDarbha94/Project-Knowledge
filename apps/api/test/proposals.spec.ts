import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { NODE_LIMITS, proposalSchema } from '@yggdrasil/shared';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { toContent } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';
import { MAX_OPEN_PROPOSALS } from '../src/proposals/proposals.service.js';

class FakeVerifier extends TokenVerifier {
  readonly configured = true;
  readonly people = new Map<string, Identity>([
    ['token-ada', { uid: 'uid-ada', emailVerified: true }],
    ['token-bob', { uid: 'uid-bob', emailVerified: false }],
    ['token-cy', { uid: 'uid-cy', emailVerified: true }],
  ]);

  async verify(token: string): Promise<Identity | null> {
    return this.people.get(token) ?? null;
  }
}

const content = toContent(demoGraph);
const active = content.storylines.filter((s) => s.status === 'active');
/** An active storyline whose head still has room for more points. */
const roomy = active.find((s) => s.nodes.at(-1)!.points.length < NODE_LIMITS.points)!;
const head = roomy.nodes.at(-1)!;
const older = roomy.nodes.at(-2)!;
const ended = content.storylines.find((s) => s.status !== 'active')!;

const point = (date = head.occurredOn) => ({
  date,
  text: 'A new and sourced development.',
  sourceUrl: 'https://example.org/report',
});

const tomorrowPlus = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe('Add new info', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(new FakeVerifier())
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  const submit = async (nodeId: string, payload: unknown, token?: string) => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/nodes/${nodeId}/new-info`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      payload: payload as object,
    });
    return { status: response.statusCode, body: response.json(), headers: response.headers };
  };

  it('records new points for where things stand as an open proposal', async () => {
    const result = await submit(
      head.id,
      { kind: 'add_to_head', points: [{ ...point(), text: '  Trimmed.  ' }] },
      'token-ada',
    );
    expect(result.status).toBe(201);
    expect(result.headers['cache-control']).toBe('private, no-store');
    const proposal = proposalSchema.parse(result.body);
    expect(proposal.status).toBe('open');
    expect(proposal.branch.slug).toBe(roomy.slug);
    expect(proposal.baseNodeId).toBe(head.id);
    expect(proposal.baseUpdatedAt).toBe(head.updatedAt);
    expect(proposal.authorHandle).toMatch(/^reader_/);
    expect(proposal.change.points[0]!.text).toBe('Trimmed.');
  });

  it('records a new development', async () => {
    const result = await submit(
      head.id,
      { kind: 'new_node', headline: 'Next step', occurredOn: tomorrowPlus(0), points: [point()] },
      'token-ada',
    );
    expect(result.status).toBe(201);
    expect(proposalSchema.parse(result.body).change.kind).toBe('new_node');
  });

  it('does not change what readers see', async () => {
    const response = await app.inject({ method: 'GET', url: `/v1/nodes/${head.id}` });
    expect(response.json().points).toHaveLength(head.points.length);
  });

  it('needs a signed-in account with a confirmed email address', async () => {
    const body = { kind: 'add_to_head', points: [point()] };
    expect((await submit(head.id, body)).status).toBe(401);
    expect((await submit(head.id, body, 'token-bob')).status).toBe(403);
  });

  it('takes information only on the newest entry of a running storyline', async () => {
    const body = { kind: 'add_to_head', points: [point()] };
    expect((await submit(older.id, body, 'token-cy')).status).toBe(409);
    expect((await submit(ended.nodes.at(-1)!.id, body, 'token-cy')).status).toBe(422);
    expect((await submit('00000000-0000-4000-8000-000000000000', body, 'token-cy')).status).toBe(404);
  });

  it('requires a date, text and a web source on every point', async () => {
    const bad = [
      { ...point(), sourceUrl: undefined },
      { ...point(), sourceUrl: 'javascript:alert(1)' },
      { ...point(), sourceUrl: 'ftp://example.org/file' },
      { ...point(), date: null },
      { ...point(), text: '   ' },
      { ...point(), text: 'x'.repeat(NODE_LIMITS.pointChars + 1) },
    ];
    for (const p of bad) {
      expect((await submit(head.id, { kind: 'add_to_head', points: [p] }, 'token-cy')).status).toBe(400);
    }
    expect((await submit(head.id, { kind: 'add_to_head', points: [] }, 'token-cy')).status).toBe(400);
    expect(
      (await submit(head.id, { kind: 'new_node', occurredOn: head.occurredOn, points: [point()] }, 'token-cy'))
        .status,
    ).toBe(400);
  });

  it('refuses dates in the future and developments older than the head', async () => {
    expect(
      (await submit(head.id, { kind: 'add_to_head', points: [point(tomorrowPlus(3))] }, 'token-cy')).status,
    ).toBe(422);
    expect(
      (
        await submit(
          head.id,
          { kind: 'new_node', headline: 'Too early', occurredOn: older.occurredOn < head.occurredOn ? older.occurredOn : '2000-01-01', points: [point()] },
          'token-cy',
        )
      ).status,
    ).toBe(422);
  });

  it('keeps the head within the point limit', async () => {
    const room = NODE_LIMITS.points - head.points.length;
    const points = Array.from({ length: room + 1 }, () => point());
    const result = await submit(head.id, { kind: 'add_to_head', points }, 'token-cy');
    expect(result.status).toBe(422);
    expect(result.body.message).toMatch(/new development/);
  });

  it('caps how many proposals one account has waiting', async () => {
    const body = { kind: 'add_to_head', points: [point()] };
    for (let i = 0; i < MAX_OPEN_PROPOSALS; i++) {
      expect((await submit(head.id, body, 'token-cy')).status).toBe(201);
    }
    expect((await submit(head.id, body, 'token-cy')).status).toBe(429);
  });
});
