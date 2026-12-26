import { createServer, type AddressInfo } from 'node:net';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  inviteMailto,
  meSchema,
  personalTreeSummarySchema,
  sharedTreeListSchema,
  sharedTreeSchema,
  TREE_LIMITS,
  treeInvitedSchema,
  treeReadersSchema,
} from '@yggdrasil/shared';
import { AccountStore } from '../src/accounts/account-store.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { loadEnv } from '../src/config.js';
import { Mailer, type Mail } from '../src/mail/mailer.js';
import { SmtpMailer } from '../src/mail/smtp-mailer.js';
import { TreeStore } from '../src/trees/tree-store.js';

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

class FakeMailer extends Mailer {
  readonly configured = true;
  readonly sent: Mail[] = [];
  working = true;

  async send(mail: Mail): Promise<boolean> {
    if (this.working) this.sent.push(mail);
    return this.working;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const missing = '0193a5b0-0000-7000-8000-000000000000';

/** Runs against the demo graph, with everything kept in memory. */
describe('sharing a tree with an email address, and hearing about it', () => {
  let app: NestFastifyApplication;
  const mailer = new FakeMailer();

  beforeAll(async () => {
    vi.stubEnv('SITE_URL', 'https://tree.example/');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(new FakeVerifier())
      .overrideProvider(Mailer)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  beforeEach(() => {
    mailer.sent.length = 0;
    mailer.working = true;
  });

  const call = async (method: string, path: string, who?: string, payload?: unknown) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/v1/me${path}`,
      headers: who ? { authorization: `Bearer token-${who}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : null,
      cacheControl: response.headers['cache-control'],
    };
  };

  const make = async (who: string, title = 'Mine') =>
    personalTreeSummarySchema.parse((await call('POST', '/trees', who, { title })).body);
  const handleOf = async (who: string) => meSchema.parse((await call('GET', '', who)).body).handle;
  const invite = async (who: string, treeId: string, email: string) => {
    const answer = await call('POST', `/trees/${treeId}/invites`, who, { email });
    expect(answer.status, answer.body.message).toBe(200);
    return treeInvitedSchema.parse(answer.body);
  };
  const readers = async (who: string, treeId: string) =>
    treeReadersSchema.parse((await call('GET', `/trees/${treeId}/readers`, who)).body);
  const listOf = async (who: string) =>
    sharedTreeListSchema.parse((await call('GET', '/shared-trees', who)).body);
  /** Makes every invitation to a tree look as if it was sent this many days earlier. */
  const age = (treeId: string, days: number) =>
    app.get(TreeStore).update(treeId, (tree) => ({
      ...tree,
      invites: tree.invites.map((each) => ({
        ...each,
        invitedAt: new Date(Date.parse(each.invitedAt) - days * DAY_MS).toISOString(),
      })),
    }));

  it('invites an address, writes to it, and shares the tree once the person accepts', async () => {
    const tree = await make('ada', 'Wars and energy');
    const ada = await handleOf('ada');
    const answer = await invite('ada', tree.id, ' Bea@Example.com ');
    expect(answer).toMatchObject({
      items: [],
      invited: [{ email: 'bea@example.com' }],
      address: `https://tree.example/y/${tree.id}`,
      emailed: true,
    });

    expect(mailer.sent).toHaveLength(1);
    const [mail] = mailer.sent;
    expect(mail.to).toBe('bea@example.com');
    expect(mail.subject).toContain(`@${ada}`);
    expect(mail.text).toContain(`https://tree.example/y/${tree.id}`);
    // Words that somebody chose freely do not go out in this site's name.
    expect(mail.subject + mail.text).not.toContain('Wars and energy');

    // An invitation is not yet a way in.
    expect((await call('GET', `/trees/${tree.id}`, 'bea')).status).toBe(404);
    const before = await call('GET', '/shared-trees', 'bea');
    expect(before.cacheControl).toBe('private, no-store');
    expect(sharedTreeListSchema.parse(before.body)).toEqual({
      items: [],
      invitations: [
        {
          id: tree.id,
          title: 'Wars and energy',
          ownerHandle: ada,
          expiresAt: answer.invited[0].expiresAt,
          isNew: true,
        },
      ],
    });
    expect(Date.parse(answer.invited[0].expiresAt)).toBeGreaterThan(
      Date.now() + (TREE_LIMITS.inviteDays - 1) * DAY_MS,
    );

    const accepted = await call('PUT', `/shared-trees/${tree.id}`, 'bea');
    expect(accepted.status).toBe(200);
    // They know about it: they just said yes.
    expect(sharedTreeSchema.parse(accepted.body)).toMatchObject({ id: tree.id, isNew: false });
    expect((await call('GET', `/trees/${tree.id}`, 'bea')).status).toBe(200);
    expect(await listOf('bea')).toMatchObject({ items: [{ id: tree.id }], invitations: [] });
    expect(await readers('ada', tree.id)).toMatchObject({
      items: [{ handle: await handleOf('bea') }],
      invited: [],
    });
    // Accepting again, on another device, changes nothing.
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'bea')).status).toBe(200);
    expect((await readers('ada', tree.id)).items).toHaveLength(1);
  });

