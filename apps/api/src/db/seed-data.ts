/**
 * Demo graph: the fixture the tests run against (`CONTENT_SET=demo`).
 *
 * ILLUSTRATIVE ONLY. The 2026 entries are placeholder storylines written to
 * exercise the product (merges, splits, cross-links); they are not verified
 * reporting and must never be loaded into a production database.
 */
import type { Media } from '@yggdrasil/shared';
import type { Graph } from './content.js';

export interface SeedQuestion {
  by: string;
  body: string;
  upvotes: number;
  answers: number;
}

export interface SeedNode {
  headline: string;
  on: string;
  until?: string;
  tags: string[];
  /** `[date, text]`, oldest first. */
  points: [string | null, string][];
  media?: Media[];
  questions?: SeedQuestion[];
  upvotes?: number;
}

export interface SeedBranch {
  slug: string;
  title: string;
  /** Left out on a few storylines on purpose: content stored before realms existed has none. */
  realm?: string;
  color: string;
  status?: 'active' | 'merged';
  watchers: number;
  updates7d: number;
  /** Oldest first; the last one is the head. */
  nodes: SeedNode[];
}

export interface SeedInfluence {
  /** `branch-slug#seq` */
  from: string;
  to: string;
  weight: number;
  summary: string;
}

export const seedUsers = ['mimir', 'ratatoskr', 'huginn', 'muninn', 'heimdall'];

export const seedTags: { slug: string; name: string }[] = [
  { slug: 'war', name: 'War' },
  { slug: 'geopolitics', name: 'Geopolitics' },
  { slug: 'global-economy', name: 'Global economy' },
  { slug: 'energy', name: 'Energy' },
  { slug: 'trade', name: 'Trade' },
  { slug: 'technology', name: 'Technology' },
  { slug: 'ai', name: 'AI' },
  { slug: 'climate', name: 'Climate' },
  { slug: 'health', name: 'Health' },
  { slug: 'science', name: 'Science' },
  { slug: 'space', name: 'Space' },
];

const wiki = (page: string, title: string): Media => ({
  kind: 'link',
  url: `https://en.wikipedia.org/wiki/${page}`,
  title,
});

const videos = (query: string): Media => ({
  kind: 'youtube',
  url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
  title: `Videos: ${query}`,
});

