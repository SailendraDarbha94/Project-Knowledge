import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchDetailSchema,
  FOLLOW_LIMITS,
  followListSchema,
  growthWords,
  hasGrown,
  meSchema,
  tagBranchesSchema,
} from '@yggdrasil/shared';
import { SignInDirectory } from '../src/accounts/sign-in-directory.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ContentStore } from '../src/db/content-store.js';
import { toContent, type Graph } from '../src/db/content.js';
import { ContentService } from '../src/db/content.service.js';
import { demoGraph } from '../src/db/seed-data.js';
import { DigestService } from '../src/follows/digest.service.js';
import { digestMail, nextDigestAt } from '../src/follows/digest.js';
import { FollowStore } from '../src/follows/follow-store.js';
import { growthSince, shapeOf } from '../src/follows/growth.js';
import { Mailer, type Mail } from '../src/mail/mailer.js';

const addressOf = (name: string) => `${name.replace('new-', '')}@example.com`;

/** Anybody signs in with `token-<name>`; `token-new-<name>` has not confirmed their address, `<name>@example.com`. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name
      ? { uid: `uid-${name}`, email: addressOf(name), emailVerified: !name.startsWith('new-') }
      : null;
  }
}

/** What Firebase would say about the same people. */
class FakeSignIns extends SignInDirectory {
  async canRemove(): Promise<boolean> {
    return true;
  }
  async remove(): Promise<void> {}
  async confirmedEmail(uid: string): Promise<string | null> {
    const name = uid.replace(/^uid-/, '');
    return name.startsWith('new-') ? null : addressOf(name);
  }
}

class FakeMailer extends Mailer {
  configured = true;
  readonly sent: Mail[] = [];
  working = true;