  it('answers the same whether or not the address has an account', async () => {
    const tree = await make('ben');
    await handleOf('cy');
    const known = await call('POST', `/trees/${tree.id}/invites`, 'ben', { email: 'cy@example.com' });
    const unknown = await call('POST', `/trees/${tree.id}/invites`, 'ben', {
      email: 'nobody@example.com',
    });
    expect([known.status, unknown.status]).toEqual([200, 200]);
    const [first, second] = (await readers('ben', tree.id)).invited;
    expect(Object.keys(first)).toEqual(Object.keys(second));
  });

  it('keeps a “no” to itself, and does not let the owner ask again until it lapses', async () => {
    const tree = await make('dan');
    await invite('dan', tree.id, 'eve@example.com');
    const before = await readers('dan', tree.id);

    expect((await call('DELETE', `/shared-trees/${tree.id}`, 'eve')).status).toBe(204);
    expect((await listOf('eve')).invitations).toEqual([]);
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'eve')).status).toBe(404);
    expect(await readers('dan', tree.id)).toEqual(before);
    const again = await call('POST', `/trees/${tree.id}/invites`, 'dan', { email: 'eve@example.com' });
    expect([again.status, again.body.message]).toEqual([
      422,
      'That address already has an invitation to this tree',
    ]);

    await age(tree.id, TREE_LIMITS.inviteDays + 1);
    expect((await readers('dan', tree.id)).invited).toEqual([]);
    await invite('dan', tree.id, 'eve@example.com');
    expect((await listOf('eve')).invitations).toHaveLength(1);
  });

  it('shows an invitation only to somebody who confirmed the address', async () => {
    const tree = await make('fay');
    await invite('fay', tree.id, 'gil@example.com');
    // Signed up with Gil's address, but could not open the link sent there.
    expect((await listOf('new-gil')).invitations).toEqual([]);
    const refused = await call('PUT', `/shared-trees/${tree.id}`, 'new-gil');
    expect([refused.status, refused.body.message]).toEqual([
      403,
      'Confirm your email address before accepting an invitation',
    ]);
    expect((await call('DELETE', `/shared-trees/${tree.id}`, 'new-gil')).status).toBe(404);
    expect((await listOf('gil')).invitations).toHaveLength(1);
    // Nor does it let anybody else in.
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'stranger')).status).toBe(404);
  });

  it('lets an invitation lapse, and be taken back', async () => {
    const tree = await make('hal');
    await invite('hal', tree.id, 'ivy@example.com');
    await age(tree.id, TREE_LIMITS.inviteDays + 1);
    expect((await listOf('ivy')).invitations).toEqual([]);
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'ivy')).status).toBe(404);

    const { invited } = await invite('hal', tree.id, 'jo@example.com');
    // The lapsed one is gone from the store too, not only from the list.
    expect((await app.get(TreeStore).find(tree.id))!.invites.map((each) => each.email)).toEqual([
      'jo@example.com',
    ]);
    const back = await call('DELETE', `/trees/${tree.id}/invites/${invited[0].id}`, 'hal');
    expect(treeReadersSchema.parse(back.body).invited).toEqual([]);
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'jo')).status).toBe(404);
    expect((await call('DELETE', `/trees/${tree.id}/invites/${invited[0].id}`, 'hal')).status).toBe(200);
  });

  it('keeps the invitation when no email could be sent, and says so', async () => {
    const tree = await make('kim');
    mailer.working = false;
    expect(await invite('kim', tree.id, 'lee@example.com')).toMatchObject({
      emailed: false,
      invited: [{ email: 'lee@example.com' }],
    });
    expect((await listOf('lee')).invitations).toHaveLength(1);
  });

  it('refuses what is not an address, one’s own, and an owner who has not confirmed theirs', async () => {
    const tree = await make('max');
    for (const email of ['', 'max', 'a@b', 'a@example.com, b@example.com', 'a@example.com\nBcc: b@example.com', 7]) {
      expect((await call('POST', `/trees/${tree.id}/invites`, 'max', { email })).status).toBe(400);
    }
    const own = await call('POST', `/trees/${tree.id}/invites`, 'max', { email: 'Max@example.com' });
    expect([own.status, own.body.message]).toEqual([422, 'That is your own address']);

    const unsure = await make('new-ned');
    const refused = await call('POST', `/trees/${unsure.id}/invites`, 'new-ned', {
      email: 'ada@example.com',
    });
    expect([refused.status, refused.body.message]).toEqual([
      403,
      'Confirm your email address before sharing a tree',
    ]);
    expect(mailer.sent).toEqual([]);
  });

  it('leaves everything about invitations to the owner', async () => {
    const tree = await make('ola');
    const { invited } = await invite('ola', tree.id, 'pat@example.com');
    for (const id of [tree.id, missing]) {
      for (const [method, path, body] of [
        ['POST', `/trees/${id}/invites`, { email: 'x@example.com' }],
        ['DELETE', `/trees/${id}/invites/${invited[0].id}`],
        // Not even to the person who is invited.
        ['GET', `/trees/${id}/readers`],
      ] as const) {
        const answer = await call(method, path, 'pat', body);
        expect([answer.status, answer.body.message], path).toEqual([404, 'No such tree']);
        expect((await call(method, path, undefined, body)).status).toBe(401);
      }
    }
  });

  it('holds a place for everybody invited', async () => {
    const tree = await make('quin');
    const place = (index: number) => ({
      id: `0193a5b0-0000-7000-8000-${String(index).padStart(12, '0')}`,
      email: `crowd-${index}@example.com`,
      invitedAt: new Date().toISOString(),
      seen: false,
      declined: false,
    });
    await app.get(TreeStore).update(tree.id, (stored) => ({
      ...stored,
      invites: Array.from({ length: TREE_LIMITS.readers }, (_, index) => place(index)),
    }));
    for (const refused of [
      await call('POST', `/trees/${tree.id}/invites`, 'quin', { email: 'one-more@example.com' }),
      await call('PUT', `/trees/${tree.id}/readers/${await handleOf('ada')}`, 'quin'),
    ]) {
      expect([refused.status, refused.body.message]).toEqual([422, expect.stringMatching(/20 people/)]);
    }
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'crowd-3')).status).toBe(200);
    expect(await readers('quin', tree.id)).toMatchObject({ items: [{}] });
  });

  it('says once that a tree was shared, by handle or by invitation', async () => {
    const [one, two] = [await make('rae', 'By handle'), await make('rae', 'By email')];
    const sam = await handleOf('sam');
    await call('PUT', `/trees/${one.id}/readers/${sam}`, 'rae');
    await invite('rae', two.id, 'sam@example.com');
    const isNew = async () => {
      const { items, invitations } = await listOf('sam');
      return [items.map((tree) => tree.isNew), invitations.map((tree) => tree.isNew)];
    };
    expect(await isNew()).toEqual([[true], [true]]);

    // Another account cannot say it for them, and ids that lead nowhere are passed over.
    const ids = [one.id, two.id, missing];
    expect((await call('POST', '/shared-trees/seen', 'tom', { ids })).status).toBe(204);
    expect(await isNew()).toEqual([[true], [true]]);
    expect((await call('POST', '/shared-trees/seen', 'sam', { ids })).status).toBe(204);
    expect(await isNew()).toEqual([[false], [false]]);
    // The invitation still waits for an answer.
    expect((await listOf('sam')).invitations).toHaveLength(1);

    for (const wrong of [{}, { ids: [] }, { ids: ['one'] }]) {
      expect((await call('POST', '/shared-trees/seen', 'sam', wrong)).status).toBe(400);
    }
    expect((await call('POST', '/shared-trees/seen', undefined, { ids })).status).toBe(401);

    // Sharing it afresh is news again. Sharing it twice is not.
    await call('DELETE', `/trees/${one.id}/readers/${sam}`, 'rae');
    await call('PUT', `/trees/${one.id}/readers/${sam}`, 'rae');
    expect((await isNew())[0]).toEqual([true]);
    await call('POST', '/shared-trees/seen', 'sam', { ids });
    await call('PUT', `/trees/${one.id}/readers/${sam}`, 'rae');
    expect((await isNew())[0]).toEqual([false]);
  });

  it('does not invite somebody to a tree they read already', async () => {
    const tree = await make('uma');
    await call('PUT', `/trees/${tree.id}/readers/${await handleOf('vic')}`, 'uma');
    await invite('uma', tree.id, 'vic@example.com');
    expect(await listOf('vic')).toMatchObject({ items: [{ id: tree.id }], invitations: [] });
    // Leaving the tree turns the invitation down with it.
    expect((await call('DELETE', `/shared-trees/${tree.id}`, 'vic')).status).toBe(204);
    expect(await listOf('vic')).toEqual({ items: [], invitations: [] });
  });

  it('stops an invitation when either blocked the other, and does not tell the owner', async () => {
    const tree = await make('wes');
    await invite('wes', tree.id, 'xia@example.com');
    const before = await readers('wes', tree.id);
    const xia = await handleOf('xia');
    const wes = await handleOf('wes');

    for (const [who, other] of [
      ['xia', wes],
      ['wes', xia],
    ]) {
      expect((await listOf('xia')).invitations).toHaveLength(1);
      expect((await call('PUT', `/blocks/${other}`, who)).status).toBe(200);
      expect(await listOf('xia')).toEqual({ items: [], invitations: [] });
      expect((await call('PUT', `/shared-trees/${tree.id}`, 'xia')).status).toBe(404);
      expect(await readers('wes', tree.id)).toEqual(before);
      expect((await call('DELETE', `/blocks/${other}`, who)).status).toBe(200);
    }
    expect((await call('PUT', `/shared-trees/${tree.id}`, 'xia')).status).toBe(200);
  });

  it('stops an invitation to a tree that was taken down, or from a suspended account', async () => {
    const tree = await make('yan');
    await invite('yan', tree.id, 'zoe@example.com');
    const restriction = { since: new Date().toISOString(), reason: 'It names a private person' };
    const gone = async () => {
      expect((await listOf('zoe')).invitations).toEqual([]);
      expect((await call('PUT', `/shared-trees/${tree.id}`, 'zoe')).status).toBe(404);
      const more = await call('POST', `/trees/${tree.id}/invites`, 'yan', { email: 'x@example.com' });
      expect(more.status).toBe(403);
    };

    const takeDown = (takenDown: typeof restriction | null) =>
      app.get(TreeStore).update(tree.id, (stored) => ({ ...stored, takenDown }));
    await takeDown(restriction);
    await gone();
    await takeDown(null);
    expect((await listOf('zoe')).invitations).toHaveLength(1);

    await app.get(AccountStore).setSuspension('uid-yan', restriction);
    await gone();
    expect(mailer.sent).toHaveLength(1);
  });
});