export const seedBranches: SeedBranch[] = [
  {
    slug: 'russia-ukraine-war',
    realm: 'war',
    title: 'Russia–Ukraine war',
    color: '#4cc9ff',
    watchers: 18420,
    updates7d: 41,
    nodes: [
      {
        headline: 'Full-scale invasion of Ukraine begins',
        on: '2022-02-24',
        tags: ['war', 'geopolitics'],
        points: [
          ['2022-02-24', 'Russia launches a full-scale invasion of Ukraine from the north, east and south.'],
          ['2022-03-02', 'The UN General Assembly votes overwhelmingly to demand a Russian withdrawal.'],
          ['2022-04-02', 'Russian forces pull back from the Kyiv region; the war shifts east and south.'],
        ],
        media: [wiki('Russian_invasion_of_Ukraine', 'Russian invasion of Ukraine')],
        upvotes: 912,
      },
      {
        headline: 'Sanctions redraw the energy map',
        on: '2022-03-08',
        until: '2022-12-05',
        tags: ['energy', 'geopolitics', 'global-economy', 'trade'],
        points: [
          ['2022-03-08', 'The United States bans imports of Russian oil; Europe sets out to end its reliance on Russian gas.'],
          ['2022-09-26', 'The Nord Stream pipelines are sabotaged in the Baltic Sea.'],
          ['2022-12-05', 'A G7 price cap on Russian seaborne crude takes effect; exports reroute to Asia at a discount.'],
        ],
        upvotes: 540,
      },
      {
        headline: 'Inflation and living costs climb worldwide',
        on: '2026-07-01',
        tags: ['global-economy', 'energy', 'trade'],
        points: [
          ['2026-07-01', 'Fuel, freight and food prices rise together across importing countries.'],
          ['2026-07-20', 'Central banks shelve planned rate cuts as energy feeds through to core prices.'],
          ['2026-08-10', 'Governments reach for fuel subsidies and price caps to shield households.'],
        ],
        questions: [
          { by: 'huginn', body: 'How much of the price rise is energy, and how much is shipping insurance?', upvotes: 31, answers: 4 },
        ],
        upvotes: 388,
      },
      {
        headline: 'Russia halts oil exports; Odessa port strike deepens the supply crisis',
        on: '2026-09-12',
        tags: ['war', 'energy', 'global-economy', 'trade'],
        points: [
          ['2026-09-12', 'Russia suspends its oil exports.'],
          ['2026-09-19', 'A strike on the port of Odessa shuts one of Ukraine’s main export hubs.'],
          ['2026-10-03', 'Insurers pull cover for Black Sea routes; fuel and grain supplies tighten further.'],
        ],
        media: [videos('Odessa port strike Black Sea shipping')],
        questions: [
          { by: 'muninn', body: 'Which importers depended most on the routes that just closed?', upvotes: 57, answers: 9 },
        ],
        upvotes: 671,
      },
      {
        headline: 'Russia–Ukraine war grinds to a stalemate',
        on: '2026-12-01',
        tags: ['war', 'geopolitics', 'global-economy'],
        points: [
          ['2026-10-20', 'Both armies lean on cheap, mass-produced drones; massing forces for an assault has become close to impossible.'],
          ['2026-11-05', 'The front lines have barely moved in months.'],
          ['2026-11-18', 'Both economies slide as war spending crowds out everything else.'],
          ['2026-12-01', 'The United States pushes to broker peace talks between the two sides.'],
        ],
        media: [
          videos('Russia Ukraine drone warfare stalemate'),
          wiki('Russian_invasion_of_Ukraine', 'Background: Russian invasion of Ukraine'),
        ],
        questions: [
          { by: 'mimir', body: 'What would a ceasefire line look like if the talks succeed?', upvotes: 142, answers: 17 },
          { by: 'ratatoskr', body: 'How are cheap drones changing the cost of holding a front line?', upvotes: 96, answers: 11 },
          { by: 'heimdall', body: 'Who is at the table for the US-brokered talks, and who is missing?', upvotes: 64, answers: 6 },
        ],
        upvotes: 1284,
      },
    ],
  },
  {
    slug: 'iran-war',
    realm: 'war',
    title: 'Iran war',
    color: '#ffc857',
    watchers: 12960,
    updates7d: 33,
    nodes: [
      {
        headline: 'Strikes escalate into open war',
        on: '2026-03-14',
        tags: ['war', 'geopolitics'],
        points: [
          ['2026-03-14', 'Months of tit-for-tat strikes tip over into sustained, open conflict.'],
          ['2026-04-02', 'Regional airspace closes and airlines reroute around the Gulf.'],
        ],
        upvotes: 455,
      },
      {
        headline: 'Strait of Hormuz blockaded',
        on: '2026-06-09',
        tags: ['war', 'energy', 'trade', 'global-economy'],
        points: [
          ['2026-06-09', 'Tanker traffic through the Strait of Hormuz is blocked.'],
          ['2026-06-15', 'A large share of the world’s seaborne oil and gas is suddenly stranded.'],
          ['2026-06-28', 'Importers draw on strategic reserves while crude prices spike.'],
        ],
        media: [wiki('Strait_of_Hormuz', 'Strait of Hormuz')],
        upvotes: 803,
      },
      {
        headline: 'Tankers reroute as the blockade drags on',
        on: '2026-11-21',
        tags: ['war', 'energy', 'trade'],
        points: [
          ['2026-10-08', 'Pipelines that bypass the strait run at capacity.'],
          ['2026-11-02', 'Naval escorts restore a trickle of traffic at steep insurance cost.'],
          ['2026-11-21', 'Mediators float a phased reopening tied to a ceasefire.'],
        ],
        questions: [
          { by: 'heimdall', body: 'How much oil can the bypass pipelines actually carry?', upvotes: 88, answers: 8 },
        ],
        upvotes: 590,
      },
    ],
  },
  {
    slug: 'energy-transition',
    realm: 'economy',
    title: 'Energy transition',
    color: '#6dffa8',
    watchers: 9310,
    updates7d: 18,
    nodes: [
      {
        headline: 'Paris Agreement adopted',
        on: '2015-12-12',
        tags: ['climate', 'geopolitics'],
        points: [
          ['2015-12-12', 'Nearly 200 parties agree to hold warming well below 2°C and to pursue 1.5°C.'],
          ['2016-11-04', 'The agreement enters into force.'],
        ],
        media: [wiki('Paris_Agreement', 'Paris Agreement')],
        upvotes: 610,
      },
      {
        headline: 'Energy security jolts the transition',
        on: '2022-05-18',
        tags: ['climate', 'energy', 'global-economy'],
        points: [
          ['2022-05-18', 'The EU presents REPowerEU to cut its dependence on Russian fossil fuels.'],
          ['2022-08-16', 'The United States signs the Inflation Reduction Act, its largest climate investment.'],
        ],
        media: [wiki('REPowerEU', 'REPowerEU')],
        upvotes: 342,
      },
      {
        headline: 'Oil shock renews the push to electrify',
        on: '2026-10-14',
        tags: ['climate', 'energy', 'global-economy'],
        points: [
          ['2026-09-30', 'Record fuel prices push electric vehicle and heat pump orders sharply higher.'],
          ['2026-10-14', 'Importing countries fast-track grid, storage and renewables spending as a security measure.'],
        ],
        questions: [
          { by: 'mimir', body: 'Does an oil shock speed up the transition, or revive coal first?', upvotes: 73, answers: 12 },
        ],
        upvotes: 417,
      },
    ],
  },
  {
    slug: 'ai-race',
    realm: 'technology',
    title: 'The AI race',
    color: '#c08bff',
    watchers: 15780,
    updates7d: 52,
    nodes: [
      {
        headline: 'Transformers reshape machine learning',
        on: '2017-06-12',
        tags: ['ai', 'technology', 'science'],
        points: [
          ['2017-06-12', '“Attention Is All You Need” introduces the transformer architecture.'],
          ['2020-06-11', 'Large language models trained on web-scale text show broad, general abilities.'],
        ],
        media: [wiki('Attention_Is_All_You_Need', 'Attention Is All You Need')],
        upvotes: 733,
      },
      {
        headline: 'Chatbots go mainstream',
        on: '2022-11-30',
        tags: ['ai', 'technology'],
        points: [
          ['2022-11-30', 'ChatGPT launches and reaches a mass audience within weeks.'],
          ['2023-03-14', 'Rival labs ship competing models; an industry-wide race begins.'],
        ],
        upvotes: 688,
      },
      {
        headline: 'AI rules arrive',
        on: '2024-08-01',
        tags: ['ai', 'technology', 'geopolitics'],
        points: [
          ['2024-08-01', 'The EU AI Act enters into force, phasing in obligations by risk level.'],
        ],
        media: [wiki('Artificial_Intelligence_Act', 'EU Artificial Intelligence Act')],
        upvotes: 301,
      },
      {
        headline: 'Compute becomes a strategic resource',
        on: '2026-11-10',
        tags: ['ai', 'technology', 'geopolitics', 'energy'],
        points: [
          ['2026-08-20', 'Access to advanced chips and to power for data centres decides who can train frontier models.'],
          ['2026-11-10', 'Governments treat compute capacity as national infrastructure.'],
        ],
        questions: [
          { by: 'ratatoskr', body: 'Is power or chips the tighter bottleneck right now?', upvotes: 119, answers: 14 },
        ],
        upvotes: 954,
      },
    ],
  },
  {
    slug: 'pandemic-preparedness',
    title: 'Pandemic preparedness',
    color: '#ff7eb6',
    watchers: 4210,
    updates7d: 6,
    nodes: [
      {
        headline: 'COVID-19 declared a pandemic',
        on: '2020-03-11',
        tags: ['health', 'science', 'global-economy'],
        points: [
          ['2020-03-11', 'The World Health Organization declares COVID-19 a pandemic.'],
          ['2020-04-01', 'Lockdowns halt travel and disrupt supply chains worldwide.'],
        ],
        media: [wiki('COVID-19_pandemic', 'COVID-19 pandemic')],
        upvotes: 820,
      },
      {
        headline: 'mRNA vaccines roll out',
        on: '2020-12-08',
        tags: ['health', 'science'],
        points: [
          ['2020-12-08', 'The first COVID-19 vaccinations outside trials begin, under a year after the virus was sequenced.'],
          ['2021-06-01', 'Supply stays sharply unequal between rich and poor countries.'],
        ],
        upvotes: 512,
      },
      {
        headline: 'Global health emergency ends',
        on: '2023-05-05',
        tags: ['health'],
        points: [
          ['2023-05-05', 'The WHO ends the COVID-19 public health emergency of international concern.'],
        ],
        upvotes: 260,
      },
      {
        headline: 'Pandemic agreement adopted',
        on: '2025-05-20',
        tags: ['health', 'geopolitics'],
        points: [
          ['2025-05-20', 'WHO member states adopt a pandemic agreement on prevention, preparedness and response.'],
        ],
        questions: [
          { by: 'huginn', body: 'What does the agreement actually bind countries to do?', upvotes: 44, answers: 5 },
        ],
        upvotes: 233,
      },
    ],
  },
  {
    slug: 'return-to-the-moon',
    title: 'Return to the Moon',
    color: '#bfe3ff',
    watchers: 7650,
    updates7d: 11,
    nodes: [
      {
        headline: 'Artemis programme set in motion',
        on: '2017-12-11',
        tags: ['space', 'science'],
        points: [
          ['2017-12-11', 'US space policy is redirected toward returning astronauts to the Moon.'],
        ],
        media: [wiki('Artemis_program', 'Artemis program')],
        upvotes: 295,
      },
      {
        headline: 'Artemis I flies around the Moon uncrewed',
        on: '2022-11-16',
        until: '2022-12-11',
        tags: ['space', 'science', 'technology'],
        points: [
          ['2022-11-16', 'The Space Launch System lifts off on its first flight.'],
          ['2022-12-11', 'The Orion capsule splashes down after 25 days in space.'],
        ],
        upvotes: 471,
      },
      {
        headline: 'Artemis II carries a crew around the Moon',
        on: '2026-04-01',
        tags: ['space', 'science', 'technology'],
        points: [
          ['2026-04-01', 'Four astronauts fly around the Moon, the first people to travel beyond low Earth orbit since 1972.'],
        ],
        media: [wiki('Artemis_II', 'Artemis II'), videos('Artemis II crewed lunar flyby')],
        questions: [
          { by: 'muninn', body: 'What has to work before a crewed landing can follow?', upvotes: 67, answers: 9 },
        ],
        upvotes: 1020,
      },
    ],
  },

  // Threads that ended by flowing into another storyline. Drawn as twigs.
  {
    slug: 'black-sea-shipping',
    realm: 'war',
    title: 'Black Sea shipping',
    color: '#3df5e7',
    status: 'merged',
    watchers: 1840,
    updates7d: 3,
    nodes: [
      {
        headline: 'Black Sea Grain Initiative signed',
        on: '2022-07-22',
        tags: ['trade', 'war', 'global-economy'],
        points: [
          ['2022-07-22', 'A UN- and Türkiye-brokered deal reopens Ukrainian grain exports through a protected corridor.'],
        ],
        media: [wiki('Black_Sea_Grain_Initiative', 'Black Sea Grain Initiative')],
        upvotes: 188,
      },
      {
        headline: 'Grain deal collapses',
        on: '2023-07-17',
        tags: ['trade', 'war'],
        points: [
          ['2023-07-17', 'Russia withdraws from the grain deal.'],
          ['2023-08-10', 'Ukraine opens its own coastal corridor; ports stay exposed to strikes.'],
        ],
        upvotes: 204,
      },
    ],
  },
  {
    slug: 'chip-supply-chain',
    realm: 'technology',
    title: 'Chip supply chain',
    color: '#ff9a4d',
    status: 'merged',
    watchers: 3320,
    updates7d: 5,
    nodes: [
      {
        headline: 'Pandemic-era chip shortage',
        on: '2020-12-01',
        until: '2022-06-30',
        tags: ['technology', 'trade', 'global-economy'],
        points: [
          ['2020-12-01', 'Car makers idle plants as chip orders outrun fab capacity.'],
          ['2021-06-01', 'Lead times stretch past half a year across the industry.'],
        ],
        upvotes: 240,
      },
      {
        headline: 'Export controls on advanced chips',
        on: '2022-10-07',
        tags: ['technology', 'trade', 'geopolitics'],
        points: [
          ['2022-10-07', 'The United States restricts exports of advanced chips and chipmaking tools to China.'],
          ['2023-10-17', 'The controls are tightened to close workarounds.'],
        ],
        upvotes: 365,
      },
    ],
  },
  {
    slug: 'mrna-research',
    title: 'mRNA research',
    color: '#ffe3a3',
    status: 'merged',
    watchers: 980,
    updates7d: 1,
    nodes: [
      {
        headline: 'Modified mRNA slips past the immune system',
        on: '2005-08-23',
        tags: ['science', 'health'],
        points: [
          ['2005-08-23', 'Karikó and Weissman show that nucleoside-modified mRNA avoids triggering an inflammatory response.'],
        ],
        upvotes: 310,
      },
      {
        headline: 'Lipid nanoparticles make delivery practical',
        on: '2018-08-10',
        tags: ['science', 'health', 'technology'],
        points: [
          ['2018-08-10', 'The first drug delivered by lipid nanoparticles wins approval, proving the delivery system in patients.'],
        ],
        upvotes: 174,
      },
    ],
  },
];

