import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  OUTLET_KINDS,
  agreeingOutlets,
  branchDetailSchema,
  citationsOf,
  draftNodeFingerprint,
  nodeDetailSchema,
  outletCountOf,
  outletOf,
  outletsLabel,
  siteOf,
  sourcingOf,
  sourcingSummary,
  storylineDraftSchema,
  treeSnapshotSchema,
} from '@yggdrasil/shared';
import { randomBytes, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MemoryContentStore, type ContentStore } from '../src/db/content-store.js';
import { toContent, type Content } from '../src/db/content.js';
import { loadDrafts } from '../src/db/drafts.js';
import { FirestoreContentStore } from '../src/db/firestore-content-store.js';
import { demoGraph } from '../src/db/seed-data.js';

const CONTENT = fileURLToPath(new URL('../content', import.meta.url));

const point = (sourceUrl: string | null, ...otherSourceUrls: string[]) => ({
  sourceUrl,
  ...(otherSourceUrls.length > 0 && { otherSourceUrls }),
});

describe('who published a page', () => {
  it('reads the site out of an address', () => {
    expect(siteOf('https://www.reuters.com/world/some-story?x=1')).toBe('reuters.com');
    expect(siteOf('HTTPS://News.UN.org:443/en/story')).toBe('news.un.org');
    expect(siteOf('https://m.example.com')).toBe('example.com');
    expect(siteOf('ftp://example.com/file')).toBeNull();
    expect(siteOf('not an address')).toBeNull();
    expect(siteOf('https://localhost/x')).toBeNull();
  });

  it('names the outlets it knows, whichever of their sites a page is on', () => {
    expect(outletOf('https://www.aljazeera.com/economy/2026/5/29/x')).toEqual({
      id: 'aljazeera.com',
      name: 'Al Jazeera',
      kind: 'news',
    });
    // Four sites, one voice.
    const united = ['news.un.org', 'treaties.un.org', 'legal.un.org', 'research.un.org'].map(
      (site) => outletOf(`https://${site}/page`)!.id,
    );
    expect(new Set(united)).toEqual(new Set(['un.org']));
    expect(outletOf('https://about.fb.com/news/x')!.id).toBe(
      outletOf('https://investor.atmeta.com/y')!.id,
    );
    expect(outletOf('https://blog.google/x')).toMatchObject({ name: 'Google', kind: 'company' });
    expect(outletOf('https://en.wikipedia.org/wiki/AlexNet')).toMatchObject({
      name: 'Wikipedia',
      kind: 'wiki',
    });
  });

  it('lets the longer site win where two fit', () => {
    expect(outletOf('https://history.state.gov/milestones/x')!.kind).toBe('reference');
    expect(outletOf('https://www.state.gov/briefing')!.name).toBe('US State Department');
    expect(outletOf('https://edpb.europa.eu/news/x')!.name).toBe('European Data Protection Board');
    expect(outletOf('https://some-office.europa.eu/x')!.name).toBe('European Union');
    // A state broadcaster is a news organisation, though its address is a government's.
    expect(outletOf('https://newsonair.gov.in/x')!.kind).toBe('news');
  });

  it('still counts a site nobody has named, and reads what its address says', () => {
    expect(outletOf('https://www.smalltownpaper.example/story')).toEqual({
      id: 'smalltownpaper.example',
      name: 'smalltownpaper.example',
      kind: 'other',
    });
    expect(outletOf('https://www.mod.gov.ua/news')!.kind).toBe('official');
    expect(outletOf('https://www.cia.gov/x')!.kind).toBe('official');
    expect(outletOf('https://www.mofa.go.jp/x')!.kind).toBe('official');
    expect(outletOf('https://history.stanford.edu/x')!.kind).toBe('research');
    expect(outletOf('https://www.ox.ac.uk/x')!.kind).toBe('research');
    expect(outletOf('nothing')).toBeNull();
  });

  it('has words for every kind', () => {
    for (const label of Object.values(OUTLET_KINDS)) expect(label.length).toBeGreaterThan(3);
  });
});

describe('how many outlets say a point', () => {
  it('counts outlets, not pages', () => {
    const twoPagesOneVoice = point(
      'https://about.fb.com/news/2012/04/x',
      'https://investor.atmeta.com/y',
    );
    expect(citationsOf(twoPagesOneVoice)).toHaveLength(2);
    expect(agreeingOutlets(twoPagesOneVoice)).toBe(1);

    const three = point(
      'https://www.reuters.com/a',
      'https://apnews.com/b',
      'https://www.bbc.co.uk/news/c',
      // The same page again adds nothing.
      'https://apnews.com/b',
    );
    expect(citationsOf(three).map((citation) => citation.outlet.name)).toEqual([
      'Reuters',
      'AP News',
      'BBC',
    ]);
    expect(agreeingOutlets(three)).toBe(3);
    expect(agreeingOutlets(point(null))).toBe(0);
  });
});