describe('email through a mail server', () => {
  afterEach(() => vi.unstubAllEnvs());

  /** Speaks just enough of the protocol to take a message, or to turn every recipient away. */
  const mailServer = async (accepts: boolean) => {
    const got: string[] = [];
    const server = createServer((socket) => {
      let inMessage = false;
      /** The message so far: its end can arrive on its own. */
      let message = '';
      socket.write('220 test\r\n');
      socket.on('data', (data) => {
        const text = data.toString();
        got.push(text);
        if (inMessage) {
          message += text;
          if (!message.endsWith('\r\n.\r\n')) return;
          inMessage = false;
          socket.write('250 taken\r\n');
        } else if (text.startsWith('RCPT') && !accepts) {
          socket.write('550 no such person\r\n');
        } else if (text.startsWith('DATA')) {
          inMessage = true;
          socket.write('354 go on\r\n');
        } else if (text.startsWith('QUIT')) {
          socket.end('221 bye\r\n');
        } else {
          socket.write('250 ok\r\n');
        }
      });
      socket.on('error', () => {});
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('SMTP_URL', `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv('MAIL_FROM', 'Yggdrasil <hello@tree.example>');
    vi.stubEnv('SITE_URL', 'https://tree.example');
    return { got, close: () => new Promise((resolve) => server.close(resolve)) };
  };
  const mail = { to: 'bea@example.com', subject: 'Come and see', text: 'Read it here' };

  it('sends a message from the address in MAIL_FROM', async () => {
    const server = await mailServer(true);
    expect(await new SmtpMailer().send(mail)).toBe(true);
    await server.close();
    const said = server.got.join('');
    expect(said).toContain('MAIL FROM:<hello@tree.example>');
    expect(said).toContain('RCPT TO:<bea@example.com>');
    expect(said).toContain('Subject: Come and see');
  });

  it('says when a message did not go out, and sends nothing without a mail server', async () => {
    const server = await mailServer(false);
    expect(new SmtpMailer().configured).toBe(true);
    expect(await new SmtpMailer().send(mail)).toBe(false);
    await server.close();
    vi.unstubAllEnvs();
    expect(new SmtpMailer().configured).toBe(false);
    expect(await new SmtpMailer().send(mail)).toBe(false);
  });

  it('tells a mail program how to stop email that keeps coming, and only that kind', async () => {
    const unsubscribe = 'https://tree.example/api/v1/digests/stop?key=someone.secret';
    const server = await mailServer(true);
    expect(await new SmtpMailer().send({ ...mail, unsubscribe })).toBe(true);
    expect(await new SmtpMailer().send(mail)).toBe(true);
    await server.close();
    // A long header is folded over two lines on its way out.
    const said = server.got.join('').replace(/\r\n[ \t]+/g, ' ');
    expect(said).toContain(`List-Unsubscribe: <${unsubscribe}>`);
    expect(said).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
    expect(said.match(/List-Unsubscribe:/g)).toHaveLength(1);
  });

  it('starts only with a complete set of settings', () => {
    const SMTP_URL = 'smtps://name:password@smtp.example.com';
    const MAIL_FROM = 'hello@tree.example';
    expect(() => loadEnv({ SMTP_URL, MAIL_FROM })).toThrow(/SITE_URL/);
    expect(() => loadEnv({ SMTP_URL, SITE_URL: 'https://tree.example' })).toThrow(/MAIL_FROM/);
    expect(() => loadEnv({ SITE_URL: 'tree.example' })).toThrow();
    expect(loadEnv({ SMTP_URL, MAIL_FROM, SITE_URL: 'https://tree.example/' }).SITE_URL).toBe(
      'https://tree.example',
    );
    expect(loadEnv({ SMTP_URL: '', SITE_URL: '' }).SITE_URL).toBeUndefined();
  });
});

describe('an invitation for the owner to send themselves', () => {
  const read = (mailto: string) => {
    const [to, query] = mailto.slice('mailto:'.length).split('?');
    const params = new Map(query.split('&').map((part) => part.split('=') as [string, string]));
    return { to: decodeURIComponent(to), body: decodeURIComponent(params.get('body')!) };
  };
  const invitation = {
    email: 'a+b&c@example.com',
    title: 'Me & you?',
    address: 'https://tree.example/y/1',
    until: '24 January 2027',
  };

  it('fills in the message, whatever the title and the address hold', () => {
    const { to, body } = read(inviteMailto(invitation));
    expect(to).toBe('a+b&c@example.com');
    for (const part of ['“Me & you?”', 'https://tree.example/y/1', to, '24 January 2027']) {
      expect(body).toContain(part);
    }
  });

  it('does without a link when nobody knows the address of the website', () => {
    expect(read(inviteMailto({ ...invitation, address: null })).body).not.toContain('http');
  });
});
