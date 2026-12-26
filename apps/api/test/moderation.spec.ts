import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  blockedListSchema,
  decisionListSchema,
  MAX_BLOCKED,
  meSchema,
  moderationQueueSchema,
  personalTreeSummarySchema,
  reportCopySchema,
  sharedTreeListSchema,
  subjectReviewSchema,
  writtenEntrySavedSchema,
} from '@yggdrasil/shared';
import { AccountStore } from '../src/accounts/account-store.js';
import { SignInDirectory } from '../src/accounts/sign-in-directory.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Anybody signs in with `token-<name>`, and has the address `<name>@example.org`
 * unless another is set here: a second sign-in with somebody's address is how
 * a person comes back after deleting their account.
 */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;
  readonly addresses = new Map<string, string>();

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name
      ? {
          uid: `uid-${name}`,
          email: this.addresses.get(name) ?? `${name}@example.org`,
          emailVerified: true,
          signedInAt: new Date(),
        }
      : null;
  }
}

class FakeSignIns extends SignInDirectory {
  async canRemove(): Promise<boolean> {
    return true;
  }
  async remove(): Promise<void> {}
  async confirmedEmail(): Promise<string | null> {
    return null;
  }
}

describe('keeping people safe from one another', () => {
  let app: NestFastifyApplication;
  let verifier: FakeVerifier;

  beforeEach(async () => {
    vi.stubEnv('MODERATORS', 'uid-mod, uid-second');
    vi.stubEnv('MODERATION_EMAIL', 'objections@tree.example');
    verifier = new FakeVerifier();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(verifier)
      .overrideProvider(SignInDirectory)
      .useValue(new FakeSignIns())
      .compile();
    moduleRef.useLogger(false);
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    for (const name of ['ada', 'bob', 'cyd', 'mod']) {
      expect((await call('PATCH', '/me', name, { handle: `${name}_h` })).status).toBe(200);
    }
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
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

  const me = async (who: string) => meSchema.parse((await call('GET', '/me', who)).body);
  const sharedWith = async (who: string) =>
    sharedTreeListSchema.parse((await call('GET', '/me/shared-trees', who)).body).items;
  const ownTree = async (who: string, id: string) =>
    personalTreeSummarySchema.parse((await call('GET', `/me/trees/${id}`, who)).body);
  const share = (who: string, id: string, withWhom: string) =>
    call('PUT', `/me/trees/${id}/readers/${withWhom}_h`, who);

  /** A tree with one written entry, shared with some people. */
  const tree = async (who: string, title: string, ...readers: string[]) => {
    const { id } = personalTreeSummarySchema.parse(
      (await call('POST', '/me/trees', who, { title })).body,
    );
    const wrote = await call('POST', `/me/trees/${id}/storylines`, who, {
      title: 'The harbour plan',
      color: '#5bd6a0',
      status: 'active',
      first: {
        headline: 'Council asks for bids',
        occurredOn: '2026-03-04',
        points: [{ date: null, text: 'Heard it said', sourceUrl: 'https://example.org/a' }],
      },
    });
    const { nodeId } = writtenEntrySavedSchema.parse(wrote.body);
    for (const reader of readers) expect((await share(who, id, reader)).status).toBe(200);
    return { id, nodeId };
  };
  const report = (who: string, id: string, reason = 'It names a private person') =>
    call('POST', `/me/shared-trees/${id}/report`, who, { reason });

  const queue = async () =>
    moderationQueueSchema.parse((await call('GET', '/moderation/queue', 'mod')).body);
  const review = async (id: string) =>
    subjectReviewSchema.parse(
      (await call('GET', `/moderation/subjects/shared_tree/${id}`, 'mod')).body,
    );
  const decide = (id: string, action: string, reason?: string) =>
    call('POST', `/moderation/subjects/shared_tree/${id}/decisions`, 'mod', { action, reason });
  const decideAccount = (id: string, action: string, reason?: string) =>
    call('POST', `/moderation/accounts/${id}/decisions`, 'mod', { action, reason });
  const decisions = async () =>
    decisionListSchema.parse((await call('GET', '/moderation/decisions', 'mod')).body).items;

  describe('moderators', () => {
    it('are the only ones who see reports or decide', async () => {
      const { id } = await tree('ada', 'Reported', 'bob');
      await report('bob', id);
      const owner = await me('ada');
      const routes: [string, string, object?][] = [
        ['GET', '/moderation/queue'],
        ['GET', '/moderation/decisions'],
        ['GET', `/moderation/subjects/shared_tree/${id}`],
        ['POST', `/moderation/subjects/shared_tree/${id}/decisions`, { action: 'dismiss' }],
        ['POST', `/moderation/accounts/${owner.id}/decisions`, { action: 'suspend', reason: 'x' }],
      ];
      for (const [method, path, payload] of routes) {
        expect((await call(method, path, undefined, payload)).status, path).toBe(401);
        expect((await call(method, path, 'bob', payload)).status, path).toBe(403);
      }
      expect((await me('bob')).moderator).toBe(false);
      expect((await me('mod')).moderator).toBe(true);
      expect((await call('GET', '/moderation/queue', 'second')).status).toBe(200);
      expect((await call('GET', '/moderation/queue', 'mod')).cacheControl).toBe('private, no-store');
    });

    it('see what was reported as one item, the longest waiting first', async () => {
      const first = await tree('ada', 'First', 'bob', 'cyd');
      const second = await tree('cyd', 'Second', 'bob');
      await report('bob', first.id, 'One');
      await report('bob', second.id, 'Two');
      await report('cyd', first.id, 'Three');

      const { items, more } = await queue();
      expect(more).toBe(false);
      expect(items.map((item) => item.title)).toEqual(['First', 'Second']);
      expect(items[0].owner?.handle).toBe('ada_h');
      expect(items[0].reports.map(({ reporter, reason }) => [reporter, reason])).toEqual([
        ['bob_h', 'One'],
        ['cyd_h', 'Three'],
      ]);
    });

    it('read what is written on a reported tree, and on no other', async () => {
      const reported = await tree('ada', 'Reported', 'bob');
      const other = await tree('ada', 'Private');
      await report('bob', reported.id);

      const { current } = await review(reported.id);
      expect(current?.title).toBe('Reported');
      expect(current?.blocks).toEqual([
        {
          part: 'The harbour plan',
          heading: 'Council asks for bids',
          date: '2026-03-04',
          lines: [{ text: 'Heard it said', date: null, sourceUrl: 'https://example.org/a' }],
        },
      ]);
      const unreported = `/moderation/subjects/shared_tree/${other.id}`;
      expect((await call('GET', unreported, 'mod')).status).toBe(404);
      expect((await decide(other.id, 'take_down', 'Because')).status).toBe(404);
    });

    it('dismiss reports, which leaves the tree as it is', async () => {
      const { id } = await tree('ada', 'Fine', 'bob');
      await report('bob', id);
      expect((await decide(id, 'dismiss')).status).toBe(204);
      expect((await queue()).items).toEqual([]);
      expect(await sharedWith('bob')).toHaveLength(1);
      expect((await decide(id, 'dismiss')).status).toBe(409);
      // It can be reported again, and then waits again.
      await report('bob', id);
      expect((await queue()).items).toHaveLength(1);
    });

    it('take a tree down for everybody but its owner, who is told why, and put it back', async () => {
      const { id, nodeId } = await tree('ada', 'Bad', 'bob', 'cyd');
      await report('bob', id);
      expect((await decide(id, 'take_down', '  ')).status).toBe(400);
      expect((await decide(id, 'put_back')).status).toBe(409);
      expect((await decide(id, 'take_down', 'It names a private person')).status).toBe(204);

      expect((await queue()).items).toEqual([]);
      for (const reader of ['bob', 'cyd']) {
        expect(await sharedWith(reader)).toEqual([]);
        expect((await call('GET', `/me/trees/${id}`, reader)).status).toBe(404);
        expect((await call('GET', `/me/trees/${id}/nodes/${nodeId}`, reader)).status).toBe(404);
        expect((await report(reader, id)).status).toBe(404);
      }
      expect((await ownTree('ada', id)).takenDown).toMatchObject({
        reason: 'It names a private person',
      });
      expect((await share('ada', id, 'mod')).status).toBe(403);
      // The owner can go on changing it, which is how it can be put right.
      expect((await call('PATCH', `/me/trees/${id}`, 'ada', { title: 'Better' })).status).toBe(200);

      expect((await decide(id, 'put_back', 'It was put right')).status).toBe(204);
      expect((await ownTree('ada', id)).takenDown).toBeNull();
      expect((await sharedWith('bob')).map((shared) => shared.title)).toEqual(['Better']);
      expect((await call('GET', `/me/trees/${id}`, 'bob')).body.takenDown).toBeNull();

      const recorded = await decisions();
      expect(recorded.map(({ action, reason, moderator }) => [action, reason, moderator])).toEqual([
        ['put_back', 'It was put right', 'mod_h'],
        ['take_down', 'It names a private person', 'mod_h'],
      ]);
      expect(recorded[0]).toMatchObject({
        account: { handle: 'ada_h' },
        subject: { kind: 'shared_tree', id, title: 'Better' },
      });
      expect((await review(id)).decisions).toHaveLength(2);
    });

    it('can close reports of a tree that its owner deleted', async () => {
      const { id } = await tree('ada', 'Gone', 'bob');
      await report('bob', id);
      await call('DELETE', `/me/trees/${id}`, 'ada');
      expect((await review(id)).current).toBeNull();
      expect((await decide(id, 'take_down', 'Because')).status).toBe(409);
      expect((await decide(id, 'dismiss')).status).toBe(204);
      expect((await queue()).items).toEqual([]);
    });

    it('see whether a tree changed after it was reported, when only words did', async () => {
      const { id, nodeId } = await tree('ada', 'Changed', 'bob');
      await report('bob', id);
      const before = (await review(id)).current!.changedAt;
      await new Promise((resolve) => setTimeout(resolve, 5));
      await call('PUT', `/me/trees/${id}/nodes/${nodeId}`, 'ada', {
        headline: 'Council asks for bids',
        occurredOn: '2026-03-04',
        points: [{ date: null, text: 'Nothing to see here', sourceUrl: null }],
      });
      expect((await review(id)).current!.changedAt > before).toBe(true);
    });
  });

  describe('a copy of what was reported', () => {
    const copyOf = (reportId: string, who: string | null = 'mod') =>
      call('GET', `/moderation/reports/${reportId}/copy`, who ?? undefined);
    const said = (text: string) => [
      {
        part: 'The harbour plan',
        heading: 'Council asks for bids',
        date: '2026-03-04',
        lines: [{ text, date: null, sourceUrl: 'https://example.org/a' }],
      },
    ];
    const rewrite = (who: string, id: string, nodeId: string, text: string) =>
      call('PUT', `/me/trees/${id}/nodes/${nodeId}`, who, {
        headline: 'Council asks for bids',
        occurredOn: '2026-03-04',
        points: [{ date: null, text, sourceUrl: 'https://example.org/a' }],
      });

    it('shows what a tree said then, whatever its owner did to it since', async () => {
      const { id, nodeId } = await tree('ada', 'Reported', 'bob', 'cyd');
      await report('bob', id);
      expect((await review(id)).reports.map((one) => one.copy)).toEqual(['same']);

      expect((await rewrite('ada', id, nodeId, 'Nothing to see here')).status).toBe(200);
      await report('cyd', id, 'It still says so');
      const { reports, current } = await review(id);
      expect(reports.map((one) => [one.reporter, one.copy])).toEqual([
        ['bob_h', 'changed'],
        ['cyd_h', 'same'],
      ]);
      expect(current?.blocks).toEqual(said('Nothing to see here'));

      const first = await copyOf(reports[0].id);
      expect(first.status).toBe(200);
      expect(first.cacheControl).toBe('private, no-store');
      expect(reportCopySchema.parse(first.body)).toEqual({
        title: 'Reported',
        takenAt: reports[0].createdAt,
        blocks: said('Heard it said'),
      });
      expect(reportCopySchema.parse((await copyOf(reports[1].id)).body).blocks).toEqual(
        said('Nothing to see here'),
      );

      // A new name is a change too. Deleted, the copies are all that is left of it.
      await call('PATCH', `/me/trees/${id}`, 'ada', { title: 'Renamed' });
      expect((await review(id)).reports.map((one) => one.copy)).toEqual(['changed', 'changed']);
      await call('DELETE', `/me/trees/${id}`, 'ada');
      const gone = await review(id);
      expect(gone.current).toBeNull();
      expect(gone.reports.map((one) => one.copy)).toEqual(['changed', 'changed']);
      expect(reportCopySchema.parse((await copyOf(reports[0].id)).body).blocks).toEqual(
        said('Heard it said'),
      );
    });

    it('is kept after a decision, for when somebody objects, and goes with the reporter', async () => {
      const { id, nodeId } = await tree('ada', 'Reported', 'bob', 'cyd');
      await report('bob', id, 'First');
      await report('cyd', id, 'Second');
      await decide(id, 'take_down', 'It names a private person');
      await rewrite('ada', id, nodeId, 'Put right');

      const decided = await review(id);
      expect(decided.reports).toEqual([]);
      expect(decided.closed.map((one) => [one.reason, one.copy])).toEqual([
        ['Second', 'changed'],
        ['First', 'changed'],
      ]);
      const [second, first] = decided.closed;
      expect(reportCopySchema.parse((await copyOf(first.id)).body).blocks).toEqual(
        said('Heard it said'),
      );

      expect((await call('DELETE', '/me', 'bob')).status).toBe(204);
      expect((await copyOf(first.id)).status).toBe(404);
      expect((await copyOf(second.id)).status).toBe(200);
      // And with the owner of what was reported.
      expect((await call('DELETE', '/me', 'ada')).status).toBe(204);
      expect((await copyOf(second.id)).status).toBe(404);
    });

    it('is read by moderators alone', async () => {
      const { id } = await tree('ada', 'Reported', 'bob');
      await report('bob', id);
      const [{ id: reportId }] = (await review(id)).reports;
      expect((await copyOf(reportId, null)).status).toBe(401);
      for (const who of ['ada', 'bob', 'cyd']) expect((await copyOf(reportId, who)).status).toBe(403);
      expect((await copyOf('0193a5b0-0000-7000-8000-000000000000')).status).toBe(404);
      expect((await copyOf('not-an-id')).status).toBe(400);
    });
  });

  describe('somebody a decision is about', () => {
    it('is told where to write to object to it', async () => {
      const { id } = await me('ada');
      await decideAccount(id, 'suspend', 'Spam');
      expect(await me('ada')).toMatchObject({
        suspension: { reason: 'Spam' },
        moderationEmail: 'objections@tree.example',
      });
    });
  });

  describe('somebody who deletes a suspended account', () => {
    const leave = (who: string) => call('DELETE', '/me', who);
    /** A new sign-in, as Firebase makes one for an address it has seen before. */
    const comeBack = (as: string, address: string) => {
      verifier.addresses.set(as, address);
      return me(as);
    };

    it('is suspended again on signing up with that address, until a moderator lifts it', async () => {
      const before = await me('ada');
      await decideAccount(before.id, 'suspend', 'Spam');
      const { suspension } = await me('ada');
      expect((await leave('ada')).status).toBe(204);
      expect(await decisions()).toEqual([]);

      // The same mailbox, written another way.
      const back = await comeBack('ada2', 'Ada+again@Example.org');
      expect(back.id).not.toBe(before.id);
      expect(back.suspension).toEqual(suspension);
      expect((await call('POST', '/me/trees', 'ada2', { title: 'Another' })).status).toBe(403);

      // Written down once, so that a moderator finds the new account.
      await me('ada2');
      const recorded = await decisions();
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        action: 'suspend',
        moderator: null,
        account: { id: back.id, handle: back.handle },
        subject: null,
      });
      expect(recorded[0].reason).toMatch(/deleted while it was suspended.*was: Spam$/);

      // Leaving again changes nothing.
      expect((await leave('ada2')).status).toBe(204);
      const third = await comeBack('ada3', 'ada@example.org');
      expect(third.suspension).toEqual(suspension);

      expect((await decideAccount(third.id, 'reinstate')).status).toBe(204);
      expect((await me('ada3')).suspension).toBeNull();
      expect((await call('POST', '/me/trees', 'ada3', { title: 'Another' })).status).toBe(201);
      // In good standing, nothing follows them any more.
      expect((await leave('ada3')).status).toBe(204);
      expect((await comeBack('ada4', 'ada@example.org')).suspension).toBeNull();
    });

    it('takes nobody else with them', async () => {
      const { id } = await me('ada');
      await decideAccount(id, 'suspend', 'Spam');
      expect((await leave('ada')).status).toBe(204);
      // Somebody who left in good standing, and somebody with another address.
      expect((await leave('bob')).status).toBe(204);
      expect((await comeBack('bob2', 'bob@example.org')).suspension).toBeNull();
      expect((await comeBack('eve', 'ada@example.com')).suspension).toBeNull();
      expect(await decisions()).toEqual([]);
    });
  });

  describe('a suspended account', () => {
    it('can read and delete, but add and change nothing, and nobody is shown its trees', async () => {
      const mine = await tree('ada', 'Mine', 'bob');
      const theirs = await tree('bob', 'Theirs', 'ada');
      const { id } = await me('ada');
      expect((await decideAccount(id, 'suspend')).status).toBe(400);
      expect((await decideAccount(id, 'suspend', 'Spam')).status).toBe(204);

      expect((await me('ada')).suspension).toMatchObject({ reason: 'Spam' });
      const refused = await call('POST', '/me/trees', 'ada', { title: 'Another' });
      expect(refused.status).toBe(403);
      expect(refused.body.message).toMatch(/suspended/);
      expect((await share('ada', mine.id, 'cyd')).status).toBe(403);
      expect((await report('ada', theirs.id)).status).toBe(403);
      expect((await call('GET', `/me/trees/${mine.id}`, 'ada')).status).toBe(200);

      expect(await sharedWith('bob')).toEqual([]);
      expect((await call('GET', `/me/trees/${mine.id}`, 'bob')).status).toBe(404);
      const entry = `/me/trees/${mine.id}/nodes/${mine.nodeId}`;
      expect((await call('GET', entry, 'bob')).status).toBe(404);

      expect((await decideAccount(id, 'reinstate')).status).toBe(204);
      expect((await decideAccount(id, 'reinstate')).status).toBe(409);
      expect((await me('ada')).suspension).toBeNull();
      expect(await sharedWith('bob')).toHaveLength(1);
      expect((await decisions()).map(({ action, subject }) => [action, subject])).toEqual([
        ['reinstate', null],
        ['suspend', null],
      ]);

      await decideAccount(id, 'suspend', 'Spam again');
      expect((await call('DELETE', `/me/shared-trees/${theirs.id}`, 'ada')).status).toBe(204);
      expect((await call('DELETE', '/me', 'ada')).status).toBe(204);
      // What was decided about somebody goes with their account.
      expect(await decisions()).toEqual([]);
    });

    it('is never a moderator’s, or one that does not exist', async () => {
      const second = await me('second');
      expect((await decideAccount(second.id, 'suspend', 'Because')).status).toBe(422);
      const nobody = '0193a5b0-0000-7000-8000-000000000000';
      expect((await decideAccount(nobody, 'suspend', 'Because')).status).toBe(404);
    });
  });

  describe('blocking somebody', () => {
    const block = (who: string, whom: string) => call('PUT', `/me/blocks/${whom}`, who);
    const blocked = async (who: string) =>
      blockedListSchema
        .parse((await call('GET', '/me/blocks', who)).body)
        .items.map((person) => person.handle);

    it('ends sharing both ways, and keeps it ended', async () => {
      const mine = await tree('ada', 'Mine', 'bob', 'cyd');
      const theirs = await tree('bob', 'Theirs', 'ada', 'cyd');

      expect((await block('ada', 'bob_h')).body).toEqual({ items: [{ handle: 'bob_h' }] });
      expect(await blocked('ada')).toEqual(['bob_h']);
      expect(await blocked('bob')).toEqual([]);
      expect(await sharedWith('ada')).toEqual([]);
      expect(await sharedWith('bob')).toEqual([]);
      expect(await sharedWith('cyd')).toHaveLength(2);

      const again = await share('bob', theirs.id, 'ada');
      expect(again.status).toBe(403);
      expect(again.body.message).toBe('You cannot share a tree with @ada_h');
      const back = await share('ada', mine.id, 'bob');
      expect(back.status).toBe(422);
      expect(back.body.message).toMatch(/Unblock them first/);

      // It follows a person through a change of handle.
      await call('PATCH', '/me', 'bob', { handle: 'robert' });
      expect(await blocked('ada')).toEqual(['robert']);
      expect((await call('DELETE', '/me/blocks/robert', 'ada')).body).toEqual({ items: [] });
      expect(await sharedWith('ada')).toEqual([]);
      expect((await share('bob', theirs.id, 'ada')).status).toBe(200);
      expect(await sharedWith('ada')).toHaveLength(1);
    });

    it('refuses oneself, nobody, and more people than there is room for', async () => {
      expect((await block('ada', 'ada_h')).status).toBe(422);
      expect((await block('ada', 'nobody_here')).status).toBe(404);
      expect((await block('ada', 'No Handle')).status).toBe(400);

      const accounts = app.get(AccountStore);
      const ids = Array.from({ length: MAX_BLOCKED - 1 }, () => crypto.randomUUID());
      await accounts.changeBlocked('uid-ada', () => ids);
      expect((await block('ada', 'bob_h')).status).toBe(200);
      expect((await block('ada', 'bob_h')).status).toBe(200);
      expect((await block('ada', 'cyd_h')).status).toBe(422);
    });

    it('is forgotten with the account that was blocked', async () => {
      await block('ada', 'bob_h');
      expect((await call('DELETE', '/me', 'bob')).status).toBe(204);
      expect(await blocked('ada')).toEqual([]);
      expect((await app.get(AccountStore).findByUid('uid-ada'))!.blockedIds).toEqual([]);
    });
  });
});
