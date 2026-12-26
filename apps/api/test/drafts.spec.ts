import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchDetailSchema,
  nodeDetailSchema,
  tagBranchesSchema,
  treeSnapshotSchema,
} from '@yggdrasil/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { loadDrafts } from '../src/db/drafts.js';

/**
 * Runs against the AI-drafted storylines under `apps/api/content`, so a draft
 * that cannot be loaded or served fails here and not in front of a reader.
 */
describe('drafted content', () => {
  const drafts = loadDrafts();
  let app: NestFastifyApplication;

  const get = async (url: string) => {
    const response = await app.inject({ method: 'GET', url });
    return { status: response.statusCode, body: response.json() };
  };

  beforeAll(async () => {
    const previous = process.env.CONTENT_SET;
    process.env.CONTENT_SET = 'drafts';
    try {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication<NestFastifyApplication>(
        new FastifyAdapter(),
      );
      configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
    } finally {
      process.env.CONTENT_SET = previous;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('has drafts to load', () => {
    expect(drafts?.branches.length).toBeGreaterThan(0);
  });

  it('serves every drafted storyline on its realm’s tree, marked as AI-drafted or reviewed', async () => {
    const now = treeSnapshotSchema.parse((await get('/v1/tree')).body);
    expect(now.realm).toBeNull();
    // Every drafted storyline lives in a realm, and the realms' trees between them show all of them.
    expect(now.realms.reduce((sum, realm) => sum + realm.branchCount, 0)).toBe(
      drafts!.branches.length,
    );

    const onRealmTrees: string[] = [];
    for (const realm of now.realms) {
      const tree = treeSnapshotSchema.parse((await get(`/v1/realms/${realm.slug}/tree`)).body);
      expect(tree.realm).toBe(realm.slug);
      expect(tree.branches).toHaveLength(realm.branchCount);
      expect(tree.branches.every((b) => b.realm === realm.slug)).toBe(true);
      expect(tree.provenance.length).toBeGreaterThan(0);
      expect(tree.provenance.every((p) => p === 'ai_draft' || p === 'reviewed')).toBe(true);
      // Drafted storylines all rise from the trunk; none is a twig.
      expect(tree.branches.every((b) => b.attachToNodeId === null)).toBe(true);

      const nodeIds = new Set(tree.branches.flatMap((b) => b.nodes.map((n) => n.id)));
      // Every link drawn joins two nodes that are on the tree, and every
      // link that leaves the realm is marked on a node that is.
      for (const influence of tree.influences) {
        expect(nodeIds.has(influence.fromNodeId)).toBe(true);
        expect(nodeIds.has(influence.toNodeId)).toBe(true);
      }
      for (const crossing of tree.crossings) {
        expect(nodeIds.has(crossing.nodeId)).toBe(true);
        expect(crossing.realm).not.toBe(realm.slug);
      }
      // A link that leaves the tree starts on it and ends in another realm, off it.
      for (const link of tree.crossLinks) {
        expect(nodeIds.has(link.nodeId)).toBe(true);
        expect(nodeIds.has(link.node.id)).toBe(false);
        expect(link.realm).not.toBe(realm.slug);
        expect(link.branch.realm).toBe(link.realm);
      }
      // A root tells storylines apart, so none is carried by all of a realm big enough to compare.
      for (const tag of tree.tags) {
        const carriers = tree.branches.filter((b) => b.tags.includes(tag.slug));
        expect(carriers.length).toBeGreaterThan(0);
        if (tree.branches.length >= 3) expect(carriers.length).toBeLessThan(tree.branches.length);
      }
      onRealmTrees.push(...tree.branches.map((b) => b.slug));
    }
    expect(onRealmTrees.sort()).toEqual(drafts!.branches.map((b) => b.slug).sort());
  });

  it('shows the most recently active storylines of every realm on the Now tree', async () => {
    const now = treeSnapshotSchema.parse((await get('/v1/tree')).body);
    const byActivity = drafts!.branches
      .map((b) => ({ slug: b.slug, on: b.lastActivityOn! }))
      .sort((a, b) => (a.on < b.on ? 1 : -1));
    expect(now.branches.length).toBe(Math.min(12, drafts!.branches.length));
    // Whatever is left off is no more recent than anything shown.
    const shown = new Set(now.branches.map((b) => b.slug));
    const oldestShown = byActivity.filter((b) => shown.has(b.slug)).at(-1)!.on;
    for (const b of byActivity.filter((b) => !shown.has(b.slug))) {
      expect(b.on <= oldestShown).toBe(true);
    }
    expect(new Set(now.branches.map((b) => b.realm)).size).toBeGreaterThan(1);
  });

  it('gives every point a source and invents no engagement', async () => {
    for (const draft of drafts!.branches) {
      const branch = branchDetailSchema.parse(
        (await get(`/v1/branches/${draft.slug}`)).body,
      );
      expect(branch.nodes).toHaveLength(draft.nodes.length);
      expect(branch.watcherCount).toBe(0);

      for (const summary of branch.nodes) {
        const node = nodeDetailSchema.parse((await get(`/v1/nodes/${summary.id}`)).body);
        // Reviewed only where a person signed the node off and it has not changed since.
        expect(node.provenance).toBe(draft.nodes[summary.seq - 1].provenance ?? 'ai_draft');
        expect(node.points.length).toBeGreaterThanOrEqual(3);
        expect(node.points.every((point) => point.sourceUrl)).toBe(true);
        expect(node.upvotes).toBe(0);
        expect(node.questions).toHaveLength(0);
      }
    }
  });

  it('calls a newest node live only while its storyline is still running', async () => {
    for (const draft of drafts!.branches) {
      const branch = branchDetailSchema.parse(
        (await get(`/v1/branches/${draft.slug}`)).body,
      );
      const head = nodeDetailSchema.parse((await get(`/v1/nodes/${branch.headNodeId}`)).body);
      expect(branch.status).toBe(draft.status);
      expect(head.isHead).toBe(draft.status === 'active');
      expect(head.newerNodeId).toBeNull();
    }
  });

  it('lists concluded storylines under their tags alongside running ones', async () => {
    const concluded = drafts!.branches.find((b) => b.status === 'concluded');
    if (!concluded) return;
    const tag = concluded.nodes[0].tags[0];
    const listing = tagBranchesSchema.parse(
      (await get(`/v1/tags/${tag}/branches?limit=50`)).body,
    );
    expect(listing.items.map((b) => b.slug)).toContain(concluded.slug);
    expect(listing.tag.branchCount).toBe(listing.items.length);
  });
});
