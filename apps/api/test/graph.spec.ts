import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchDetailSchema,
  incomingShare,
  nodeDetailSchema,
  tagBranchesSchema,
  treeSnapshotSchema,
  type TagBranches,
} from '@yggdrasil/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/** Runs against the embedded Postgres and its demo graph. */
describe('graph API', () => {
  let app: NestFastifyApplication;

  const get = async (url: string) => {
    const response = await app.inject({ method: 'GET', url });
    return { status: response.statusCode, body: response.json() };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports health', async () => {
    expect(await get('/health')).toEqual({ status: 200, body: { status: 'ok' } });
  });

  it('serves a tree snapshot that honours the contract', async () => {
    const { status, body } = await get('/v1/tree');
    expect(status).toBe(200);
    const tree = treeSnapshotSchema.parse(body);

    const active = tree.branches.filter((b) => b.status === 'active');
    const twigs = tree.branches.filter((b) => b.status === 'merged');
    expect(active.map((b) => b.slug)).toContain('russia-ukraine-war');
    expect(active.every((b) => b.attachToNodeId === null)).toBe(true);

    // Every twig hangs off a node that is itself in the snapshot.
    const nodeIds = new Set(tree.branches.flatMap((b) => b.nodes.map((n) => n.id)));
    expect(twigs.length).toBeGreaterThan(0);
    for (const twig of twigs) expect(nodeIds.has(twig.attachToNodeId!)).toBe(true);
    for (const influence of tree.influences) {
      expect(nodeIds.has(influence.fromNodeId)).toBe(true);
      expect(nodeIds.has(influence.toNodeId)).toBe(true);
    }

    // Nodes arrive newest first and the first one is the head.
    for (const branch of tree.branches) {
      expect(branch.nodes[0].id).toBe(branch.headNodeId);
      const seqs = branch.nodes.map((n) => n.seq);
      expect(seqs).toEqual([...seqs].sort((a, b) => b - a));
    }
  });

  it('walks a branch back in time and reports merges on the way', async () => {
    const branch = branchDetailSchema.parse(
      (await get('/v1/branches/russia-ukraine-war')).body,
    );
    expect(branch.nodes).toHaveLength(5);
    expect(branch.nextBefore).toBeNull();

    const head = nodeDetailSchema.parse(
      (await get(`/v1/nodes/${branch.headNodeId}`)).body,
    );
    expect(head.isHead).toBe(true);
    expect(head.newerNodeId).toBeNull();
    expect(head.incoming).toHaveLength(0);
    expect(head.questions.map((q) => q.upvotes)).toEqual([142, 96, 64]);

    const second = nodeDetailSchema.parse(
      (await get(`/v1/nodes/${head.olderNodeId}`)).body,
    );
    const third = nodeDetailSchema.parse(
      (await get(`/v1/nodes/${second.olderNodeId}`)).body,
    );
    expect(third.newerNodeId).toBe(second.id);
    expect(third.incoming.map((i) => i.fromBranch.slug)).toEqual(['iran-war']);
    expect(incomingShare(third.incoming.map((i) => i.weight))).toBe(0.4);
  });

  it('does not call the last node of a merged storyline live', async () => {
    const twig = branchDetailSchema.parse(
      (await get('/v1/branches/black-sea-shipping')).body,
    );
    expect(twig.status).toBe('merged');
    const last = nodeDetailSchema.parse((await get(`/v1/nodes/${twig.headNodeId}`)).body);
    expect(last.isHead).toBe(false);
    expect(last.outgoing.map((o) => o.toBranch.slug)).toEqual(['russia-ukraine-war']);
  });

  it('pages through a branch', async () => {
    const first = branchDetailSchema.parse(
      (await get('/v1/branches/russia-ukraine-war?limit=2')).body,
    );
    expect(first.nodes.map((n) => n.seq)).toEqual([5, 4]);
    expect(first.nextBefore).toBe(4);

    const second = branchDetailSchema.parse(
      (await get('/v1/branches/russia-ukraine-war?limit=2&before=4')).body,
    );
    expect(second.nodes.map((n) => n.seq)).toEqual([3, 2]);
  });

  it('lists a tag’s storylines in each sort order', async () => {
    const slugs = async (sort: string) =>
      tagBranchesSchema
        .parse((await get(`/v1/tags/geopolitics/branches?sort=${sort}`)).body)
        .items.map((b) => b.slug);

    expect((await slugs('watchers'))[0]).toBe('russia-ukraine-war');
    expect((await slugs('activity'))[0]).toBe('ai-race');
    expect((await slugs('entries'))[0]).toBe('russia-ukraine-war');

    const war = tagBranchesSchema.parse((await get('/v1/tags/war/branches')).body);
    expect(war.items.map((b) => b.slug).sort()).toEqual([
      'iran-war',
      'russia-ukraine-war',
    ]);
  });

  it('pages a tag listing without repeating or dropping storylines', async () => {
    const all: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : '';
      const page: TagBranches = tagBranchesSchema.parse(
        (await get(`/v1/tags/geopolitics/branches?sort=watchers&limit=2${query}`))
          .body,
      );
      all.push(...page.items.map((b) => b.slug));
      cursor = page.nextCursor;
    } while (cursor);

    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(5);
  });

  it('rejects malformed input and unknown resources', async () => {
    expect((await get('/v1/nodes/not-a-uuid')).status).toBe(400);
    expect((await get('/v1/tags/war/branches?sort=loudest')).status).toBe(400);
    expect((await get('/v1/tags/war/branches?cursor=garbage')).status).toBe(400);
    expect((await get('/v1/branches/no-such-branch')).status).toBe(404);
    expect(
      (await get('/v1/nodes/00000000-0000-4000-8000-000000000000')).status,
    ).toBe(404);
  });
});
