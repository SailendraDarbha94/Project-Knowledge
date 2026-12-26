import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  SEARCH_LIMITS,
  markTerms,
  personalTreeSummarySchema,
  searchResultsSchema,
  searchTerms,
  type SearchResults,
} from '@yggdrasil/shared';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { excerptOf } from '../src/graph/search.js';

/** Anybody signs in with `token-<name>`. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name ? { uid: `uid-${name}`, emailVerified: true } : null;
  }
}

describe('how search reads text', () => {
  it('looks for each typed word once, however it was typed', () => {
    expect(searchTerms('  Élysée, KYIV kyiv!  ')).toEqual(['elysee', 'kyiv']);
    expect(searchTerms('Asia-Pacific')).toEqual(['asia', 'pacific']);
    expect(searchTerms('…')).toEqual([]);
    expect(searchTerms('a b c d e f g h')).toHaveLength(SEARCH_LIMITS.terms);
  });

  it('marks what was found, and of a longer word only what was typed', () => {
    expect(markTerms('Iranian ports and Iran’s oil', ['iran'])).toEqual([
      { text: 'Iran', hit: true },
      { text: 'ian ports and ', hit: false },
      { text: 'Iran', hit: true },
      { text: '’s oil', hit: false },
    ]);
    // A plural that was typed marks the singular whole.
    expect(markTerms('One strike', ['strikes'])).toEqual([
      { text: 'One ', hit: false },
      { text: 'strike', hit: true },
    ]);
    expect(markTerms('Nothing here', ['iran'])).toEqual([{ text: 'Nothing here', hit: false }]);
  });

  it('quotes the part of a long text around what was found', () => {
    const text = `${'Before it. '.repeat(20)}Then the Nord Stream pipelines are sabotaged. ${'After it. '.repeat(20)}`;
    const excerpt = excerptOf(text, ['nord']);
    expect(excerpt.length).toBeLessThanOrEqual(SEARCH_LIMITS.excerptChars + 4);
    expect(excerpt.startsWith('… ')).toBe(true);
    expect(excerpt.endsWith(' …')).toBe(true);
    expect(excerpt).toContain('Nord Stream');
    expect(excerptOf('Short enough.', ['nord'])).toBe('Short enough.');
  });
});

/** Runs against the demo graph, kept in memory. */
describe('search API', () => {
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

  const ask = (q: string) =>
    app.inject({ method: 'GET', url: `/v1/search?q=${encodeURIComponent(q)}` });
  const search = async (q: string): Promise<SearchResults> => {
    const response = await ask(q);
    expect(response.statusCode).toBe(200);
    return searchResultsSchema.parse(response.json());
  };
  const headlines = (found: SearchResults) => found.nodes.map((node) => node.headline);

  it('finds a storyline by its title, also while it is still being typed', async () => {
    const whole = await search('ukraine');
    expect(whole.terms).toEqual(['ukraine']);
    expect(whole.branches.map((branch) => branch.slug)).toEqual(['russia-ukraine-war']);
    expect(whole.branches[0]).toMatchObject({ realm: 'war', status: 'active' });

    const typing = await search('ukr');
    expect(typing.branches.map((branch) => branch.slug)).toEqual(['russia-ukraine-war']);
    expect((await search('UKRAÏNE')).branches).toEqual(whole.branches);
  });

  it('finds a tag by its name, and the storylines and entries that say the word', async () => {
    const found = await search('energy');
    expect(found.tags.map((tag) => tag.slug)).toEqual(['energy']);
    expect(found.tags[0].branchCount).toBeGreaterThan(0);
    expect(found.branches.map((branch) => branch.slug)).toEqual(['energy-transition']);
    // A headline counts for more than a point.
    expect(headlines(found).slice(0, 2).sort()).toEqual([
      'Energy security jolts the transition',
      'Sanctions redraw the energy map',
    ]);
  });

  it('finds an entry by what its points say, and quotes the point', async () => {
    const found = await search('nord stream');
    expect(headlines(found)).toEqual(['Sanctions redraw the energy map']);
    expect(found.nodeCount).toBe(1);
    expect(found.nodes[0].excerpt).toBe('The Nord Stream pipelines are sabotaged in the Baltic Sea.');
    expect(found.nodes[0].branch).toMatchObject({ slug: 'russia-ukraine-war', written: false });
    // Nothing is quoted when the headline already shows why the entry was found.
    expect((await search('odessa')).nodes[0]).toMatchObject({
      headline: 'Russia halts oil exports; Odessa port strike deepens the supply crisis',
      excerpt: null,
    });
  });

  it('wants every word that was typed', async () => {
    expect((await search('nord zeppelin')).nodeCount).toBe(0);
    const both = await search('odessa insurers');
    expect(headlines(both)).toEqual([
      'Russia halts oil exports; Odessa port strike deepens the supply crisis',
    ]);
    // The headline has the first word; the point that is quoted has the other.
    expect(both.nodes[0].excerpt).toContain('Insurers pull cover');
  });

  it('lets the storyline an entry is in stand for a word, but not for all of them', async () => {
    // "Inflation and living costs climb worldwide" never names the country.
    const narrowed = await search('ukraine inflation');
    expect(headlines(narrowed)).toEqual(['Inflation and living costs climb worldwide']);
    expect(headlines(await search('ukraine'))).not.toContain(
      'Inflation and living costs climb worldwide',
    );
    // The same for a storyline: its realm narrows, its title must still be asked for.
    expect((await search('transition economy')).branches.map((branch) => branch.slug)).toEqual([
      'energy-transition',
    ]);
    expect((await search('economy')).branches).toEqual([]);
  });

  it('finds the singular when the plural was typed, and the other way round', async () => {
    // The text says "The Nord Stream pipelines".
    expect(headlines(await search('stream pipeline'))).toEqual(['Sanctions redraw the energy map']);
    expect(headlines(await search('stream pipelines'))).toEqual(['Sanctions redraw the energy map']);
    // The text says "A G7 price cap".
    expect(headlines(await search('g7 caps'))).toEqual(['Sanctions redraw the energy map']);
  });

  it('lists newer entries first among equals, and says how many there are in all', async () => {
    const found = await search('the');
    expect(found.nodes).toHaveLength(SEARCH_LIMITS.nodes);
    expect(found.nodeCount).toBeGreaterThan(SEARCH_LIMITS.nodes);
    const again = await search('the');
    expect(again).toEqual(found);
  });

  it('finds merged threads too', async () => {
    expect((await search('black sea shipping')).branches.map((branch) => branch.slug)).toEqual([
      'black-sea-shipping',
    ]);
  });

  it('never finds what a person wrote on a tree of their own', async () => {
    const mine = { authorization: 'Bearer token-ada' };
    const tree = personalTreeSummarySchema.parse(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/trees',
          headers: mine,
          payload: { title: 'Zeppelin diary' },
        })
      ).json(),
    );
    const written = await app.inject({
      method: 'POST',
      url: `/v1/me/trees/${tree.id}/storylines`,
      headers: mine,
      payload: {
        title: 'Zeppelin sightings',
        color: '#5bd6a0',
        status: 'active',
        first: {
          headline: 'A zeppelin over the harbour',
          occurredOn: '2026-11-02',
          points: [{ date: null, text: 'The zeppelin stayed until dusk.', sourceUrl: null }],
        },
      },
    });
    expect(written.statusCode).toBe(201);

    const found = await search('zeppelin');
    expect(found).toMatchObject({ branches: [], tags: [], nodes: [], nodeCount: 0 });
    // Not for its writer either: search reads the public storylines only.
    const asWriter = await app.inject({ method: 'GET', url: '/v1/search?q=zeppelin', headers: mine });
    expect(searchResultsSchema.parse(asWriter.json()).nodeCount).toBe(0);
  });

  it('may be kept by a CDN, like every other public read', async () => {
    expect((await ask('ukraine')).headers['cache-control']).toContain('s-maxage=30');
  });

  it('refuses what is too short or too long to search for', async () => {
    expect((await ask('u')).statusCode).toBe(400);
    expect((await ask('   ')).statusCode).toBe(400);
    expect((await ask('x'.repeat(SEARCH_LIMITS.queryChars + 1))).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/v1/search' })).statusCode).toBe(400);
    // Nothing to look for in it: an answer with nothing found, not an error.
    expect(await search('?!')).toMatchObject({ terms: [], branches: [], tags: [], nodes: [] });
  });
});