describe('where an entry comes from', () => {
  it('lists the outlets, the one most points lean on first', () => {
    const sourcing = sourcingOf([
      point('https://www.cnbc.com/1'),
      point('https://www.iea.org/reports/a'),
      point('https://www.iea.org/reports/b', 'https://www.reuters.com/x'),
      point('https://www.iea.org/reports/a'),
    ]);
    expect(sourcing.outlets.map(({ name, points, pages }) => [name, points, pages.length])).toEqual([
      ['International Energy Agency', 3, 2],
      ['CNBC', 1, 1],
      ['Reuters', 1, 1],
    ]);
    expect(sourcing).toMatchObject({ points: 4, sourced: 4, agreed: 1, strength: 2, cautions: [] });
    expect(sourcingSummary(sourcing)).toBe(
      'Drawn from 3 outlets. More than one outlet says 1 of its 4 points.',
    );
    expect(outletCountOf([point('https://www.cnbc.com/1'), point('https://www.cnbc.com/2')])).toBe(1);
  });

  it('grows stronger with more outlets, in three steps', () => {
    const from = (...sites: string[]) => sourcingOf(sites.map((site) => point(`https://${site}/x`)));
    expect(from().strength).toBe(0);
    expect(from('a.example').strength).toBe(1);
    expect(from('a.example', 'b.example').strength).toBe(2);
    expect(from('a.example', 'b.example', 'c.example').strength).toBe(2);
    expect(from('a.example', 'b.example', 'c.example', 'd.example').strength).toBe(3);
    expect(outletsLabel(0)).toBe('No sources');
    expect(outletsLabel(1)).toBe('1 outlet');
    expect(outletsLabel(4)).toBe('4 outlets');
  });

  it('says what a reader should know before leaning on it', () => {
    expect(sourcingOf([]).cautions).toEqual([]);
    expect(sourcingOf([point(null), point(null)]).cautions).toEqual([
      'None of the points names a source.',
    ]);
    expect(sourcingOf([point('https://www.cnbc.com/1'), point(null)]).cautions).toEqual([
      '1 of 2 points names no source.',
      'Everything here comes from one outlet.',
    ]);
    expect(
      sourcingOf([point('https://en.wikipedia.org/wiki/A'), point('https://en.wikipedia.org/wiki/B')])
        .cautions,
    ).toEqual(['Everything here comes from Wikipedia, which anyone can edit.']);
    expect(
      sourcingOf([point('https://about.fb.com/a'), point('https://investor.atmeta.com/b')]).cautions,
    ).toEqual(['Everything here comes from one company’s own pages.']);
    expect(
      sourcingOf([point('https://about.fb.com/a'), point('https://www.apple.com/newsroom/b')]).cautions,
    ).toEqual(['Every outlet here is a company speaking for itself.']);
  });

  it('puts it in a sentence', () => {
    expect(sourcingSummary(sourcingOf([point(null)]))).toBe('No sources are named.');
    expect(sourcingSummary(sourcingOf([point('https://www.cnbc.com/1')]))).toBe('Drawn from 1 outlet.');
    expect(
      sourcingSummary(
        sourcingOf([
          point('https://www.cnbc.com/1', 'https://www.reuters.com/1'),
          point('https://www.cnbc.com/2', 'https://apnews.com/2'),
        ]),
      ),
    ).toBe('Drawn from 3 outlets. More than one outlet says each point.');
  });
});

