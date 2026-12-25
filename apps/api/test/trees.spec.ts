import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchListSchema,
  personalTreeListSchema,
  personalTreeSchema,
  personalTreeSummarySchema,
  treeSnapshotSchema,
  TREE_LIMITS,
} from '@yggdrasil/shared';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { toContent } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';
import { TreeStore } from '../src/trees/tree-store.js';

class FakeVerifier extends TokenVerifier {
  readonly configured = true;
  readonly people = new Map<string, Identity>([
    ['token-ada', { uid: 'uid-ada', emailVerified: true }],
    // Pinning what is already public needs no confirmed address.
    ['token-bob', { uid: 'uid-bob', emailVerified: false }],
    ['token-cy', { uid: 'uid-cy', emailVerified: true }],
  ]);

  async verify(token: string): Promise<Identity | null> {
    return this.people.get(token) ?? null;
  }
}

const content = toContent(demoGraph);
const rising = content.storylines.filter((storyline) => storyline.status !== 'merged');
const merged = content.storylines.find((storyline) => storyline.status === 'merged')!;
const [first, second, third] = rising;

/** Runs against the demo graph, with trees kept in memory. */
describe('personal trees', () => {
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

  const call = async (method: string, path: string, token?: string, payload?: unknown) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/v1/me/trees${path}`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : null,
      cacheControl: response.headers['cache-control'],
    };
  };

  const make = async (token: string, title: string) =>
    personalTreeSummarySchema.parse((await call('POST', '', token, { title })).body);

  it('turns away anyone who is not signed in', async () => {
    expect((await call('GET', '')).status).toBe(401);
    expect((await call('POST', '', undefined, { title: 'Mine' })).status).toBe(401);
    expect((await call('GET', '', 'token-nobody')).status).toBe(401);
  });

  it('starts an account with no trees, and makes one with a title', async () => {
    const empty = await call('GET', '', 'token-ada');
    expect(empty.status).toBe(200);
    expect(personalTreeListSchema.parse(empty.body).items).toEqual([]);
    expect(empty.cacheControl).toBe('private, no-store');

    const made = await call('POST', '', 'token-ada', { title: '  What I follow  ' });
    expect(made.status).toBe(201);
    const tree = personalTreeSummarySchema.parse(made.body);
    expect(tree.title).toBe('What I follow');
    expect(tree.branches).toEqual([]);
    expect(made.cacheControl).toBe('private, no-store');

    const listed = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body);
    expect(listed.items).toEqual([tree]);
  });

  it('refuses a title that is empty or too long', async () => {
    for (const title of ['', '   ', 'x'.repeat(TREE_LIMITS.titleChars + 1), 42]) {
      expect((await call('POST', '', 'token-ada', { title })).status).toBe(400);
    }
    expect((await call('POST', '', 'token-ada', {})).status).toBe(400);
  });

  it('draws an empty tree as a tree with nothing on it', async () => {
    const tree = await make('token-bob', 'Empty');
    const read = await call('GET', `/${tree.id}`, 'token-bob');
    expect(read.status).toBe(200);
    expect(read.cacheControl).toBe('private, no-store');
    const full = personalTreeSchema.parse(read.body);
    expect(full.tree.branches).toEqual([]);
    expect(full.tree.tags).toEqual([]);
    expect(full.tree.realm).toBeNull();
    expect(full.tree.personal).toEqual({
      id: tree.id,
      title: 'Empty',
      updatedAt: tree.updatedAt,
      sharedBy: null,
      published: false,
    });
  });

  it('pins public storylines in the order asked, and draws them with their links', async () => {
    const tree = await make('token-cy', 'Wars and energy');

    for (const storyline of [second, first]) {
      const pinned = await call('PUT', `/${tree.id}/branches/${storyline.slug}`, 'token-cy');
      expect(pinned.status).toBe(200);
      expect(pinned.cacheControl).toBe('private, no-store');
    }
    // Pinning the same one again changes nothing, not even the time of the last change.
    const before = personalTreeSummarySchema.parse((await call('GET', `/${tree.id}`, 'token-cy')).body);
    const again = personalTreeSummarySchema.parse(
      (await call('PUT', `/${tree.id}/branches/${first.slug}`, 'token-cy')).body,
    );
    expect(again).toEqual(before);
    expect(again.branches).toEqual([second.slug, first.slug]);
    expect(Date.parse(again.updatedAt)).toBeGreaterThanOrEqual(Date.parse(tree.updatedAt));

    const full = personalTreeSchema.parse((await call('GET', `/${tree.id}`, 'token-cy')).body);
    const trunk = full.tree.branches.filter((branch) => branch.attachToNodeId === null);
    expect(trunk.map((branch) => branch.slug)).toEqual([second.slug, first.slug]);
    expect(full.tree.personal?.id).toBe(tree.id);

    // Everything on the tree is drawn by the same rules as a public tree:
    // every link has both its ends on it, and a twig hangs off a node that is on it.
    const onTree = new Set(full.tree.branches.flatMap((branch) => branch.nodes.map((node) => node.id)));
    for (const influence of full.tree.influences) {
      expect(onTree.has(influence.fromNodeId) && onTree.has(influence.toNodeId)).toBe(true);
    }
    for (const branch of full.tree.branches) {
      if (branch.attachToNodeId) expect(onTree.has(branch.attachToNodeId)).toBe(true);
    }
    // Its roots are tags its own storylines carry.
    const carried = new Set(trunk.flatMap((branch) => branch.tags));
    expect(full.tree.tags.length).toBeGreaterThan(0);
    for (const tag of full.tree.tags) expect(carried.has(tag.slug)).toBe(true);
  });

  it('takes a storyline off again', async () => {
    const tree = await make('token-cy', 'Short-lived');
    await call('PUT', `/${tree.id}/branches/${first.slug}`, 'token-cy');
    await call('PUT', `/${tree.id}/branches/${third.slug}`, 'token-cy');

    const off = await call('DELETE', `/${tree.id}/branches/${first.slug}`, 'token-cy');
    expect(off.status).toBe(200);
    expect(personalTreeSummarySchema.parse(off.body).branches).toEqual([third.slug]);
    // Taking off what is not there is not an error.
    expect((await call('DELETE', `/${tree.id}/branches/${first.slug}`, 'token-cy')).status).toBe(200);

    await call('DELETE', `/${tree.id}`, 'token-cy');
  });

  it('pins only storylines that exist and rise from the trunk', async () => {
    const [tree] = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body).items;
    expect((await call('PUT', `/${tree.id}/branches/no-such-storyline`, 'token-ada')).status).toBe(404);
    // A merged thread comes along with the storyline it flowed into; it cannot be pinned by itself.
    expect((await call('PUT', `/${tree.id}/branches/${merged.slug}`, 'token-ada')).status).toBe(404);
    expect((await call('PUT', `/${tree.id}/branches/Not%20A%20Slug`, 'token-ada')).status).toBe(400);
  });

  it('renames a tree without redrawing it', async () => {
    const [tree] = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body).items;
    const renamed = await call('PATCH', `/${tree.id}`, 'token-ada', { title: 'Renamed' });
    expect(renamed.status).toBe(200);
    expect(personalTreeSummarySchema.parse(renamed.body)).toEqual({ ...tree, title: 'Renamed' });
    expect((await call('PATCH', `/${tree.id}`, 'token-ada', { title: '' })).status).toBe(400);
  });

  it('answers for somebody else’s tree exactly as for one that does not exist', async () => {
    const [adas] = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body).items;
    const missing = '0193a5b0-0000-7000-8000-000000000000';

    for (const id of [adas.id, missing]) {
      const answers = [
        await call('GET', `/${id}`, 'token-bob'),
        await call('PATCH', `/${id}`, 'token-bob', { title: 'Taken over' }),
        await call('PUT', `/${id}/branches/${first.slug}`, 'token-bob'),
        await call('DELETE', `/${id}/branches/${first.slug}`, 'token-bob'),
        await call('DELETE', `/${id}`, 'token-bob'),
      ];
      for (const answer of answers) {
        expect(answer.status).toBe(404);
        expect(answer.body.message).toBe('No such tree');
      }
    }
    expect((await call('GET', '/not-an-id', 'token-bob')).status).toBe(400);

    // Nothing of Ada's changed, and Bob's list never shows it.
    const still = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body).items;
    expect(still[0].title).toBe('Renamed');
    const bobs = personalTreeListSchema.parse((await call('GET', '', 'token-bob')).body).items;
    expect(bobs.some((tree) => tree.id === adas.id)).toBe(false);
  });

  it(`lets an account keep ${TREE_LIMITS.trees} trees and no more, even when asked all at once`, async () => {
    const attempts = await Promise.all(
      Array.from({ length: TREE_LIMITS.trees + 3 }, (_, i) =>
        call('POST', '', 'token-ada', { title: `Tree ${i}` }),
      ),
    );
    // Ada already had one.
    expect(attempts.filter((attempt) => attempt.status === 201)).toHaveLength(TREE_LIMITS.trees - 1);
    const refused = attempts.filter((attempt) => attempt.status !== 201);
    expect(refused.every((attempt) => attempt.status === 422)).toBe(true);
    expect(refused[0].body.message).toMatch(/already have 3 trees/);

    const trees = personalTreeListSchema.parse((await call('GET', '', 'token-ada')).body).items;
    expect(trees).toHaveLength(TREE_LIMITS.trees);
    // Oldest first.
    expect(trees[0].title).toBe('Renamed');

    // Deleting one makes room for another.
    expect((await call('DELETE', `/${trees[1].id}`, 'token-ada')).status).toBe(204);
    expect((await call('GET', `/${trees[1].id}`, 'token-ada')).status).toBe(404);
    expect((await call('POST', '', 'token-ada', { title: 'In its place' })).status).toBe(201);
  });

  it('stops counting a storyline that was withdrawn from the site after it was pinned', async () => {
    const tree = await make('token-bob', 'Outlives its content');
    // As if pinned while it still existed.
    const store = app.get(TreeStore);
    await store.update(tree.id, (stored) => ({ ...stored, slugs: ['withdrawn-storyline', first.slug] }));

    const read = personalTreeSchema.parse((await call('GET', `/${tree.id}`, 'token-bob')).body);
    expect(read.branches).toEqual([first.slug]);
    expect(read.tree.branches.filter((b) => b.attachToNodeId === null).map((b) => b.slug)).toEqual([
      first.slug,
    ]);

    // The next change clears it out of what is kept.
    await call('PUT', `/${tree.id}/branches/${second.slug}`, 'token-bob');
    expect((await store.find(tree.id))!.slugs).toEqual([first.slug, second.slug]);
  });

  it(`holds ${TREE_LIMITS.branches} storylines on a tree and no more`, async () => {
    const [tree] = personalTreeListSchema.parse((await call('GET', '', 'token-cy')).body).items;
    // The demo has fewer storylines than a tree holds, so fill the tree as kept.
    const store = app.get(TreeStore);
    const filler = Array.from({ length: TREE_LIMITS.branches }, () => first.slug);
    await store.update(tree.id, (stored) => ({ ...stored, slugs: filler }));

    const full = await call('PUT', `/${tree.id}/branches/${third.slug}`, 'token-cy');
    expect(full.status).toBe(422);
    expect(full.body.message).toMatch(/This tree is full/);
  });
});

/** The list a person chooses storylines from. Public, like every other read of the content. */
describe('storylines to pin', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists every storyline that rises from the trunk, realm by realm', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/branches' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toMatch(/^public/);
    const { items } = branchListSchema.parse(response.json());
    expect(items.map((item) => item.slug).sort()).toEqual(rising.map((s) => s.slug).sort());
    expect(items.some((item) => item.slug === merged.slug)).toBe(false);

    // Storylines of one realm sit together.
    const realms = items.map((item) => item.realm);
    const runs = realms.filter((realm, index) => realm !== realms[index - 1]);
    expect(new Set(runs).size).toBe(runs.length);
  });

  it('marks the public trees as nobody’s own', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/tree' });
    expect(treeSnapshotSchema.parse(response.json()).personal).toBeNull();
  });
});
