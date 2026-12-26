import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchDetailSchema,
  meSchema,
  NODE_LIMITS,
  nodeDetailSchema,
  personalTreeSchema,
  personalTreeSummarySchema,
  sharedTreeListSchema,
  TREE_LIMITS,
  treeReadersSchema,
  treeSnapshotSchema,
  writtenEntrySavedSchema,
} from '@yggdrasil/shared';
import { AccountsService } from '../src/accounts/accounts.service.js';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { toContent } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';
import { MemoryReportStore, ReportStore } from '../src/moderation/report-store.js';
import { TreeStore } from '../src/trees/tree-store.js';

/** Anybody signs in with `token-<name>`; `token-new-<name>` has not confirmed their address. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name ? { uid: `uid-${name}`, emailVerified: !name.startsWith('new-') } : null;
  }
}

const content = toContent(demoGraph);
const rising = content.storylines.filter((storyline) => storyline.status !== 'merged');
const pinned = rising[0];
const publicEntry = pinned.nodes.at(-1)!;
const elsewhere = rising.find((s) => s.slug !== pinned.slug)!.nodes.at(-1)!;
const missing = '0193a5b0-0000-7000-8000-000000000000';

/** Runs against the demo graph, with everything kept in memory. */
describe('storylines a person writes', () => {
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
  const entry = (headline: string, occurredOn: string, more: object = {}) => ({
    headline,
    occurredOn,
    ...more,
  });
  const story = (title: string, first: object, more: object = {}) => ({
    title,
    color: '#5bd6a0',
    status: 'active',
    first,
    ...more,
  });
  const write = async (who: string, treeId: string, title: string, first: object) => {
    const saved = await call('POST', `/trees/${treeId}/storylines`, who, story(title, first));
    expect(saved.status).toBe(201);
    return writtenEntrySavedSchema.parse(saved.body);
  };
  const add = async (who: string, treeId: string, storylineId: string, body: object) => {
    const path = `/trees/${treeId}/storylines/${storylineId}/nodes`;
    const saved = await call('POST', path, who, body);
    expect(saved.status).toBe(201);
    return writtenEntrySavedSchema.parse(saved.body);
  };
  const scene = async (who: string, treeId: string) =>
    personalTreeSchema.parse((await call('GET', `/trees/${treeId}`, who)).body);
  const readEntry = async (who: string, treeId: string, nodeId: string) =>
    nodeDetailSchema.parse((await call('GET', `/trees/${treeId}/nodes/${nodeId}`, who)).body);
  const handleOf = async (who: string) => meSchema.parse((await call('GET', '', who)).body).handle;

  it('starts a storyline with its first entry, and draws it on the tree', async () => {
    const tree = await make('ada');
    const made = await call(
      'POST',
      `/trees/${tree.id}/storylines`,
      'ada',
      story(
        '  The harbour plan ',
        entry('  Council asks for bids ', '2026-03-04', {
          points: [
            { date: null, text: 'Heard at the meeting', sourceUrl: null },
            { date: '2026-03-05', text: 'In the paper', sourceUrl: 'https://example.org/bids' },
          ],
        }),
      ),
    );
    expect(made.status).toBe(201);
    expect(made.cacheControl).toBe('private, no-store');
    const saved = writtenEntrySavedSchema.parse(made.body);
    expect(saved.tree.written).toEqual([
      {
        id: saved.storylineId,
        title: 'The harbour plan',
        color: '#5bd6a0',
        status: 'active',
        nodeCount: 1,
      },
    ]);
    expect(saved.tree.readerCount).toBe(0);

    const { tree: drawn } = await scene('ada', tree.id);
    expect(drawn.provenance).toEqual(['personal']);
    expect(drawn.tags).toEqual([]);
    expect(drawn.branches).toHaveLength(1);
    expect(drawn.branches[0]).toMatchObject({
      id: saved.storylineId,
      slug: saved.storylineId,
      written: true,
      realm: null,
      attachToNodeId: null,
      headNodeId: saved.nodeId,
      nodes: [{ id: saved.nodeId, seq: 1, headline: 'Council asks for bids' }],
    });

    const read = await readEntry('ada', tree.id, saved.nodeId);
    expect(read.provenance).toBe('personal');
    expect(read.isHead).toBe(true);
    expect(read.points.map((point) => point.text)).toEqual(['Heard at the meeting', 'In the paper']);
    expect(read.points[0]).toMatchObject({ date: null, sourceUrl: null });
    expect(read.branch.title).toBe('The harbour plan');
  });

  it('runs entries in the order of their dates, whenever they were written', async () => {
    const tree = await make('order');
    const { storylineId, nodeId: middle } = await write('order', tree.id, 'Order', entry('Middle', '2026-05-01'));
    const { nodeId: newest } = await add('order', tree.id, storylineId, entry('Newest', '2026-06-01'));
    const { nodeId: oldest } = await add('order', tree.id, storylineId, entry('Oldest', '2026-04-01'));
    const { nodeId: sameDay } = await add('order', tree.id, storylineId, entry('Same day', '2026-05-01'));

    const read = async () =>
      branchDetailSchema.parse(
        (await call('GET', `/trees/${tree.id}/storylines/${storylineId}`, 'order')).body,
      );
    const branch = await read();
    expect(branch.nodes.map((node) => [node.seq, node.headline])).toEqual([
      [4, 'Newest'],
      [3, 'Same day'],
      [2, 'Middle'],
      [1, 'Oldest'],
    ]);
    expect(branch.headNodeId).toBe(newest);

    const between = await readEntry('order', tree.id, middle);
    expect([between.olderNodeId, between.newerNodeId]).toEqual([oldest, sameDay]);
    expect(between.isHead).toBe(false);

    // Moving an entry's date moves the entry.
    await call('PUT', `/trees/${tree.id}/nodes/${oldest}`, 'order', entry('No longer', '2026-07-01'));
    expect((await read()).nodes[0]).toMatchObject({ id: oldest, seq: 4, headline: 'No longer' });

    // A storyline that is over has no entry that is "now".
    await call('PATCH', `/trees/${tree.id}/storylines/${storylineId}`, 'order', { status: 'concluded' });
    expect((await readEntry('order', tree.id, oldest)).isHead).toBe(false);
  });

  it('changes a storyline’s title and colour, and nothing it was not asked to', async () => {
    const tree = await make('edit');
    const { storylineId } = await write('edit', tree.id, 'Before', entry('First', '2026-05-01'));
    const path = `/trees/${tree.id}/storylines/${storylineId}`;

    const changed = await call('PATCH', path, 'edit', { title: 'After' });
    expect(personalTreeSummarySchema.parse(changed.body).written[0]).toEqual({
      id: storylineId,
      title: 'After',
      color: '#5bd6a0',
      status: 'active',
      nodeCount: 1,
    });
    for (const body of [{}, { title: '' }, { color: '#123456' }, { status: 'merged' }]) {
      expect((await call('PATCH', path, 'edit', body)).status).toBe(400);
    }
    expect(
      (await call('PATCH', `/trees/${tree.id}/storylines/${missing}`, 'edit', { title: 'x' })).status,
    ).toBe(404);
  });

  it('redraws the tree when what is drawn changes, not when only words do', async () => {
    const tree = await make('redraw');
    const first = entry('First', '2026-05-01');
    const { nodeId } = await write('redraw', tree.id, 'Redraw', first);
    const before = (await scene('redraw', tree.id)).updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));

    const points = [{ date: null, text: 'More to say', sourceUrl: null }];
    const path = `/trees/${tree.id}/nodes/${nodeId}`;
    expect((await call('PUT', path, 'redraw', { ...first, points })).status).toBe(200);
    expect((await scene('redraw', tree.id)).updatedAt).toBe(before);
    expect((await readEntry('redraw', tree.id, nodeId)).points[0].text).toBe('More to say');

    expect((await call('PUT', path, 'redraw', { ...first, headline: 'Renamed' })).status).toBe(200);
    expect((await scene('redraw', tree.id)).updatedAt > before).toBe(true);
    // What was sent replaces the whole entry.
    expect((await readEntry('redraw', tree.id, nodeId)).points).toEqual([]);
  });

  it('draws what led to an entry, one way, from public storylines and its own', async () => {
    const tree = await make('links');
    await call('PUT', `/trees/${tree.id}/branches/${pinned.slug}`, 'links');
    const cause = await write('links', tree.id, 'Cause', entry('It began', '2026-01-02'));
    const effect = await write(
      'links',
      tree.id,
      'Effect',
      entry('It followed', '2026-12-20', {
        causes: [
          { nodeId: publicEntry.id, note: 'This set it off' },
          { nodeId: cause.nodeId, note: '' },
          { nodeId: elsewhere.id, note: 'From a storyline that is not on the tree' },
        ],
      }),
    );

    const { tree: drawn } = await scene('links', tree.id);
    const into = drawn.influences.filter((link) => link.toNodeId === effect.nodeId);
    expect(into.map((link) => link.fromNodeId).sort()).toEqual([publicEntry.id, cause.nodeId].sort());
    // Notes are read with the entry. The scene is told only where the links go.
    expect(into.every((link) => link.summary === '')).toBe(true);
    const mark = drawn.crossings.filter((crossing) => crossing.nodeId === effect.nodeId);
    expect(mark).toHaveLength(1);
    // The cause that is not on the tree is linked to where it lives: its realm's tree.
    expect(
      drawn.crossLinks
        .filter((link) => link.nodeId === effect.nodeId)
        .map((link) => [link.direction, link.node.id, link.realm, link.summary]),
    ).toEqual([['in', elsewhere.id, mark[0].realm, '']]);

    const read = await readEntry('links', tree.id, effect.nodeId);
    expect(read.incoming.map((link) => [link.fromNode.id, link.summary])).toEqual([
      [publicEntry.id, 'This set it off'],
      [cause.nodeId, ''],
      [elsewhere.id, 'From a storyline that is not on the tree'],
    ]);
    expect(read.incoming.map((link) => link.fromBranch.written)).toEqual([false, true, false]);
    const from = await readEntry('links', tree.id, cause.nodeId);
    expect(from.outgoing.map((link) => link.toNode.id)).toEqual([effect.nodeId]);

    // Nothing public knows about any of this.
    const publicRead = await app.inject({ method: 'GET', url: `/v1/nodes/${publicEntry.id}` });
    expect(publicRead.statusCode).toBe(200);
    expect(publicRead.body).not.toContain(effect.nodeId);
    const publicTree = treeSnapshotSchema.parse((await app.inject({ url: '/v1/tree' })).json());
    expect(JSON.stringify(publicTree)).not.toContain(effect.nodeId);
    expect(publicTree.branches.every((branch) => !branch.written)).toBe(true);
    expect((await app.inject({ url: `/v1/nodes/${effect.nodeId}` })).statusCode).toBe(404);

    // Deleting the cause takes the link with it.
    await call('DELETE', `/trees/${tree.id}/storylines/${cause.storylineId}`, 'links');
    const left = await readEntry('links', tree.id, effect.nodeId);
    expect(left.incoming.map((link) => link.fromNode.id)).toEqual([publicEntry.id, elsewhere.id]);
  });

  it('refuses causes that make no sense', async () => {
    const tree = await make('causes');
    const early = await write('causes', tree.id, 'Early', entry('Early', '2026-02-01'));
    const late = await write('causes', tree.id, 'Late', entry('Late', '2026-08-01'));
    const post = (storylineId: string, causes: string[]) =>
      call(
        'POST',
        `/trees/${tree.id}/storylines/${storylineId}/nodes`,
        'causes',
        entry('New', '2026-03-01', { causes: causes.map((nodeId) => ({ nodeId, note: '' })) }),
      );

    const same = await post(early.storylineId, [early.nodeId]);
    expect([same.status, same.body.message]).toEqual([422, expect.stringMatching(/own storyline/)]);
    const after = await post(early.storylineId, [late.nodeId]);
    expect([after.status, after.body.message]).toEqual([422, expect.stringMatching(/after this entry/)]);
    const gone = await post(early.storylineId, [missing]);
    expect([gone.status, gone.body.message]).toEqual([422, expect.stringMatching(/no longer exists/)]);
    expect((await post(late.storylineId, [early.nodeId, early.nodeId])).status).toBe(400);

    // Nor can an entry be moved past one it led to.
    expect((await post(late.storylineId, [early.nodeId])).status).toBe(201);
    const moved = await call(
      'PUT',
      `/trees/${tree.id}/nodes/${early.nodeId}`,
      'causes',
      entry('Early', '2026-03-02'),
    );
    expect([moved.status, moved.body.message]).toEqual([422, expect.stringMatching(/cannot be dated after/)]);
  });

  it('never leaves a storyline empty', async () => {
    const tree = await make('empty');
    const { storylineId, nodeId } = await write('empty', tree.id, 'Short', entry('Only', '2026-05-01'));
    const refused = await call('DELETE', `/trees/${tree.id}/nodes/${nodeId}`, 'empty');
    expect([refused.status, refused.body.message]).toEqual([422, expect.stringMatching(/only entry/)]);

    const second = await add('empty', tree.id, storylineId, entry('Second', '2026-05-02'));
    expect((await call('DELETE', `/trees/${tree.id}/nodes/${nodeId}`, 'empty')).status).toBe(200);
    expect((await call('GET', `/trees/${tree.id}/nodes/${nodeId}`, 'empty')).status).toBe(404);

    const cleared = await call('DELETE', `/trees/${tree.id}/storylines/${storylineId}`, 'empty');
    expect(personalTreeSummarySchema.parse(cleared.body).written).toEqual([]);
    expect(await app.get(TreeStore).findNodeText(tree.id, second.nodeId)).toBeNull();
    expect((await call('DELETE', `/trees/${tree.id}/storylines/${storylineId}`, 'empty')).status).toBe(404);
  });

  it('refuses entries that are not filled in, or hold too much', async () => {
    const tree = await make('checks');
    const point = { date: null, text: 'A point', sourceUrl: null };
    const wrong = [
      entry('', '2026-05-01'),
      entry('x'.repeat(NODE_LIMITS.headlineChars + 1), '2026-05-01'),
      entry('No such day', '2026-02-30'),
      entry('Ends before it begins', '2026-05-02', { occurredUntil: '2026-05-01' }),
      entry('Too many points', '2026-05-01', {
        points: Array.from({ length: NODE_LIMITS.points + 1 }, () => point),
      }),
      entry('Not a link', '2026-05-01', { points: [{ ...point, sourceUrl: 'javascript:alert(1)' }] }),
      entry('Too many causes', '2026-05-01', {
        causes: Array.from({ length: TREE_LIMITS.causes + 1 }, (_, i) => ({
          nodeId: `0193a5b0-0000-7000-8000-00000000000${i}`,
          note: '',
        })),
      }),
    ];
    for (const first of wrong) {
      const refused = await call('POST', `/trees/${tree.id}/storylines`, 'checks', story('Wrong', first));
      expect(refused.status, first.headline).toBe(400);
    }
    expect((await scene('checks', tree.id)).written).toEqual([]);
  });

  it('counts written storylines and pinned ones against one limit, and entries against another', async () => {
    const tree = await make('limits');
    const { storylineId } = await write('limits', tree.id, 'Full', entry('First', '2026-05-01'));
    const store = app.get(TreeStore);
    await store.update(tree.id, (stored) => {
      const [storyline] = stored.storylines;
      const copies = (count: number) =>
        Array.from({ length: count }, () => ({ ...storyline.nodes[0], id: crypto.randomUUID() }));
      return {
        ...stored,
        storylines: Array.from({ length: TREE_LIMITS.branches - 1 }, (_, i) =>
          i === 0
            ? { ...storyline, nodes: copies(TREE_LIMITS.nodes) }
            : { ...storyline, id: crypto.randomUUID(), nodes: copies(1) },
        ),
      };
    });

    const entryTooMany = await call(
      'POST',
      `/trees/${tree.id}/storylines/${storylineId}/nodes`,
      'limits',
      entry('One too many', '2026-05-02'),
    );
    expect([entryTooMany.status, entryTooMany.body.message]).toEqual([
      422,
      expect.stringMatching(/holds 30 entries/),
    ]);

    // One place left: a pin takes it, and then neither a pin nor a storyline fits.
    expect((await call('PUT', `/trees/${tree.id}/branches/${pinned.slug}`, 'limits')).status).toBe(200);
    const pin = await call('PUT', `/trees/${tree.id}/branches/${rising[1].slug}`, 'limits');
    const wrote = await call(
      'POST',
      `/trees/${tree.id}/storylines`,
      'limits',
      story('One too many', entry('First', '2026-05-01')),
    );
    for (const refused of [pin, wrote]) {
      expect(refused.status).toBe(422);
      expect(refused.body.message).toMatch(/This tree is full/);
    }
    // The scene draws the newest entries of a long storyline, and says how many there are.
    const [long] = (await scene('limits', tree.id)).tree.branches.filter((b) => b.id === storylineId);
    expect(long.nodeCount).toBe(TREE_LIMITS.nodes);
    expect(long.nodes.length).toBeLessThan(TREE_LIMITS.nodes);
  });

  describe('sharing a tree', () => {
    it('lets the person it is shared with read it, and change nothing', async () => {
      const tree = await make('owner', 'For Bea');
      const { storylineId, nodeId } = await write('owner', tree.id, 'Shared', entry('First', '2026-05-01'));
      const [owner, bea] = [await handleOf('owner'), await handleOf('bea')];
      expect((await call('GET', `/trees/${tree.id}`, 'bea')).status).toBe(404);

      const shared = await call('PUT', `/trees/${tree.id}/readers/${bea}`, 'owner');
      expect(shared.status).toBe(200);
      expect(treeReadersSchema.parse(shared.body).items).toEqual([{ handle: bea }]);
      // Sharing again changes nothing.
      const again = await call('PUT', `/trees/${tree.id}/readers/${bea}`, 'owner');
      expect(treeReadersSchema.parse(again.body).items).toEqual([{ handle: bea }]);
      expect((await scene('owner', tree.id)).readerCount).toBe(1);

      const listed = await call('GET', '/shared-trees', 'bea');
      expect(listed.cacheControl).toBe('private, no-store');
      expect(sharedTreeListSchema.parse(listed.body).items).toEqual([
        expect.objectContaining({ id: tree.id, title: 'For Bea', ownerHandle: owner, storylineCount: 1 }),
      ]);
      const read = await scene('bea', tree.id);
      expect(read.tree.personal?.sharedBy).toBe(owner);
      // How many others read it is not said.
      expect(read.readerCount).toBeNull();
      expect((await scene('owner', tree.id)).tree.personal?.sharedBy).toBeNull();
      expect((await readEntry('bea', tree.id, nodeId)).headline).toBe('First');
      expect((await call('GET', `/trees/${tree.id}/storylines/${storylineId}`, 'bea')).status).toBe(200);
      // It is not one of Bea's own trees.
      expect((await call('GET', '/trees', 'bea')).body.items).toEqual([]);

      const body = entry('Changed', '2026-05-01');
      const attempts = [
        await call('PATCH', `/trees/${tree.id}`, 'bea', { title: 'Taken over' }),
        await call('DELETE', `/trees/${tree.id}`, 'bea'),
        await call('PUT', `/trees/${tree.id}/branches/${pinned.slug}`, 'bea'),
        await call('POST', `/trees/${tree.id}/storylines`, 'bea', story('Mine now', body)),
        await call('PATCH', `/trees/${tree.id}/storylines/${storylineId}`, 'bea', { title: 'x' }),
        await call('DELETE', `/trees/${tree.id}/storylines/${storylineId}`, 'bea'),
        await call('POST', `/trees/${tree.id}/storylines/${storylineId}/nodes`, 'bea', body),
        await call('PUT', `/trees/${tree.id}/nodes/${nodeId}`, 'bea', body),
        await call('DELETE', `/trees/${tree.id}/nodes/${nodeId}`, 'bea'),
        await call('GET', `/trees/${tree.id}/readers`, 'bea'),
        await call('PUT', `/trees/${tree.id}/readers/${owner}`, 'bea'),
        await call('DELETE', `/trees/${tree.id}/readers/${bea}`, 'bea'),
      ];
      for (const attempt of attempts) {
        expect([attempt.status, attempt.body.message]).toEqual([404, 'No such tree']);
      }
    });

    it('answers a stranger exactly as if the tree did not exist', async () => {
      const [tree] = (await call('GET', '/trees', 'owner')).body.items;
      const stored = (await app.get(TreeStore).find(tree.id))!.storylines[0];
      for (const id of [tree.id, missing]) {
        for (const [method, path, body] of [
          ['GET', `/trees/${id}`],
          ['GET', `/trees/${id}/storylines/${stored.id}`],
          ['GET', `/trees/${id}/nodes/${stored.nodes[0].id}`],
          ['GET', `/trees/${id}/readers`],
          ['DELETE', `/shared-trees/${id}`],
          ['POST', `/shared-trees/${id}/report`, { reason: 'Let me in' }],
        ] as const) {
          const answer = await call(method, path, 'stranger', body);
          expect([answer.status, answer.body.message], path).toEqual([404, 'No such tree']);
          expect((await call(method, path, undefined, body)).status).toBe(401);
        }
      }
    });

    it('stops when the owner takes a person off, and when a person leaves', async () => {
      const tree = await make('stop');
      const [cy, dee] = [await handleOf('cy'), await handleOf('dee')];
      await call('PUT', `/trees/${tree.id}/readers/${cy}`, 'stop');
      const both = await call('PUT', `/trees/${tree.id}/readers/${dee}`, 'stop');
      expect(treeReadersSchema.parse(both.body).items).toEqual([{ handle: cy }, { handle: dee }]);

      const off = await call('DELETE', `/trees/${tree.id}/readers/${cy}`, 'stop');
      expect(treeReadersSchema.parse(off.body).items).toEqual([{ handle: dee }]);
      expect((await call('DELETE', `/trees/${tree.id}/readers/${cy}`, 'stop')).status).toBe(200);
      expect((await call('GET', `/trees/${tree.id}`, 'cy')).status).toBe(404);
      expect((await call('GET', '/shared-trees', 'cy')).body.items).toEqual([]);

      expect((await call('DELETE', `/shared-trees/${tree.id}`, 'dee')).status).toBe(204);
      expect((await call('GET', `/trees/${tree.id}`, 'dee')).status).toBe(404);
      expect((await call('GET', `/trees/${tree.id}/readers`, 'stop')).body.items).toEqual([]);
    });

    it('follows a person through a change of handle', async () => {
      const tree = await make('follow');
      const old = await handleOf('eve');
      await call('PUT', `/trees/${tree.id}/readers/${old}`, 'follow');
      expect((await call('PATCH', '', 'eve', { handle: 'eve_renamed' })).status).toBe(200);
      const readers = await call('GET', `/trees/${tree.id}/readers`, 'follow');
      expect(readers.body.items).toEqual([{ handle: 'eve_renamed' }]);
      expect((await call('GET', `/trees/${tree.id}`, 'eve')).status).toBe(200);
      // The old handle leads to nobody now.
      expect((await call('PUT', `/trees/${tree.id}/readers/${old}`, 'follow')).status).toBe(404);
    });

    it('shares only with somebody who is there, who is not oneself, and once the address is confirmed', async () => {
      const tree = await make('rules');
      const nobody = await call('PUT', `/trees/${tree.id}/readers/nobody_here`, 'rules');
      expect([nobody.status, nobody.body.message]).toEqual([404, 'Nobody goes by @nobody_here']);
      const self = await call('PUT', `/trees/${tree.id}/readers/${await handleOf('rules')}`, 'rules');
      expect([self.status, self.body.message]).toEqual([422, 'That is your own handle']);
      expect((await call('PUT', `/trees/${tree.id}/readers/Not%20one`, 'rules')).status).toBe(400);

      const unsure = await make('new-fay');
      const refused = await call('PUT', `/trees/${unsure.id}/readers/${await handleOf('bea')}`, 'new-fay');
      expect([refused.status, refused.body.message]).toEqual([
        403,
        'Confirm your email address before sharing a tree',
      ]);
    });

    it(`shares a tree with ${TREE_LIMITS.readers} people and no more`, async () => {
      const tree = await make('crowd');
      const accounts = app.get(AccountsService);
      const ids: string[] = [];
      for (let i = 0; i < TREE_LIMITS.readers; i++) {
        ids.push((await accounts.forIdentity({ uid: `crowd-${i}`, emailVerified: true }))!.id);
      }
      await app.get(TreeStore).update(tree.id, (stored) => ({ ...stored, readerIds: ids }));
      const refused = await call('PUT', `/trees/${tree.id}/readers/${await handleOf('bea')}`, 'crowd');
      expect([refused.status, refused.body.message]).toEqual([422, expect.stringMatching(/20 people/)]);
      const all = await call('GET', `/trees/${tree.id}/readers`, 'crowd');
      expect(treeReadersSchema.parse(all.body).items).toHaveLength(TREE_LIMITS.readers);
    });

    it('keeps what a reader reports, once per tree', async () => {
      const tree = await make('reported', 'Reported tree');
      await call('PUT', `/trees/${tree.id}/readers/${await handleOf('gil')}`, 'reported');
      expect((await call('POST', `/shared-trees/${tree.id}/report`, 'gil', { reason: ' ' })).status).toBe(400);
      for (const reason of ['Something', 'It names a private person']) {
        expect((await call('POST', `/shared-trees/${tree.id}/report`, 'gil', { reason })).status).toBe(204);
      }
      const store = app.get<MemoryReportStore>(ReportStore);
      const kept = [...store.reports.values()].filter((report) => report.subjectId === tree.id);
      expect(kept).toHaveLength(1);
      expect(kept[0]).toMatchObject({
        kind: 'shared_tree',
        title: 'Reported tree',
        reason: 'It names a private person',
        status: 'open',
      });
      // The owner cannot report their own tree: nobody shared it with them.
      expect(
        (await call('POST', `/shared-trees/${tree.id}/report`, 'reported', { reason: 'Mine' })).status,
      ).toBe(404);
    });
  });
});
