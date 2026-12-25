import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { loadEnv } from '../src/config.js';
import { trustedNetworks, visitorOf } from '../src/limits/addresses.js';
import { LIMITS } from '../src/limits/limits.js';

/** Anybody signs in with `token-<name>`. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name ? { uid: `uid-${name}`, emailVerified: true } : null;
  }
}

describe('limits on how often something may be done', () => {
  let app: NestFastifyApplication;

  beforeEach(async () => {
    vi.stubEnv('RATE_LIMITS', 'on');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(new FakeVerifier())
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ trustProxy: trustedNetworks(loadEnv().TRUSTED_PROXIES) }),
    );
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    // Time stands still, so that nothing used comes back while a test runs.
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await app.close();
  });

  const call = (
    path: string,
    { who, from, via, method = 'GET', payload }: {
      who?: string;
      /** The address the connection comes from. */
      from?: string;
      /** The X-Forwarded-For header. */
      via?: string;
      method?: string;
      payload?: object;
    } = {},
  ) =>
    app.inject({
      method: method as 'GET',
      url: `/v1${path}`,
      remoteAddress: from,
      headers: {
        ...(who ? { authorization: `Bearer token-${who}` } : {}),
        ...(via ? { 'x-forwarded-for': via } : {}),
      },
      payload,
    });
  const times = async (count: number, ask: () => ReturnType<typeof call>) => {
    const statuses = new Set<number>();
    for (let i = 0; i < count; i++) statuses.add((await ask()).statusCode);
    return [...statuses];
  };

  it('counts requests by the address they come from, and says when to come back', async () => {
    const ask = () => call('/realms', { from: '203.0.113.5' });
    expect(await times(LIMITS.address.most, ask)).toEqual([200]);

    const refused = await ask();
    expect(refused.statusCode).toBe(429);
    expect(refused.headers['retry-after']).toBe('1');
    // The route is one a CDN keeps; the refusal must not be kept with it.
    expect(refused.headers['cache-control']).toBe('no-store');
    expect(refused.json()).toEqual({
      statusCode: 429,
      message: 'That is a lot in a short time. Try again in 1 second',
      error: 'Too Many Requests',
    });

    expect((await call('/realms', { from: '203.0.113.6' })).statusCode).toBe(200);
    vi.setSystemTime(Date.now() + 1000);
    expect((await ask()).statusCode).toBe(200);
  });

  it('believes who a request was passed on for only from our own machines', async () => {
    // A load balancer adds the address it saw last. What stands before it, the visitor made up.
    let made = 0;
    const throughBalancer = () =>
      call('/realms', { from: '10.0.0.2', via: `198.51.100.${made++ % 250}, 203.0.113.5` });
    expect(await times(LIMITS.address.most, throughBalancer)).toEqual([200]);
    expect((await throughBalancer()).statusCode).toBe(429);
    // Somebody who reaches the API directly cannot pass for somebody else.
    const direct = () => call('/realms', { from: '203.0.113.7', via: `198.51.100.${made++ % 250}` });
    expect(await times(LIMITS.address.most, direct)).toEqual([200]);
    expect((await direct()).statusCode).toBe(429);
  });

  it('does not count what our own machines ask', async () => {
    const website = () => call('/realms', { from: '10.0.0.3' });
    expect(await times(LIMITS.address.most + 50, website)).toEqual([200]);
  });

  it('counts what one account asks, wherever it asks from', async () => {
    expect(await times(LIMITS.account.most, () => call('/me', { who: 'ada' }))).toEqual([200]);
    expect((await call('/me', { who: 'ada' })).statusCode).toBe(429);
    expect((await call('/me', { who: 'bob' })).statusCode).toBe(200);
  });

  it('holds changes to a tighter limit than reading', async () => {
    let on = false;
    const change = () =>
      call('/me', { who: 'cy', method: 'PATCH', payload: { sparkles: (on = !on) } });
    expect(await times(LIMITS.change.most, change)).toEqual([200]);
    expect((await change()).statusCode).toBe(429);
    expect((await call('/me', { who: 'cy' })).statusCode).toBe(200);
  });

  it('holds sharing to a limit of its own, also for handles that do not exist', async () => {
    const made = await call('/me/trees', { who: 'dee', method: 'POST', payload: { title: 'Mine' } });
    const share = () =>
      call(`/me/trees/${made.json().id}/readers/nobody_here`, { who: 'dee', method: 'PUT' });
    expect(await times(LIMITS.share.most, share)).toEqual([404]);
    const refused = await share();
    expect(refused.statusCode).toBe(429);
    expect(refused.json().message).toMatch(/Try again in 2 minutes/);
    // Changing something else is still fine.
    const rename = await call(`/me/trees/${made.json().id}`, {
      who: 'dee',
      method: 'PATCH',
      payload: { title: 'Still mine' },
    });
    expect(rename.statusCode).toBe(200);
  });

  it('holds invitations to a number a day, and fewer to one address', async () => {
    const made = await call('/me/trees', { who: 'eve', method: 'POST', payload: { title: 'Mine' } });
    const invites = `/me/trees/${made.json().id}/invites`;
    const inviteAndTakeBack = async (email: string) => {
      const answer = await call(invites, { who: 'eve', method: 'POST', payload: { email } });
      for (const { id } of answer.json().invited ?? []) {
        await call(`${invites}/${id}`, { who: 'eve', method: 'DELETE' });
      }
      return answer;
    };

    const again = () => inviteAndTakeBack('ann@example.com');
    expect(await times(LIMITS.inviteAgain.most, again)).toEqual([200]);
    expect((await again()).json().message).toMatch(/Try again in 8 hours/);

    let next = 0;
    const others = () => inviteAndTakeBack(`person-${next++}@example.com`);
    expect(await times(LIMITS.invite.most - LIMITS.inviteAgain.most - 1, others)).toEqual([200]);
    expect((await others()).statusCode).toBe(429);
  });
});

describe('addresses', () => {
  it('knows our own networks from everybody else’s', () => {
    const ours = trustedNetworks(['loopback', 'uniquelocal', '203.0.113.0/24', '2001:db8::7']);
    for (const address of [
      '127.0.0.1',
      '::1',
      '::ffff:127.0.0.1',
      '192.168.1.20',
      '203.0.113.9',
      '2001:db8::7',
    ]) {
      expect(ours(address), address).toBe(true);
    }
    for (const address of ['198.51.100.1', '2001:db8::8', '169.254.1.1', 'nonsense', '', undefined]) {
      expect(ours(address), String(address)).toBe(false);
    }
  });

  it('refuses settings it cannot read', () => {
    expect(() => trustedNetworks(['privat'])).toThrow(/TRUSTED_PROXIES: "privat"/);
    expect(() => trustedNetworks(['10.0.0.0/x'])).toThrow(/TRUSTED_PROXIES/);
  });

  it('counts one home’s IPv6 network as one visitor', () => {
    expect(visitorOf('203.0.113.5')).toBe('203.0.113.5');
    expect(visitorOf('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(visitorOf('2001:db8:1:2:aaaa::1')).toBe(visitorOf('2001:0db8:0001:0002::9'));
    expect(visitorOf('2001:db8:1:3::1')).not.toBe(visitorOf('2001:db8:1:2::1'));
    expect(visitorOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
});

describe('settings', () => {
  it('does not let a live server run without limits', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', RATE_LIMITS: 'off' })).toThrow(/RATE_LIMITS/);
    expect(loadEnv({}).RATE_LIMITS).toBe('on');
  });
});