describe('sources of the drafted storylines', () => {
  const files = readdirSync(join(CONTENT, 'storylines')).filter((name) => name.endsWith('.json'));
  const drafts = files.map((name) =>
    storylineDraftSchema.parse(JSON.parse(readFileSync(join(CONTENT, 'storylines', name), 'utf8'))),
  );
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  it('finds an outlet behind every source', () => {
    for (const draft of drafts) {
      for (const node of draft.nodes) {
        const sourcing = sourcingOf(node.points);
        expect(sourcing.sourced).toBe(node.points.length);
        expect(sourcing.outlets.length).toBeGreaterThan(0);
      }
    }
  });

  it('knows most of them by name', () => {
    const outlets = new Map(
      drafts
        .flatMap((draft) => draft.nodes.flatMap((node) => node.points))
        .flatMap(citationsOf)
        .map(({ outlet }) => [outlet.id, outlet]),
    );
    const unnamed = [...outlets.values()].filter((outlet) => outlet.name === outlet.id);
    // A site nobody has named still counts; it only reads less well.
    expect(unnamed.length / outlets.size).toBeLessThan(0.1);
  });

  it('carries a point’s other sources from the file to the entry', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ygg-sources-'));
    dirs.push(dir);
    cpSync(CONTENT, dir, { recursive: true });
    const path = join(dir, 'storylines', 'ai-race.json');
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    const before = draftNodeFingerprint(storylineDraftSchema.parse(raw).nodes[0]);
    raw.nodes[0].points[0].otherSourceUrls = ['https://www.reuters.com/technology/alexnet'];
    writeFileSync(path, JSON.stringify(raw));

    const storyline = toContent(loadDrafts(dir)!).storylines.find((s) => s.slug === 'ai-race')!;
    const [first, second] = storyline.nodes[0].points;
    expect(first.otherSourceUrls).toEqual(['https://www.reuters.com/technology/alexnet']);
    expect(agreeingOutlets(first)).toBe(2);
    // A point with one source is stored as it always was.
    expect(second).not.toHaveProperty('otherSourceUrls');

    // Another source is something a reviewer has to read too.
    expect(draftNodeFingerprint(storylineDraftSchema.parse(raw).nodes[0])).not.toBe(before);
  });

  it('refuses a draft that names something other than a web page as another source', () => {
    const raw = JSON.parse(readFileSync(join(CONTENT, 'storylines', 'ai-race.json'), 'utf8'));
    raw.nodes[0].points[0].otherSourceUrls = ['mailto:someone@example.com'];
    expect(storylineDraftSchema.safeParse(raw).success).toBe(false);
    raw.nodes[0].points[0].otherSourceUrls = [];
    expect(storylineDraftSchema.safeParse(raw).success).toBe(false);
  });
});

/** The Firestore half needs its emulator, so it runs only under `pnpm test:firestore`. */
describe('a point’s other sources, stored', () => {
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  const demo = toContent(demoGraph);
  const [storyline, ...others] = demo.storylines;
  const [node, ...laterNodes] = storyline.nodes;
  const [first, ...laterPoints] = node.points;
  const sourced = {
    ...first,
    sourceUrl: 'https://www.reuters.com/world/a',
    otherSourceUrls: ['https://apnews.com/b', 'https://www.bbc.co.uk/news/c'],
  };
  const content: Content = {
    ...demo,
    storylines: [
      { ...storyline, nodes: [{ ...node, points: [sourced, ...laterPoints] }, ...laterNodes] },
      ...others,
    ],
  };

  const expectKept = async (store: ContentStore) => {
    await store.replace(content);
    const loaded = await store.load();
    const points = loaded.content.storylines.find((s) => s.slug === storyline.slug)!.nodes[0].points;
    expect(points[0]).toEqual(sourced);
    // A point with one source gains no empty list on the way.
    expect(points.slice(1)).toEqual(laterPoints);
  };

  it('comes back from memory as it went in', () => expectKept(new MemoryContentStore(demo)));

  it.skipIf(!emulator)('comes back from Firestore as it went in', async () => {
    const app = initializeApp(
      { projectId: `demo-test-${randomBytes(6).toString('hex')}` },
      randomUUID(),
    );
    apps.push(app);
    await expectKept(new FirestoreContentStore(getFirestore(app)));
  });
});

/** Runs against the AI-drafted storylines, which name their sources; the demo graph names none. */
describe('sources over the API', () => {
  let app: NestFastifyApplication;

  const get = async (url: string) => {
    const response = await app.inject({ method: 'GET', url });
    return { status: response.statusCode, body: response.json() };
  };

  beforeAll(async () => {
    const previous = process.env.CONTENT_SET;
    process.env.CONTENT_SET = 'drafts';
    try {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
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

  it('tells a list how many outlets each entry draws on, as the entry itself shows', async () => {
    const branch = branchDetailSchema.parse((await get('/v1/branches/ai-race')).body);
    expect(branch.nodes.length).toBeGreaterThan(0);
    for (const summary of branch.nodes) {
      const node = nodeDetailSchema.parse((await get(`/v1/nodes/${summary.id}`)).body);
      expect(summary.outletCount).toBe(sourcingOf(node.points).outlets.length);
      expect(node.outletCount).toBe(summary.outletCount);
      expect(summary.outletCount).toBeGreaterThan(0);
    }
  });

  it('tells the tree too', async () => {
    const tree = treeSnapshotSchema.parse((await get('/v1/realms/technology/tree')).body);
    const nodes = tree.branches.flatMap((branch) => branch.nodes);
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.every((node) => typeof node.outletCount === 'number')).toBe(true);
  });
});
