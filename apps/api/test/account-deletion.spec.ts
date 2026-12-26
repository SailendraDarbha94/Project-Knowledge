import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  NODE_LIMITS,
  meSchema,
  personalTreeSummarySchema,
  publicationSchema,
  writtenEntrySavedSchema,
} from '@yggdrasil/shared';
import { RECENT_SIGN_IN_MS } from '../src/accounts/account-deletion.service.js';
import { SignInDirectory } from '../src/accounts/sign-in-directory.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { toContent } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';
import { FollowStore } from '../src/follows/follow-store.js';
import { ReportStore, type MemoryReportStore } from '../src/moderation/report-store.js';
import { ProposalStore } from '../src/proposals/proposal-store.js';
import { TreeStore } from '../src/trees/tree-store.js';

/** A token here is the uid it stands for. Like Firebase's, it still verifies once the sign-in is gone. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;
  readonly people = new Map<string, Identity>();

  async verify(token: string): Promise<Identity | null> {
    return this.people.get(token) ?? null;
  }
}

class FakeSignIns extends SignInDirectory {
  readonly removed: string[] = [];
  allowed = true;
  broken = false;

  async canRemove(): Promise<boolean> {
    return this.allowed;
  }

  async remove(uid: string): Promise<void> {
    if (this.broken) throw new Error('Firebase went away');
    this.removed.push(uid);
  }

  async confirmedEmail(): Promise<string | null> {
    return null;
  }
}

/** An entry that takes new information: the newest of a running storyline, with room for a point. */
const head = toContent(demoGraph)
  .storylines.filter((storyline) => storyline.status === 'active')
  .map((storyline) => storyline.nodes.at(-1)!)
  .find((node) => node.points.length < NODE_LIMITS.points)!;

