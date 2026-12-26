import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { meSchema, personalTreeSummarySchema } from '@yggdrasil/shared';
import { addressMark, mailboxOf } from '../src/accounts/address-mark.js';
import { SignInDirectory } from '../src/accounts/sign-in-directory.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Mailer, type Mail } from '../src/mail/mailer.js';
import { QUIET_MS, reportMail } from '../src/moderation/report-mail.js';
import { ReportNotices } from '../src/moderation/report-notices.js';
import { MemoryReportStore, type StoredReport } from '../src/moderation/report-store.js';

/** Anybody signs in with `token-<name>`. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name ? { uid: `uid-${name}`, emailVerified: true, signedInAt: new Date() } : null;
  }
}

/** Firebase's list of sign-ins: who has confirmed which address. */
class FakeSignIns extends SignInDirectory {
  readonly confirmed = new Map<string, string>();
  broken = false;

  async canRemove(): Promise<boolean> {
    return true;
  }
  async remove(): Promise<void> {}
  async confirmedEmail(uid: string): Promise<string | null> {
    if (this.broken) throw new Error('Firebase went away');
    return this.confirmed.get(uid) ?? null;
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

describe('telling moderators that something was reported', () => {
  const mailer = new FakeMailer();
  const signIns = new FakeSignIns();

  beforeEach(() => {
    vi.stubEnv('SITE_URL', 'https://tree.example/');
    vi.stubEnv('MODERATORS', 'uid-mod, uid-second, uid-unconfirmed');
    mailer.sent.length = 0;
    mailer.working = true;
    mailer.configured = true;
    signIns.broken = false;
    signIns.confirmed.clear();
    signIns.confirmed.set('uid-mod', 'mod@example.org');
    signIns.confirmed.set('uid-second', 'second@example.org');
    signIns.confirmed.set('uid-ada', 'ada@example.org');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe('through the API', () => {
    let app: NestFastifyApplication;

    beforeEach(async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(TokenVerifier)
        .useValue(new FakeVerifier())
        .overrideProvider(SignInDirectory)
        .useValue(signIns)
        .overrideProvider(Mailer)
        .useValue(mailer)
        .compile();
      moduleRef.useLogger(false);
      app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
      configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
    });

    afterEach(() => app.close());

    const call = async (method: string, path: string, who: string, payload?: unknown) => {
      const response = await app.inject({
        method: method as 'GET',
        url: `/v1${path}`,
        headers: { authorization: `Bearer token-${who}` },
        ...(payload === undefined ? {} : { payload: payload as object }),
      });
      return { status: response.statusCode, body: response.body ? response.json() : null };
    };

    it('writes to each of them once, and says nothing of what was reported', async () => {
      for (const name of ['ada', 'bob']) await call('PATCH', '/me', name, { handle: `${name}_h` });
      const { id } = personalTreeSummarySchema.parse(
        (await call('POST', '/me/trees', 'ada', { title: 'A title of Ada’s own' })).body,
      );
      expect((await call('PUT', `/me/trees/${id}/readers/bob_h`, 'ada')).status).toBe(200);
      mailer.sent.length = 0;

      const reason = 'It names a private person';
      expect((await call('POST', `/me/shared-trees/${id}/report`, 'bob', { reason })).status).toBe(
        204,
      );
      await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
      expect(mailer.sent.map((mail) => mail.to)).toEqual(['mod@example.org', 'second@example.org']);
      const [{ subject, text }] = mailer.sent;
      expect(subject).toBe('Something was reported on Yggdrasil');
      expect(text).toContain('https://tree.example/moderation');
      for (const theirs of [reason, 'A title of Ada’s own', 'ada_h', 'bob_h']) {
        expect(subject + text).not.toContain(theirs);
      }

      // Reported again within the hour: no second email.
      await call('POST', `/me/shared-trees/${id}/report`, 'bob', { reason });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(mailer.sent).toHaveLength(2);
    });

    it('names no address to object to when the server has none', async () => {
      expect(meSchema.parse((await call('GET', '/me', 'ada')).body).moderationEmail).toBeNull();
    });
  });

  describe('at most once an hour', () => {
    const store = new MemoryReportStore();
    const waiting = (id: string): StoredReport => ({
      id,
      kind: 'shared_tree',
      subjectId: 'tree-1',
      title: 'Reported',
      ownerId: 'the-owner',
      reporterId: id,
      reason: 'Because',
      status: 'open',
      copyMark: null,
      createdAt: new Date().toISOString(),
    });
    let notices: ReportNotices;

    beforeEach(() => {
      vi.useFakeTimers();
      store.reports.clear();
      notices = new ReportNotices(mailer, signIns, store);
    });

    afterEach(() => notices.onApplicationShutdown());

    /** Lets what `reported()` started run to its end. */
    const settle = () => vi.advanceTimersByTimeAsync(0);
    const toMod = () => mailer.sent.filter((mail) => mail.to === 'mod@example.org').length;

    it('sends the first at once, and one more when the hour ends if anything still waits', async () => {
      await store.put(waiting('one'), null);
      notices.reported();
      await settle();
      expect(toMod()).toBe(1);

      await vi.advanceTimersByTimeAsync(QUIET_MS / 2);
      for (const id of ['two', 'three']) {
        await store.put(waiting(id), null);
        notices.reported();
      }
      await settle();
      expect(toMod()).toBe(1);

      await vi.advanceTimersByTimeAsync(QUIET_MS / 2);
      expect(toMod()).toBe(2);
      // Nothing came in since, so nothing more is sent.
      await vi.advanceTimersByTimeAsync(QUIET_MS * 3);
      expect(toMod()).toBe(2);

      // After a quiet hour the next report is told at once again.
      await store.put(waiting('four'), null);
      notices.reported();
      await settle();
      expect(toMod()).toBe(3);
    });

    it('sends no second one when a moderator has decided in the meantime', async () => {
      await store.put(waiting('one'), null);
      notices.reported();
      await settle();
      await store.put(waiting('two'), null);
      notices.reported();
      await store.decide(
        {
          id: 'decision',
          action: 'dismiss',
          reason: '',
          moderatorId: 'the-moderator',
          accountId: 'the-owner',
          subject: { kind: 'shared_tree', id: 'tree-1', title: 'Reported' },
          createdAt: new Date().toISOString(),
        },
        ['one', 'two'],
      );
      await vi.advanceTimersByTimeAsync(QUIET_MS);
      expect(toMod()).toBe(1);
    });

    it('goes on to the other moderators when one cannot be written to', async () => {
      signIns.confirmedEmail = async (uid) => {
        if (uid === 'uid-mod') throw new Error('Firebase went away');
        return signIns.confirmed.get(uid) ?? null;
      };
      try {
        notices.reported();
        await settle();
        expect(mailer.sent.map((mail) => mail.to)).toEqual(['second@example.org']);
      } finally {
        delete (signIns as Partial<FakeSignIns>).confirmedEmail;
      }
    });

    it('sends nothing without a mail server, a website to link to, or moderators', async () => {
      mailer.configured = false;
      expect(new ReportNotices(mailer, signIns, store).sending).toBe(false);
      mailer.configured = true;
      vi.stubEnv('SITE_URL', '');
      expect(new ReportNotices(mailer, signIns, store).sending).toBe(false);
      vi.stubEnv('SITE_URL', 'https://tree.example');
      vi.stubEnv('MODERATORS', '');
      const nobody = new ReportNotices(mailer, signIns, store);
      expect(nobody.sending).toBe(false);
      nobody.reported();
      await settle();
      expect(mailer.sent).toEqual([]);
    });
  });

  it('writes an email that carries only the site’s own words', () => {
    const mail = reportMail('mod@example.org', 'https://tree.example');
    expect(mail.to).toBe('mod@example.org');
    expect(mail.text).toContain('\nhttps://tree.example/moderation\n');
    expect(mail.unsubscribe).toBeUndefined();
  });
});

describe('the mark kept of a suspended person’s address', () => {
  it('is the same for every way of writing one mailbox', () => {
    const same = [
      'ada.lovelace@gmail.com',
      'AdaLovelace@Gmail.com',
      ' a.d.a.lovelace+news@googlemail.com ',
      'adalovelace+one+two@gmail.com',
    ];
    expect(new Set(same.map(mailboxOf))).toEqual(new Set(['adalovelace@gmail.com']));
    expect(new Set(same.map(addressMark)).size).toBe(1);
    expect(mailboxOf('Ada+tree@Example.org')).toBe('ada@example.org');
  });

  it('tells different mailboxes apart', () => {
    // Only Gmail ignores dots, and a name is not a domain.
    expect(mailboxOf('ada.lovelace@example.org')).toBe('ada.lovelace@example.org');
    expect(mailboxOf('+ada@example.org')).toBe('+ada@example.org');
    expect(mailboxOf('not an address')).toBe('not an address');
    const marks = ['ada@example.org', 'ada@example.com', 'ada.l@example.org', 'adal@example.org'];
    expect(new Set(marks.map(addressMark)).size).toBe(marks.length);
  });

  it('does not say what the address was', () => {
    expect(addressMark('ada@example.org')).toMatch(/^[0-9a-f]{64}$/);
  });
});
