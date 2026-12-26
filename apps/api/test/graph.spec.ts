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

/** Runs against the demo graph, kept in memory. */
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

    // Each says when it began, for a replay of the tree: no later than the
    // oldest entry the tree carries, and earlier for one with a longer past.
    for (const branch of tree.branches) {
      const oldest = branch.nodes.map((n) => n.occurredOn).sort()[0];
      expect(branch.startedOn! <= oldest).toBe(true);
      if (branch.nodeCount === branch.nodes.length) expect(branch.startedOn).toBe(oldest);
    }
  });

  it('draws the Now tree from every realm, and from storylines that have none', async () => {
    const now = treeSnapshotSchema.parse((await get('/v1/tree')).body);
    expect(now.realm).toBeNull();
    expect(now.realms.map((r) => [r.slug, r.branchCount])).toEqual([
      ['war', 2],
      ['technology', 1],
      ['economy', 1],
    ]);
    const realmOf = new Map(now.branches.map((b) => [b.slug, b.realm]));
    expect(realmOf.get('iran-war')).toBe('war');
    expect(realmOf.get('energy-transition')).toBe('economy');
    // Stored before realms existed: on no realm's tree, but still on this one.
    expect(realmOf.get('pandemic-preparedness')).toBeNull();
    // Both ends of every link between realms are on this tree, so none is left to mark,
    // and none leaves it for another tree.
    expect(now.crossings).toEqual([]);
    expect(now.crossLinks).toEqual([]);
  });

  it('draws a realm’s tree from its own storylines and marks links that leave it', async () => {
    const war = treeSnapshotSchema.parse((await get('/v1/realms/war/tree')).body);
    expect(war.realm).toBe('war');
    expect(war.branches.filter((b) => b.status !== 'merged').map((b) => b.slug).sort()).toEqual([
      'iran-war',
      'russia-ukraine-war',
    ]);
    // The thread that merged into a war storyline hangs off it here too.
    expect(war.branches.map((b) => b.slug)).toContain('black-sea-shipping');

    // Only links whose two ends are on the tree are drawn.
    const nodeIds = new Set(war.branches.flatMap((b) => b.nodes.map((n) => n.id)));
    expect(war.influences.length).toBeGreaterThan(0);
    for (const influence of war.influences) {
      expect(nodeIds.has(influence.fromNodeId)).toBe(true);
      expect(nodeIds.has(influence.toNodeId)).toBe(true);
    }

    // Three war nodes feed the energy transition, which lives in Economy.
    const russia = branchDetailSchema.parse((await get('/v1/branches/russia-ukraine-war')).body);
    const iran = branchDetailSchema.parse((await get('/v1/branches/iran-war')).body);
    const seq = (branch: typeof russia, n: number) => branch.nodes.find((node) => node.seq === n)!.id;
    expect(war.crossings.map((c) => c.realm)).toEqual(['economy', 'economy', 'economy']);
    expect(war.crossings.map((c) => c.nodeId).sort()).toEqual(
      [seq(russia, 2), seq(russia, 4), seq(iran, 2)].sort(),
    );

    // Seen from the other side, the same links arrive from War.
    const economy = treeSnapshotSchema.parse((await get('/v1/realms/economy/tree')).body);
    expect(economy.branches.map((b) => b.slug)).toEqual(['energy-transition']);
    expect(economy.influences).toEqual([]);
    expect(economy.crossings.map((c) => c.realm)).toEqual(['war', 'war']);
  });

  it('names the events at the far ends of the links that leave a realm’s tree', async () => {
    const war = treeSnapshotSchema.parse((await get('/v1/realms/war/tree')).body);
    const [russia, iran, energy] = await Promise.all(
      ['russia-ukraine-war', 'iran-war', 'energy-transition'].map(async (slug) =>
        branchDetailSchema.parse((await get(`/v1/branches/${slug}`)).body),
      ),
    );
    const seq = (branch: typeof russia, n: number) => branch.nodes.find((node) => node.seq === n)!;
    const ends = (tree: typeof war) =>
      tree.crossLinks.map((link) => [link.nodeId, link.direction, link.realm, link.node.id]);

    // Three war nodes fed the energy transition. The strongest link comes first.
    expect(ends(war)[0]).toEqual([seq(russia, 2).id, 'out', 'economy', seq(energy, 2).id]);
    expect(ends(war).slice(1).sort()).toEqual(
      [
        [seq(iran, 2).id, 'out', 'economy', seq(energy, 3).id],
        [seq(russia, 4).id, 'out', 'economy', seq(energy, 3).id],
      ].sort(),
    );
    // Each says enough about its far end to draw it, name it and open it.
    const [strongest] = war.crossLinks;
    expect(strongest.weight).toBe(0.5);
    expect(strongest.summary.length).toBeGreaterThan(0);
    expect(strongest.branch).toMatchObject({ slug: 'energy-transition', realm: 'economy' });
    // The same summary its own storyline lists it by, the count of its outlets included.
    expect(strongest.node).toEqual(seq(energy, 2));
    expect(strongest.node).toMatchObject({ seq: 2, headline: seq(energy, 2).headline });
    // Nothing at a far end is on the tree itself, and every near end is.
    const onTree = new Set(war.branches.flatMap((b) => b.nodes.map((n) => n.id)));
    for (const link of war.crossLinks) {
      expect(onTree.has(link.nodeId)).toBe(true);
      expect(onTree.has(link.node.id)).toBe(false);
      expect(war.branches.some((b) => b.slug === link.branch.slug)).toBe(false);
    }

    // Seen from the other side, the same three links arrive from War.
    const economy = treeSnapshotSchema.parse((await get('/v1/realms/economy/tree')).body);
    expect(economy.crossLinks.map((link) => link.id).sort()).toEqual(
      war.crossLinks.map((link) => link.id).sort(),
    );
    expect(ends(economy).sort()).toEqual(
      [
        [seq(energy, 2).id, 'in', 'war', seq(russia, 2).id],
        [seq(energy, 3).id, 'in', 'war', seq(iran, 2).id],
        [seq(energy, 3).id, 'in', 'war', seq(russia, 4).id],
      ].sort(),
    );
  });

  it('gives a realm’s tree the tags of its own storylines as roots', async () => {
    const war = treeSnapshotSchema.parse((await get('/v1/realms/war/tree')).body);
    const roots = war.tags.map((t) => t.slug);
    expect(roots).toContain('war');
    expect(roots).not.toContain('ai');
    expect(roots).not.toContain('climate');
    // A root reports how many storylines carry the tag anywhere, as its page lists them all.
    const energy = war.tags.find((t) => t.slug === 'energy')!;
    const listed = tagBranchesSchema.parse((await get('/v1/tags/energy/branches')).body);
    expect(energy.branchCount).toBe(listed.tag.branchCount);
    expect(listed.items.some((b) => b.realm !== 'war')).toBe(true);
  });

  it('says which realm a storyline lives in wherever it is named', async () => {
    const energy = branchDetailSchema.parse((await get('/v1/branches/energy-transition')).body);
    expect(energy.realm).toBe('economy');
    const fed = nodeDetailSchema.parse(
      (await get(`/v1/nodes/${energy.nodes.find((n) => n.seq === 2)!.id}`)).body,
    );
    expect(fed.branch.realm).toBe('economy');
    expect(fed.incoming.map((i) => i.fromBranch.realm)).toEqual(['war']);
  });

  it('lists a realm’s storylines first under a tag when asked from that realm', async () => {
    const slugs = async (query: string) =>
      tagBranchesSchema
        .parse((await get(`/v1/tags/geopolitics/branches?sort=watchers${query}`)).body)
        .items.map((b) => b.slug);

    const plain = await slugs('');
    const fromTechnology = await slugs('&realm=technology');
    expect(plain[0]).toBe('russia-ukraine-war');
    expect(fromTechnology[0]).toBe('ai-race');
    // The rest follow in the order they had.
    expect(fromTechnology.slice(1)).toEqual(plain.filter((slug) => slug !== 'ai-race'));

    // Paging holds across the boundary between the realm and the rest.
    const paged: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : '';
      const page: TagBranches = tagBranchesSchema.parse(
        (await get(`/v1/tags/geopolitics/branches?sort=watchers&realm=technology&limit=2${query}`)).body,
      );
      expect(page.realm).toBe('technology');
      paged.push(...page.items.map((b) => b.slug));
      cursor = page.nextCursor;
    } while (cursor);
    expect(paged).toEqual(fromTechnology);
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
    expect((await get('/v1/tags/war/branches?realm=atlantis')).status).toBe(400);
    expect((await get('/v1/realms/atlantis/tree')).status).toBe(400);
    expect((await get('/v1/branches/no-such-branch')).status).toBe(404);
    expect(
      (await get('/v1/nodes/00000000-0000-4000-8000-000000000000')).status,
    ).toBe(404);
  });
});
