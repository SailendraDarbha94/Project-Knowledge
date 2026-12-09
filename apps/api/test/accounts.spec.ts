import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { meSchema } from '@yggdrasil/shared';
import {
  TokenVerifier,
  type Identity,
} from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/** Stands in for Firebase: a token is valid when it is a key of `people`. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;
  readonly people = new Map<string, Identity>([
    ['token-ada', { uid: 'uid-ada', emailVerified: false }],
    ['token-grace', { uid: 'uid-grace', emailVerified: true }],
  ]);

  async verify(token: string): Promise<Identity | null> {
    return this.people.get(token) ?? null;
  }
}

async function startApp(verifier?: TokenVerifier): Promise<NestFastifyApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (verifier) builder.overrideProvider(TokenVerifier).useValue(verifier);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('accounts API', () => {
  let app: NestFastifyApplication;
  const verifier = new FakeVerifier();

  const call = async (
    method: 'GET' | 'PATCH',
    token?: string,
    payload?: unknown,
  ) => {
    const response = await app.inject({
      method,
      url: '/v1/me',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.json(),
      cacheControl: response.headers['cache-control'],
    };
  };

  beforeAll(async () => {
    app = await startApp(verifier);
  });

  afterAll(async () => {
    await app.close();
  });

  it('turns away requests without a valid token', async () => {
    expect((await call('GET')).status).toBe(401);
    expect((await call('GET', 'token-nobody')).status).toBe(401);

    const basic = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: 'Basic token-ada' },
    });
    expect(basic.statusCode).toBe(401);
  });

  it('creates the account on first sign-in and returns the same one afterwards', async () => {
    const first = await call('GET', 'token-ada');
    expect(first.status).toBe(200);
    const me = meSchema.parse(first.body);
    expect(me.handle).toMatch(/^reader_[0-9a-f]{6}$/);
    expect(me.emailVerified).toBe(false);
    expect(me.trustPoints).toBe(100);

    const again = meSchema.parse((await call('GET', 'token-ada')).body);
    expect(again).toEqual(me);

    const other = meSchema.parse((await call('GET', 'token-grace')).body);
    expect(other.id).not.toBe(me.id);
    expect(other.emailVerified).toBe(true);
  });

  it('creates one account when the first requests arrive together', async () => {
    verifier.people.set('token-linus', { uid: 'uid-linus', emailVerified: false });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call('GET', 'token-linus')),
    );
    expect(results.every((result) => result.status === 200)).toBe(true);
    expect(new Set(results.map((result) => result.body.id)).size).toBe(1);
  });

  it('never lets personal data be cached', async () => {
    expect((await call('GET', 'token-ada')).cacheControl).toBe('private, no-store');
  });

  it('follows the token once the email address is confirmed', async () => {
    verifier.people.set('token-ada', { uid: 'uid-ada', emailVerified: true });
    expect((await call('GET', 'token-ada')).body.emailVerified).toBe(true);
  });

  it('lets a person choose a handle that is free and well formed', async () => {
    const before = meSchema.parse((await call('GET', 'token-ada')).body);

    const renamed = await call('PATCH', 'token-ada', { handle: 'ada_lovelace' });
    expect(renamed.status).toBe(200);
    expect(meSchema.parse(renamed.body)).toEqual({ ...before, handle: 'ada_lovelace' });
    expect((await call('GET', 'token-ada')).body.handle).toBe('ada_lovelace');

    // Keeping the handle you already have is not a conflict.
    expect((await call('PATCH', 'token-ada', { handle: 'ada_lovelace' })).status).toBe(200);
  });

  it('refuses handles that are taken, reserved or malformed', async () => {
    // `mimir` belongs to a demo author; `ada_lovelace` to the account above.
    expect((await call('PATCH', 'token-grace', { handle: 'mimir' })).status).toBe(409);
    expect((await call('PATCH', 'token-grace', { handle: 'ada_lovelace' })).status).toBe(409);
    expect((await call('PATCH', 'token-grace', { handle: 'moderator' })).status).toBe(409);

    for (const handle of ['ab', 'Grace', 'grace hopper', 'x'.repeat(25), 42]) {
      expect((await call('PATCH', 'token-grace', { handle })).status).toBe(400);
    }
    expect((await call('PATCH', 'token-grace', {})).status).toBe(400);
    expect((await call('PATCH', undefined, { handle: 'grace' })).status).toBe(401);

    expect((await call('GET', 'token-grace')).body.handle).toMatch(/^reader_/);
  });

  it('remembers which way a person wants branches to run', async () => {
    const before = meSchema.parse((await call('GET', 'token-grace')).body);
    expect(before.nodeOrder).toBe('newest_at_trunk');

    const changed = await call('PATCH', 'token-grace', { nodeOrder: 'newest_at_tip' });
    expect(changed.status).toBe(200);
    expect(meSchema.parse(changed.body)).toEqual({ ...before, nodeOrder: 'newest_at_tip' });
    expect((await call('GET', 'token-grace')).body.nodeOrder).toBe('newest_at_tip');
    // One person's choice is theirs alone.
    expect((await call('GET', 'token-ada')).body.nodeOrder).toBe('newest_at_trunk');

    expect((await call('PATCH', 'token-grace', { nodeOrder: 'sideways' })).status).toBe(400);
    // A refused handle leaves the rest of the request undone too.
    const refused = await call('PATCH', 'token-grace', { handle: 'mimir', nodeOrder: 'newest_at_trunk' });
    expect(refused.status).toBe(409);
    expect((await call('GET', 'token-grace')).body.nodeOrder).toBe('newest_at_tip');
  });

  it('remembers that a person switched the sparkles off', async () => {
    const before = meSchema.parse((await call('GET', 'token-grace')).body);
    expect(before.sparkles).toBe(true);

    const changed = await call('PATCH', 'token-grace', { sparkles: false });
    expect(changed.status).toBe(200);
    expect(meSchema.parse(changed.body)).toEqual({ ...before, sparkles: false });
    expect((await call('GET', 'token-grace')).body.sparkles).toBe(false);
    // One person's choice is theirs alone.
    expect((await call('GET', 'token-ada')).body.sparkles).toBe(true);

    expect((await call('PATCH', 'token-grace', { sparkles: 'off' })).status).toBe(400);
    expect((await call('PATCH', 'token-grace', { sparkles: true })).body.sparkles).toBe(true);
  });
});

describe('accounts API without an identity provider', () => {
  it('says sign-in is unavailable instead of rejecting the token', async () => {
    const previous = process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_PROJECT_ID;
    const app = await startApp();
    try {
      const response = await app.inject({
        method: 'GET',
        url: '/v1/me',
        headers: { authorization: 'Bearer anything' },
      });
      expect(response.statusCode).toBe(503);

      const anonymous = await app.inject({ method: 'GET', url: '/v1/me' });
      expect(anonymous.statusCode).toBe(401);
    } finally {
      await app.close();
      if (previous !== undefined) process.env.FIREBASE_PROJECT_ID = previous;
    }
  });
});