describe('deleting an account', () => {
  let app: NestFastifyApplication;
  let trees: TreeStore;
  let proposals: ProposalStore;
  const verifier = new FakeVerifier();
  const signIns = new FakeSignIns();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(verifier)
      .overrideProvider(SignInDirectory)
      .useValue(signIns)
      .compile();
    // The failures below are meant to happen; the log need not say so.
    moduleRef.useLogger(false);
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    trees = app.get(TreeStore);
    proposals = app.get(ProposalStore);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    signIns.removed.length = 0;
    signIns.allowed = true;
    signIns.broken = false;
  });

  const call = async (method: string, path: string, token?: string, payload?: unknown) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/v1${path}`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : null,
      cacheControl: response.headers['cache-control'],
    };
  };

  const signIn = (uid: string, passwordTypedAgo = 1000) =>
    verifier.people.set(uid, {
      uid,
      email: `${uid}@example.com`,
      emailVerified: true,
      signedInAt: new Date(Date.now() - passwordTypedAgo),
    });

  /** Someone with a handle, a tree and a proposal waiting for review. */
  const person = async (uid: string) => {
    signIn(uid);
    const handle = uid.replace('-', '_');
    const me = meSchema.parse((await call('PATCH', '/me', uid, { handle })).body);
    const made = await call('POST', '/me/trees', uid, { title: 'Mine' });
    const tree = personalTreeSummarySchema.parse(made.body);
    const sent = await call('POST', `/nodes/${head.id}/new-info`, uid, {
      kind: 'add_to_head',
      points: [{ date: head.occurredOn, text: 'News.', sourceUrl: 'https://example.org/a' }],
    });
    expect(sent.status).toBe(201);
    return { me, tree };
  };

  it('removes what the person made, the account and the sign-in, and nobody else’s', async () => {
    const ada = await person('uid-ada');
    const bob = await person('uid-bob');

    const deleted = await call('DELETE', '/me', 'uid-ada');
    expect(deleted.status).toBe(204);
    expect(deleted.body).toBeNull();
    expect(deleted.cacheControl).toBe('private, no-store');

    expect(await trees.listByOwner(ada.me.id)).toEqual([]);
    expect(await proposals.countOpenBy(ada.me.id)).toBe(0);
    expect(signIns.removed).toEqual(['uid-ada']);

    expect((await call('GET', '/me', 'uid-bob')).body).toEqual(bob.me);
    expect(await trees.listByOwner(bob.me.id)).toHaveLength(1);
    expect(await proposals.countOpenBy(bob.me.id)).toBe(1);
    // The handle is free for whoever wants it next.
    expect((await call('PATCH', '/me', 'uid-bob', { handle: 'uid_ada' })).status).toBe(200);
  });

  it('removes what the person wrote, and takes them off the trees shared with them', async () => {
    const [gil, hal] = [await person('uid-gil'), await person('uid-hal')];
    const wrote = await call('POST', `/me/trees/${gil.tree.id}/storylines`, 'uid-gil', {
      title: 'Written',
      color: '#5bd6a0',
      status: 'active',
      first: { headline: 'First', occurredOn: '2026-12-01' },
    });
    const { nodeId } = writtenEntrySavedSchema.parse(wrote.body);
    // Each shares a tree with the other, and Gil reports Hal's.
    expect((await call('PUT', `/me/trees/${gil.tree.id}/readers/uid_hal`, 'uid-gil')).status).toBe(200);
    expect((await call('PUT', `/me/trees/${hal.tree.id}/readers/uid_gil`, 'uid-hal')).status).toBe(200);
    const report = await call('POST', `/me/shared-trees/${hal.tree.id}/report`, 'uid-gil', {
      reason: 'Something',
    });
    expect(report.status).toBe(204);

    expect((await call('DELETE', '/me', 'uid-gil')).status).toBe(204);
    expect(await trees.findNodeText(gil.tree.id, nodeId)).toBeNull();
    expect((await call('GET', '/me/shared-trees', 'uid-hal')).body.items).toEqual([]);
    expect((await trees.find(hal.tree.id))!.readerIds).toEqual([]);
    expect(app.get<MemoryReportStore>(ReportStore).reports.size).toBe(0);
  });

  it('removes the trees the person published, and their likes and comments on others’', async () => {
    const [liv, max] = [await person('uid-liv'), await person('uid-max')];
    const publish = async (uid: string, treeId: string) => {
      const { slug } = toContent(demoGraph).storylines[0];
      const pinned = await call('PUT', `/me/trees/${treeId}/branches/${slug}`, uid);
      expect(pinned.status).toBe(200);
      const made = await call('PUT', `/me/trees/${treeId}/publication`, uid, {
        about: '',
        realm: null,
      });
      return publicationSchema.parse(made.body).card!.id;
    };
    const [hers, his] = [await publish('uid-liv', liv.tree.id), await publish('uid-max', max.tree.id)];
    expect((await call('PUT', `/me/community/${his}/like`, 'uid-liv')).status).toBe(200);
    const said = await call('POST', `/me/community/${his}/comments`, 'uid-liv', { text: 'Said' });
    expect(said.status).toBe(201);

    expect((await call('DELETE', '/me', 'uid-liv')).status).toBe(204);
    expect((await call('GET', `/community/${hers}`)).status).toBe(404);
    expect((await call('GET', `/community/${his}`)).body.card).toMatchObject({
      likeCount: 0,
      commentCount: 0,
    });
    expect((await call('GET', `/community/${his}/comments`)).body.items).toEqual([]);
  });

  it('removes what the person followed, and counts them no longer among a storyline’s followers', async () => {
    const follows = app.get(FollowStore);
    const una = await person('uid-una');
    const vic = await person('uid-vic');
    const slug = toContent(demoGraph).storylines.find((each) => each.status === 'active')!.slug;
    for (const uid of ['uid-una', 'uid-vic']) {
      expect((await call('PUT', `/me/follows/${slug}`, uid)).status).toBe(200);
    }
    await call('PATCH', '/me/follows/digest', 'uid-una', { frequency: 'daily', timeZone: 'UTC' });
    expect((await follows.counts()).get(slug)).toBe(2);

    expect((await call('DELETE', '/me', 'uid-una')).status).toBe(204);

    expect(await follows.find(una.me.id)).toBeNull();
    expect((await follows.counts()).get(slug)).toBe(1);
    expect(Object.keys((await follows.find(vic.me.id))!.storylines)).toEqual([slug]);
    await call('DELETE', '/me', 'uid-vic');
  });

  it('removes the invitations to the person’s confirmed address, and only then', async () => {
    const ivy = await person('uid-ivy');
    await person('uid-jo');
    for (const email of ['uid-jo@example.com', 'uid-kim@example.com']) {
      const sent = await call('POST', `/me/trees/${ivy.tree.id}/invites`, 'uid-ivy', { email });
      expect(sent.status).toBe(200);
    }
    const invited = async () =>
      (await trees.find(ivy.tree.id))!.invites.map((invite) => invite.email);

    // Somebody who signed up with Kim's address without being Kim takes nothing from Kim.
    await person('uid-kim');
    verifier.people.set('uid-kim', { ...verifier.people.get('uid-kim')!, emailVerified: false });
    expect((await call('DELETE', '/me', 'uid-kim')).status).toBe(204);
    expect(await invited()).toEqual(['uid-jo@example.com', 'uid-kim@example.com']);
    expect((await call('DELETE', '/me', 'uid-jo')).status).toBe(204);
    expect(await invited()).toEqual(['uid-kim@example.com']);
  });

  it('does not let a token from before the deletion bring the account back', async () => {
    await person('uid-cy');
    expect((await call('DELETE', '/me', 'uid-cy')).status).toBe(204);

    expect((await call('GET', '/me', 'uid-cy')).status).toBe(401);
    expect((await call('POST', '/me/trees', 'uid-cy', { title: 'Again' })).status).toBe(401);
    // Signing up afresh with the same address gives a new uid, and that one is welcome.
    signIn('uid-cy-2');
    expect((await call('GET', '/me', 'uid-cy-2')).status).toBe(200);
  });

  it('wants the password typed a moment ago', async () => {
    await person('uid-dee');
    signIn('uid-dee', RECENT_SIGN_IN_MS + 1000);
    const stale = await call('DELETE', '/me', 'uid-dee');
    expect(stale.status).toBe(403);
    expect(stale.body.message).toMatch(/password again/);

    // A token that does not say when is treated as an old one.
    verifier.people.set('uid-dee', { uid: 'uid-dee', emailVerified: true });
    expect((await call('DELETE', '/me', 'uid-dee')).status).toBe(403);

    expect((await call('GET', '/me', 'uid-dee')).body.handle).toBe('uid_dee');
    expect(signIns.removed).toEqual([]);
  });

  it('turns away requests without a valid token', async () => {
    expect((await call('DELETE', '/me')).status).toBe(401);
    expect((await call('DELETE', '/me', 'uid-nobody')).status).toBe(401);
  });

  it('deletes nothing on a server that cannot remove the sign-in', async () => {
    const eve = await person('uid-eve');
    signIns.allowed = false;
    const refused = await call('DELETE', '/me', 'uid-eve');
    expect(refused.status).toBe(503);
    expect(refused.body.message).toMatch(/nothing was removed/);

    expect((await call('GET', '/me', 'uid-eve')).body).toEqual(eve.me);
    expect(await trees.listByOwner(eve.me.id)).toHaveLength(1);
  });

  it('finishes a deletion that stopped halfway when asked again', async () => {
    const fay = await person('uid-fay');

    // First while there is still an account…
    const failing = vi.spyOn(proposals, 'deleteAllBy').mockRejectedValueOnce(new Error('down'));
    const first = await call('DELETE', '/me', 'uid-fay');
    failing.mockRestore();
    expect(first.status).toBe(503);
    expect(first.body.message).toMatch(/Try again/);
    expect((await call('GET', '/me', 'uid-fay')).body).toEqual(fay.me);

    // …then with only the sign-in left to remove.
    signIns.broken = true;
    expect((await call('DELETE', '/me', 'uid-fay')).status).toBe(503);
    expect((await call('GET', '/me', 'uid-fay')).status).toBe(401);
    expect(await proposals.countOpenBy(fay.me.id)).toBe(0);

    signIns.broken = false;
    expect((await call('DELETE', '/me', 'uid-fay')).status).toBe(204);
    expect(signIns.removed).toEqual(['uid-fay']);
  });
});