export const seedInfluences: SeedInfluence[] = [
  {
    from: 'iran-war#2',
    to: 'russia-ukraine-war#3',
    weight: 0.4,
    summary:
      'The blockade of the Strait of Hormuz stranded a large share of seaborne oil, piling a second supply shock on top of the war in Ukraine.',
  },
  {
    from: 'black-sea-shipping#2',
    to: 'russia-ukraine-war#4',
    weight: 0.25,
    summary:
      'With the grain deal gone, Black Sea shipping had no agreed protection left when Odessa was hit.',
  },
  {
    from: 'russia-ukraine-war#2',
    to: 'energy-transition#2',
    weight: 0.5,
    summary:
      'Cutting off Russian fuel turned clean energy from a climate goal into a security priority.',
  },
  {
    from: 'iran-war#2',
    to: 'energy-transition#3',
    weight: 0.25,
    summary:
      'The Hormuz blockade exposed how much importers still depend on a single shipping lane.',
  },
  {
    from: 'russia-ukraine-war#4',
    to: 'energy-transition#3',
    weight: 0.25,
    summary:
      'Russia’s export halt removed another major source of supply within months.',
  },
  {
    from: 'chip-supply-chain#2',
    to: 'ai-race#4',
    weight: 0.4,
    summary:
      'Export controls made access to advanced chips a matter of state policy, not just price.',
  },
  {
    from: 'pandemic-preparedness#1',
    to: 'chip-supply-chain#1',
    weight: 0.5,
    summary:
      'Lockdowns shifted demand toward electronics just as factories and ports seized up.',
  },
  {
    from: 'mrna-research#2',
    to: 'pandemic-preparedness#2',
    weight: 0.5,
    summary:
      'Decades of mRNA and delivery research are why vaccines could be designed within days of the genome’s release.',
  },
];

/** The fixture in the shape the loader takes. */
export const demoGraph: Graph = {
  provenance: 'demo',
  users: seedUsers,
  tags: seedTags,
  branches: seedBranches.map((branch) => ({
    ...branch,
    nodes: branch.nodes.map((node) => ({
      ...node,
      points: node.points.map(([date, text]) => ({ date, text, sourceUrl: null })),
    })),
  })),
  influences: seedInfluences,
};