  async send(mail: Mail): Promise<boolean> {
    if (this.working) this.sent.push(mail);
    return this.working;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const point = (text: string) => ({ date: '2026-12-20', text, sourceUrl: 'https://example.com/source' });

describe('working out what grew', () => {
  const [storyline] = toContent(demoGraph).storylines;

  it('finds nothing new in a storyline that is as it was', () => {
    expect(growthSince(storyline, shapeOf(storyline))).toEqual({ newEntries: [], grownEntries: [] });
  });

  it('tells new entries from entries that gained points', () => {
    const seen = shapeOf(storyline);
    const before = [...seen.slice(0, -1)];
    before[0] -= 1;
    const growth = growthSince(storyline, before);

    expect(growth.newEntries.map((node) => node.id)).toEqual([storyline.nodes.at(-1)!.id]);
    expect(growth.grownEntries).toEqual([{ node: storyline.nodes[0], newPoints: 1 }]);
  });

  it('does not mistake a storyline that lost something for one that grew', () => {
    const more = [...shapeOf(storyline).map((points) => points + 1), 3];
    expect(growthSince(storyline, more)).toEqual({ newEntries: [], grownEntries: [] });
  });

  it('says it in words', () => {
    const node = { id: storyline.nodes[0].id, seq: 1, headline: 'A', occurredOn: '2026-01-01' };
    expect(growthWords({ newEntries: [], grownEntries: [] })).toBe('');
    expect(growthWords({ newEntries: [node], grownEntries: [] })).toBe('1 new entry');
    expect(
      growthWords({
        newEntries: [node, node],
        grownEntries: [
          { node, newPoints: 1 },
          { node, newPoints: 2 },
        ],
      }),
    ).toBe('2 new entries and 3 new points');
  });
});

describe('when a digest is due', () => {
  const next = (after: string, frequency: 'daily' | 'weekly', zone: string) =>
    nextDigestAt(new Date(after), frequency, zone).toISOString();

  it('is the next morning at eight by the reader’s own clock', () => {
    // India is five and a half hours ahead: eight there is half past two in UTC.
    expect(next('2026-12-26T01:00:00.000Z', 'daily', 'Asia/Kolkata')).toBe('2026-12-26T02:30:00.000Z');
    expect(next('2026-12-26T02:30:00.000Z', 'daily', 'Asia/Kolkata')).toBe('2026-12-27T02:30:00.000Z');
    expect(next('2026-12-26T20:00:00.000Z', 'daily', 'America/Los_Angeles')).toBe(
      '2026-12-27T16:00:00.000Z',
    );
  });

  it('keeps to eight when the clocks change', () => {
    // New York goes from five hours behind UTC to four on 8 March 2026.
    expect(next('2026-03-07T14:00:00.000Z', 'daily', 'America/New_York')).toBe('2026-03-08T12:00:00.000Z');
    expect(next('2026-03-06T14:00:00.000Z', 'daily', 'America/New_York')).toBe('2026-03-07T13:00:00.000Z');
    // And back on 1 November.
    expect(next('2026-10-31T13:00:00.000Z', 'daily', 'America/New_York')).toBe('2026-11-01T13:00:00.000Z');
  });

  it('is the next Monday morning for a weekly one', () => {
    // 26 December 2026 is a Saturday.
    expect(next('2026-12-26T12:00:00.000Z', 'weekly', 'UTC')).toBe('2026-12-28T08:00:00.000Z');
    expect(next('2026-12-28T07:59:00.000Z', 'weekly', 'UTC')).toBe('2026-12-28T08:00:00.000Z');
    expect(next('2026-12-28T08:00:00.000Z', 'weekly', 'UTC')).toBe('2027-01-04T08:00:00.000Z');
    // Monday morning in Auckland is still Sunday evening in UTC.
    expect(next('2026-12-26T12:00:00.000Z', 'weekly', 'Pacific/Auckland')).toBe(
      '2026-12-27T19:00:00.000Z',
    );
  });

  it('takes a time zone it does not know for UTC', () => {
    expect(next('2026-12-26T12:00:00.000Z', 'daily', 'Mars/Olympus')).toBe('2026-12-27T08:00:00.000Z');
  });
});

describe('the digest email', () => {
  const node = (headline: string, seq = 1) => ({
    id: `0193a5b0-0000-7000-8000-00000000000${seq}`,
    seq,
    headline,
    occurredOn: '2026-12-24',
  });
  const mail = (count: number) =>
    digestMail({
      to: 'ada@example.com',
      handle: 'ada',
      frequency: 'weekly',
      site: 'https://tree.example',
      stopKey: 'account.secret+/=',
      items: Array.from({ length: count }, (_, at) => ({
        title: `Storyline ${at + 1}`,
        newEntries: [node('Talks resume')],
        grownEntries: [{ node: node('Winter', 2), newPoints: 2 }],
        unreviewed: at === 0,
      })),
    });

  it('says what grew, where to read it, why it came and how to stop it', () => {
    const { subject, text, unsubscribe } = mail(1);

    expect(subject).toBe('Storyline 1 has grown on Yggdrasil');
    expect(text).toContain('Storyline 1: 1 new entry and 2 new points');
    expect(text).toContain('New entry, 24 December 2026: Talks resume');
    expect(text).toContain('https://tree.example/n/0193a5b0-0000-7000-8000-000000000001');
    expect(text).toContain('2 new points on: Winter');
    expect(text).toContain('drafted by AI');
    expect(text).toContain('on Monday mornings');
    expect(text).toContain('https://tree.example/following');
    expect(text).toContain('https://tree.example/digest/stop?key=account.secret%2B%2F%3D');
    expect(unsubscribe).toBe('https://tree.example/api/v1/digests/stop?key=account.secret%2B%2F%3D');
  });

  it('names one storyline and counts the others, and stops spelling them out after a dozen', () => {
    const { subject, text } = mail(14);

    expect(subject).toBe('What grew on Yggdrasil: Storyline 1 and 13 more');
    expect(text).toContain('Storyline 12:');
    expect(text).not.toContain('Storyline 13:');
    expect(text).toContain('2 more of your storylines grew too');
  });
});

/** Runs against the demo graph, with everything kept in memory. */
describe('following storylines', () => {
  let app: NestFastifyApplication;
  let digests: DigestService;
  const mailer = new FakeMailer();
  const original = toContent(demoGraph);

  /** Puts other content on the site, as storing it in the database does. */
  const publish = async (change?: (graph: Graph) => void) => {
    const graph = structuredClone(demoGraph);
    change?.(graph);
    await app.get(ContentStore).replace(toContent(graph));
    await app.get(ContentService).refresh();
  };
  /** The AI race gets a new entry, and its newest entry so far two more points. */
  const grow = () =>
    publish((graph) => {
      const race = graph.branches.find((branch) => branch.slug === 'ai-race')!;
      race.nodes.at(-1)!.points.push(point('One more thing'), point('And another'));
      race.nodes.push({
        headline: 'A new chapter',
        on: '2026-12-24',
        tags: [],
        points: [point('It began')],
      });
    });

  beforeAll(async () => {
    vi.stubEnv('SITE_URL', 'https://tree.example/');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(new FakeVerifier())
      .overrideProvider(SignInDirectory)
      .useValue(new FakeSignIns())
      .overrideProvider(Mailer)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    digests = app.get(DigestService);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  beforeEach(async () => {
    mailer.sent.length = 0;
    mailer.working = true;
    mailer.configured = true;
    await publish();
  });

  const call = async (method: string, path: string, who?: string, payload?: unknown) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/v1${path}`,
      headers: who ? { authorization: `Bearer token-${who}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : null,
      cacheControl: response.headers['cache-control'],
    };
  };
  const listOf = async (who: string) =>
    followListSchema.parse((await call('GET', '/me/follows', who)).body);
  const follow = async (who: string, slug: string) => {
    const answer = await call('PUT', `/me/follows/${slug}`, who);
    expect(answer.status, answer.body?.message).toBe(200);
    return followListSchema.parse(answer.body);
  };
  const digest = async (who: string, frequency: string, timeZone = 'Asia/Kolkata') => {
    const answer = await call('PATCH', '/me/follows/digest', who, { frequency, timeZone });
    expect(answer.status, answer.body?.message).toBe(200);
    return followListSchema.parse(answer.body);
  };
  const watching = async (slug: string) =>
    branchDetailSchema.parse((await call('GET', `/branches/${slug}`)).body).watcherCount;
  /** Some days from now: a digest chosen today is due by then. */
  const later = (days: number) => new Date(Date.now() + days * DAY_MS);

  it('needs a sign-in, and is never cached', async () => {
    expect((await call('GET', '/me/follows')).status).toBe(401);
    expect((await call('PUT', '/me/follows/ai-race')).status).toBe(401);

    const answer = await call('GET', '/me/follows', 'ada');
    expect(answer.status).toBe(200);
    expect(answer.cacheControl).toBe('private, no-store');
    expect(followListSchema.parse(answer.body)).toEqual({
      items: [],
      digest: { frequency: 'off', timeZone: 'UTC', nextAt: null },
      mail: true,
    });
  });

  it('follows a storyline as it stands, and stops again', async () => {
    const list = await follow('bea', 'ai-race');

    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ slug: 'ai-race', newEntries: [], grownEntries: [] });
    expect(list.items[0].headNode.id).toBe(list.items[0].headNodeId);
    // Asked twice, it is followed once.
    expect((await follow('bea', 'ai-race')).items).toHaveLength(1);
    expect((await follow('bea', 'iran-war')).items.map((item) => item.slug).sort()).toEqual([
      'ai-race',
      'iran-war',
    ]);

    const left = await call('DELETE', '/me/follows/ai-race', 'bea');
    expect(left.status).toBe(200);
    expect(followListSchema.parse(left.body).items.map((item) => item.slug)).toEqual(['iran-war']);
    // Nor is it an error to stop following what is not followed.
    expect((await call('DELETE', '/me/follows/ai-race', 'bea')).status).toBe(200);
    expect((await listOf('ada')).items).toEqual([]);
  });

  it('follows only a storyline that is there and still its own', async () => {
    expect((await call('PUT', '/me/follows/no-such-thing', 'cyd')).status).toBe(404);
    // A merged thread has ended; it comes along with the storyline it flowed into.
    expect((await call('PUT', '/me/follows/black-sea-shipping', 'cyd')).status).toBe(404);
    expect((await call('PUT', '/me/follows/Not%20A%20Slug', 'cyd')).status).toBe(400);
  });

  it('counts the followers of a storyline for everybody to see', async () => {
    const before = await watching('energy-transition');
    await follow('dov', 'energy-transition');
    await follow('eve', 'energy-transition');
    await follow('eve', 'energy-transition');
    expect(await watching('energy-transition')).toBe(before + 2);

    await call('DELETE', '/me/follows/energy-transition', 'dov');
    expect(await watching('energy-transition')).toBe(before + 1);

    // Which is what "most watched" under a tag goes by.
    const tagged = tagBranchesSchema.parse(
      (await call('GET', '/tags/energy/branches?sort=watchers')).body,
    );
    const counts = tagged.items.map((item) => item.watcherCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    await call('DELETE', '/me/follows/energy-transition', 'eve');
  });

  it('stops at the number of storylines one account may follow', async () => {
    const store = app.get(FollowStore);
    const me = meSchema.parse((await call('GET', '/me', 'fay')).body);
    await store.change(me.id, (before) => ({
      ...before,
      storylines: Object.fromEntries(
        Array.from({ length: FOLLOW_LIMITS.storylines }, (_, at) => [
          `gone-${at}`,
          { since: new Date().toISOString(), seen: [] },
        ]),
      ),
    }));

    const refused = await call('PUT', '/me/follows/ai-race', 'fay');
    expect(refused.status).toBe(422);
    expect(refused.body.message).toMatch(/50 storylines/);
    // Storylines that are no longer on the site are not listed, but still hold their place.
    expect((await listOf('fay')).items).toEqual([]);
  });

  it('says what grew since the reader last looked, until they have looked', async () => {
    await follow('gus', 'ai-race');
    await follow('gus', 'iran-war');
    const head = original.storylines.find((storyline) => storyline.slug === 'ai-race')!.nodes.at(-1)!;
    await grow();

    const list = await listOf('gus');
    // What grew comes first.
    expect(list.items.map((item) => item.slug)).toEqual(['ai-race', 'iran-war']);
    const [race, iran] = list.items;
    expect(race.newEntries.map((node) => node.headline)).toEqual(['A new chapter']);
    expect(race.grownEntries).toEqual([
      {
        node: { id: head.id, seq: head.seq, headline: head.headline, occurredOn: head.occurredOn },
        newPoints: 2,
      },
    ]);
    expect(growthWords(race)).toBe('1 new entry and 2 new points');
    expect(race.headNode.headline).toBe('A new chapter');
    expect(hasGrown(iran)).toBe(false);

    // Somebody who starts to follow it now has seen all of it.
    expect(hasGrown((await follow('hal', 'ai-race')).items[0])).toBe(false);

    const seen = await call('POST', '/me/follows/seen', 'gus', { slugs: ['ai-race', 'not-followed'] });
    expect(seen.status).toBe(204);
    expect((await listOf('gus')).items.some(hasGrown)).toBe(false);
  });

  it('does not call a storyline grown when something was taken out of it', async () => {
    await follow('ivy', 'ai-race');
    await publish((graph) => {
      const race = graph.branches.find((branch) => branch.slug === 'ai-race')!;
      race.nodes.at(-1)!.points.pop();
    });
    expect((await listOf('ivy')).items.some(hasGrown)).toBe(false);
  });

  it('leaves out a storyline that was withdrawn, and brings it back with it', async () => {
    await follow('jan', 'return-to-the-moon');
    await publish((graph) => {
      graph.branches = graph.branches.filter((branch) => branch.slug !== 'return-to-the-moon');
      graph.influences = graph.influences.filter(
        (link) => !`${link.from}${link.to}`.includes('return-to-the-moon'),
      );
    });
    expect((await listOf('jan')).items).toEqual([]);

    await publish();
    expect((await listOf('jan')).items.map((item) => item.slug)).toEqual(['return-to-the-moon']);
  });

  it('takes how often to send a digest, by the reader’s own clock', async () => {
    const before = Date.now();
    const daily = await digest('kim', 'daily', 'Asia/Kolkata');
    expect(daily.digest).toMatchObject({ frequency: 'daily', timeZone: 'Asia/Kolkata' });
    const nextAt = Date.parse(daily.digest.nextAt!);
    expect(nextAt).toBeGreaterThan(before);
    expect(nextAt).toBeLessThanOrEqual(before + DAY_MS + 1000);
    // Eight in the morning in India.
    expect(new Date(nextAt).toISOString().slice(11, 16)).toBe('02:30');

    const weekly = await digest('kim', 'weekly', 'UTC');
    expect(new Date(weekly.digest.nextAt!).getUTCDay()).toBe(1);
    expect((await digest('kim', 'off', 'UTC')).digest.nextAt).toBeNull();

    const unknown = await call('PATCH', '/me/follows/digest', 'kim', {
      frequency: 'daily',
      timeZone: 'Mars/Olympus',
    });
    expect(unknown.status).toBe(400);
    expect((await call('PATCH', '/me/follows/digest', 'kim', { frequency: 'hourly', timeZone: 'UTC' })).status).toBe(400);
  });

  it('emails what grew, once, to those whose morning has come', async () => {
    await follow('lea', 'ai-race');
    await follow('lea', 'iran-war');
    await digest('lea', 'daily');
    // Nothing grew: nothing is sent, however due it is.
    expect(await digests.run(later(2))).toBe(0);
    await grow();
    // Not yet morning.
    expect(await digests.run(later(2))).toBe(0);

    expect(await digests.run(later(4))).toBe(1);
    expect(mailer.sent).toHaveLength(1);
    const [mail] = mailer.sent;
    const handle = meSchema.parse((await call('GET', '/me', 'lea')).body).handle;
    expect(mail.to).toBe('lea@example.com');
    expect(mail.subject).toBe('The AI race has grown on Yggdrasil');
    expect(mail.text).toContain(`@${handle}, this was added`);
    expect(mail.text).toContain('The AI race: 1 new entry and 2 new points');
    expect(mail.text).toContain('A new chapter');
    expect(mail.text).toContain('every morning');
    expect(mail.text).not.toContain('Iran');
    expect(mail.unsubscribe).toMatch(/^https:\/\/tree\.example\/api\/v1\/digests\/stop\?key=/);

    // The next morning has nothing more to say, though the site still marks it as new.
    expect(await digests.run(later(6))).toBe(0);
    expect(mailer.sent).toHaveLength(1);
    expect((await listOf('lea')).items.filter(hasGrown).map((item) => item.slug)).toEqual(['ai-race']);
  });

  it('does not email what the reader has already seen on the site', async () => {
    await follow('mia', 'ai-race');
    await digest('mia', 'daily');
    await grow();
    await call('POST', '/me/follows/seen', 'mia', { slugs: ['ai-race'] });

    expect(await digests.run(later(2))).toBe(0);
    expect(mailer.sent).toEqual([]);
  });

  it('sends a weekly one on Mondays only, and none to those who chose none', async () => {
    await follow('noa', 'ai-race');
    await follow('oli', 'ai-race');
    const { digest: chosen } = await digest('noa', 'weekly', 'UTC');
    await grow();

    const monday = new Date(chosen.nextAt!);
    expect(await digests.run(new Date(monday.getTime() - 60_000))).toBe(0);
    expect(await digests.run(monday)).toBe(1);
    expect(mailer.sent.map((mail) => mail.to)).toEqual(['noa@example.com']);
    expect(mailer.sent[0].text).toContain('on Monday mornings');
    expect((await listOf('noa')).digest.nextAt).toBe(
      new Date(monday.getTime() + 7 * DAY_MS).toISOString(),
    );
  });

  it('writes only to an address its holder confirmed, and says it later once they have', async () => {
    await follow('new-pia', 'ai-race');
    await digest('new-pia', 'daily');
    await grow();

    expect(await digests.run(later(2))).toBe(0);
    expect(mailer.sent).toEqual([]);
    // The morning has passed all the same: they are not asked about again every ten minutes.
    expect(Date.parse((await listOf('new-pia')).digest.nextAt!)).toBeGreaterThan(later(2).getTime());
  });

  it('sends nothing from a server that has no mail server, and says so', async () => {
    mailer.configured = false;
    await follow('quin', 'ai-race');
    expect((await digest('quin', 'daily')).mail).toBe(false);
    await grow();

    expect(await digests.run(later(2))).toBe(0);
    // Once there is one, what grew meanwhile goes out.
    mailer.configured = true;
    expect(await digests.run(later(2))).toBe(1);
  });

  it('stops the digests from the link in the email, with no sign-in', async () => {
    await follow('rae', 'ai-race');
    await digest('rae', 'daily');
    await grow();
    await digests.run(later(2));
    const address = new URL(mailer.sent[0].unsubscribe!);
    const path = `${address.pathname.replace(/^\/api/, '')}${address.search}`;

    // Looking at the address stops nothing: mail scanners open every link.
    expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(404);
    expect((await listOf('rae')).digest.frequency).toBe('daily');
    expect((await call('POST', '/digests/stop?key=nobody.at-all')).status).toBe(404);
    expect(
      (await call('POST', `/digests/stop?key=${address.searchParams.get('key')!.split('.')[0]}.wrong`))
        .status,
    ).toBe(404);
    expect((await call('POST', '/digests/stop')).status).toBe(400);

    // What a mail program's own "unsubscribe" button sends.
    const stopped = await app.inject({
      method: 'POST',
      url: path,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'List-Unsubscribe=One-Click',
    });
    expect(stopped.statusCode).toBe(204);
    expect((await listOf('rae')).digest).toMatchObject({ frequency: 'off', nextAt: null });
    // Pressed again, it is as done as before.
    expect((await app.inject({ method: 'POST', url: path })).statusCode).toBe(204);
    // They still follow it.
    expect((await listOf('rae')).items.map((item) => item.slug)).toEqual(['ai-race']);

    await grow();
    expect(await digests.run(later(9))).toBe(0);
  });

  it('forgets what an account followed when the account is gone', async () => {
    await follow('sol', 'ai-race');
    await digest('sol', 'daily');
    const me = meSchema.parse((await call('GET', '/me', 'sol')).body);
    await grow();

    // As when an account is deleted and this step is cut off: the follows outlive it.
    const store = app.get(FollowStore);
    const { AccountStore } = await import('../src/accounts/account-store.js');
    await app.get(AccountStore).delete('uid-sol');
    expect(await digests.run(later(2))).toBe(0);
    expect(mailer.sent).toEqual([]);
    expect(await store.find(me.id)).toBeNull();
  });
});
