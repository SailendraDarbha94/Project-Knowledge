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

  it('serves every drafted storyline on the tree, marked as AI-drafted or reviewed', async () => {
    const tree = treeSnapshotSchema.parse((await get('/v1/tree')).body);
    expect(tree.provenance.length).toBeGreaterThan(0);
    expect(tree.provenance.every((p) => p === 'ai_draft' || p === 'reviewed')).toBe(true);
    expect(tree.branches.map((b) => b.slug).sort()).toEqual(
      drafts!.branches.map((b) => b.slug).sort(),
    );
    // Drafted storylines all rise from the trunk; none is a twig.
    expect(tree.branches.every((b) => b.attachToNodeId === null)).toBe(true);

    // Every drafted link joins two nodes that are on the tree.
    const nodeIds = new Set(tree.branches.flatMap((b) => b.nodes.map((n) => n.id)));
    for (const influence of tree.influences) {
      expect(nodeIds.has(influence.fromNodeId)).toBe(true);
      expect(nodeIds.has(influence.toNodeId)).toBe(true);
    }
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
