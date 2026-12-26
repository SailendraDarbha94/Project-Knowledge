/**
 * The API contract. The NestJS API, the Next.js site and (later) the native
 * apps all agree on these shapes; the web validates every response against
 * them, so contract drift fails loudly instead of rendering garbage.
 */
import { z } from 'zod';
import { SEARCH_LIMITS } from './search.js';

export * from './search.js';

export * from './sources.js';

/**
 * Hard caps on what one node — one overlay — may hold. Past these a node has
 * to be split into two, which keeps every overlay readable at a glance.
 */
export const NODE_LIMITS = {
  headlineChars: 140,
  points: 8,
  pointChars: 320,
  media: 6,
  tags: 5,
  /** Pages a point may cite beside the one it rests on. */
  otherSources: 4,
} as const;

/** How a tag's branches can be ordered. */
export const BRANCH_SORTS = ['activity', 'entries', 'watchers'] as const;
export const branchSortSchema = z.enum(BRANCH_SORTS);
export type BranchSort = z.infer<typeof branchSortSchema>;

export const slugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const idSchema = z.uuid();
const dateSchema = z.iso.date();
const dateTimeSchema = z.iso.datetime();
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const countSchema = z.number().int().nonnegative();

/**
 * The realms. Every storyline lives in exactly one, and each realm draws its
 * own tree, so no single tree has to carry everything. A fixed list: a realm
 * is added here once it has storylines to show. `about` is the rule for what
 * belongs in it, and `color` marks links that lead into it from another tree.
 */
export const REALMS = {
  war: {
    name: 'War and conflict',
    about: 'Wars, armed conflicts and the diplomacy around them',
    color: '#ff6b5e',
  },
  technology: {
    name: 'Technology',
    about: 'Technology companies, computing and AI',
    color: '#6aa9ff',
  },
  economy: {
    name: 'Economy',
    about: 'Markets, energy, trade and economic policy',
    color: '#5bd6a0',
  },
} as const;
export type RealmSlug = keyof typeof REALMS;
export const realmSlugSchema = z.enum(Object.keys(REALMS) as [RealmSlug, ...RealmSlug[]]);

export const realmSchema = z.object({
  slug: realmSlugSchema,
  name: z.string(),
  about: z.string(),
  color: colorSchema,
  /** Storylines that live in the realm, running or concluded. */
  branchCount: countSchema,
});
export type Realm = z.infer<typeof realmSchema>;

export const tagSchema = z.object({
  slug: slugSchema,
  name: z.string(),
  /** Storylines carrying the tag, in every realm. */
  branchCount: countSchema,
});
export type Tag = z.infer<typeof tagSchema>;

/** One dated bullet in a node's chronology. */
export const pointSchema = z.object({
  date: dateSchema.nullable(),
  text: z.string().min(1).max(NODE_LIMITS.pointChars),
  /** The page the point rests on. */
  sourceUrl: z.url().nullable(),
  /**
   * More pages that say the same, each from another outlet: what "two outlets
   * agree" is counted from (see `sources.ts`). Left out when the point rests
   * on `sourceUrl` alone.
   */
  otherSourceUrls: z.array(z.url()).max(NODE_LIMITS.otherSources).optional(),
});
export type Point = z.infer<typeof pointSchema>;

export const mediaSchema = z.object({
  kind: z.enum(['image', 'youtube', 'link']),
  url: z.url(),
  title: z.string().min(1).max(140),
});
export type Media = z.infer<typeof mediaSchema>;

export const nodeSummarySchema = z.object({
  id: idSchema,
  /** Position in its branch: 1 is the oldest node, the highest is the head. */
  seq: z.number().int().positive(),
  headline: z.string(),
  occurredOn: dateSchema,
  /**
   * How many separate outlets the entry's points cite. Left out where nobody
   * has counted: an entry a person wrote on their own tree, read in a list.
   */
  outletCount: countSchema.optional(),
});
export type NodeSummary = z.infer<typeof nodeSummarySchema>;

const branchRefSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  title: z.string(),
  color: colorSchema,
  /** The realm the storyline lives in. Null for one stored before realms existed, and for a written one. */
  realm: realmSlugSchema.nullable(),
  /**
   * True for a storyline a person wrote on their own tree. It has no public
   * page: it is read through that tree, and its slug is simply its id.
   */
  written: z.boolean().default(false),
});
export type BranchRef = z.infer<typeof branchRefSchema>;

/**
 * `active`: still developing. `concluded`: over. `merged`: ended by flowing
 * into another storyline's node.
 */
export const branchStatusSchema = z.enum(['active', 'merged', 'concluded']);
export type BranchStatus = z.infer<typeof branchStatusSchema>;

/**
 * Where content came from. `demo`: invented to exercise the product.
 * `ai_draft`: researched and written by AI, not yet checked by a person.
 * `reviewed`: checked by people. `personal`: written by one person on their
 * own tree, and reviewed by nobody; never found on the public trees.
 */
export const provenanceSchema = z.enum(['demo', 'ai_draft', 'reviewed', 'personal']);
export type Provenance = z.infer<typeof provenanceSchema>;

const branchStatsSchema = branchRefSchema.extend({
  status: branchStatusSchema,
  tags: z.array(slugSchema),
  nodeCount: countSchema,
  watcherCount: countSchema,
  updates7d: countSchema,
  lastActivityAt: dateTimeSchema,
  headNodeId: idSchema,
});

export const branchSummarySchema = branchStatsSchema.extend({
  /** For a merged branch: the node it flows into, where it is drawn as a twig. */
  attachToNodeId: idSchema.nullable(),
  /** Newest first. The tree snapshot carries only the most recent few. */
  nodes: z.array(nodeSummarySchema),
  /**
   * The day of the storyline's first entry, which `nodes` may be too few to
   * reach back to. A replay of the tree shows the thread from this day on.
   * Where the tree does not say, the oldest of `nodes` stands in.
   */
  startedOn: dateSchema.nullish(),
});
export type BranchSummary = z.infer<typeof branchSummarySchema>;

/** A cause in one branch that shaped a node in another. */
export const influenceSchema = z.object({
  id: idSchema,
  fromNodeId: idSchema,
  toNodeId: idSchema,
  /** Share of the target node's overlay given to the cause, 0–1. */
  weight: z.number().gt(0).max(1),
  summary: z.string(),
});
export type Influence = z.infer<typeof influenceSchema>;

/**
 * A node on a tree whose strongest link to another realm ends on a storyline
 * this tree does not show. The scene rings it in that realm's colour.
 */
export const crossingSchema = z.object({
  nodeId: idSchema,
  realm: realmSlugSchema,
});
export type Crossing = z.infer<typeof crossingSchema>;

/** How many links one tree may send out to other realms' trees: the strongest are kept. */
export const TREE_CROSS_LINKS = 12;

/**
 * A link that leaves a tree: one of its nodes shaped, or was shaped by, an
 * event of a storyline that lives in another realm and is not on the tree.
 * The scene draws it as a thread to that realm's tree, standing small beside
 * this one, and the event at its far end can be opened from there.
 */
export const crossLinkSchema = z.object({
  /** The influence's own id. */
  id: idSchema,
  /** The node on this tree. */
  nodeId: idSchema,
  /** `out`: the node on this tree is the cause. `in`: it is what was shaped. */
  direction: z.enum(['out', 'in']),
  weight: z.number().gt(0).max(1),
  /** Empty for a link a person drew on their own tree: their note is read with the entry. */
  summary: z.string(),
  /** The realm at the far end. Never the realm the node on this tree lives in. */
  realm: realmSlugSchema,
  /** The storyline at the far end, and the event in it. */
  branch: branchRefSchema,
  node: nodeSummarySchema,
});
export type CrossLink = z.infer<typeof crossLinkSchema>;

/**
 * What a personal tree may hold. The numbers keep the project inside
 * Firestore's free allowance, and a tree inside what the scene can draw.
 */
export const TREE_LIMITS = {
  /** Trees one account may keep. */
  trees: 3,
  /** Storylines on one tree, the pinned ones and the written ones counted together. */
  branches: 16,
  titleChars: 60,
  /** Accounts one tree may be shared with. An open invitation holds a place too. */
  readers: 20,
  /** How long an invitation sent to an email address stays open. */
  inviteDays: 30,
  /** Entries in one written storyline. What one entry may hold is in `NODE_LIMITS`. */
  nodes: 30,
  /** Entries elsewhere on the tree that a written entry may name as what led to it. */
  causes: 3,
  causeNoteChars: 240,
  reportChars: 500,
} as const;

/** What a tree on the community tab may carry beside the tree itself. */
export const COMMUNITY_LIMITS = {
  aboutChars: 300,
  commentChars: 1000,
  /** Trees, and comments, in one answer. */
  page: 20,
} as const;

const treeTitleSchema = z.string().trim().min(1).max(TREE_LIMITS.titleChars);

/** Which personal tree a snapshot draws, and which state of it. */
export const personalMarkSchema = z.object({
  id: idSchema,
  title: z.string(),
  /** Changes whenever anything drawn on the tree does, so a scene knows to redraw. */
  updatedAt: dateTimeSchema,
  /**
   * The handle of whoever put it together, when that is not simply the
   * reader: somebody who shared it with them, or the author of a published copy.
   */
  sharedBy: z.string().nullable().default(null),
  /** True for the copy of a tree that its owner published on the community tab, which anybody may read. */
  published: z.boolean().default(false),
});
export type PersonalMark = z.infer<typeof personalMarkSchema>;

/** Everything one tree's scene needs, in one payload. Cacheable for the public trees. */
export const treeSnapshotSchema = z.object({
  generatedAt: dateTimeSchema,
  /** The realm this tree shows. Null for the "Now" tree, which draws on every realm, and for a personal tree. */
  realm: realmSlugSchema.nullable(),
  /** Set when this is a tree a person put together themselves; null for the public trees. */
  personal: personalMarkSchema.nullable().default(null),
  /** Every realm that has storylines, for moving between trees. */
  realms: z.array(realmSchema),
  branches: z.array(branchSummarySchema),
  influences: z.array(influenceSchema),
  crossings: z.array(crossingSchema),
  /** The links that leave this tree for another realm's, strongest first. */
  crossLinks: z.array(crossLinkSchema).default([]),
  /** The roots. On a realm's tree: the tags that tell its storylines apart. */
  tags: z.array(tagSchema),
  /** Every kind of content in the tree, so the site can say what readers are looking at. */
  provenance: z.array(provenanceSchema),
});
export type TreeSnapshot = z.infer<typeof treeSnapshotSchema>;

export const branchDetailSchema = branchStatsSchema.extend({
  nodes: z.array(nodeSummarySchema),
  /** Pass as `before` to page further back in time; null at the oldest node. */
  nextBefore: z.number().int().positive().nullable(),
  /** True when a "Catch me up" recap of it can be asked for: `POST /v1/branches/:slug/recap`. */
  recap: z.boolean().default(false),
});
export type BranchDetail = z.infer<typeof branchDetailSchema>;

export const questionSchema = z.object({
  id: idSchema,
  body: z.string(),
  authorHandle: z.string(),
  upvotes: countSchema,
  answerCount: countSchema,
  createdAt: dateTimeSchema,
});
export type Question = z.infer<typeof questionSchema>;

export const incomingInfluenceSchema = z.object({
  id: idSchema,
  weight: z.number().gt(0).max(1),
  summary: z.string(),
  fromBranch: branchRefSchema,
  fromNode: nodeSummarySchema.extend({ points: z.array(pointSchema) }),
});
export type IncomingInfluence = z.infer<typeof incomingInfluenceSchema>;

export const outgoingInfluenceSchema = z.object({
  id: idSchema,
  toBranch: branchRefSchema,
  toNode: nodeSummarySchema,
});
export type OutgoingInfluence = z.infer<typeof outgoingInfluenceSchema>;

export const nodeDetailSchema = nodeSummarySchema.extend({
  branch: branchRefSchema,
  /** True for the newest node of a storyline that is still running. */
  isHead: z.boolean(),
  occurredUntil: dateSchema.nullable(),
  updatedAt: dateTimeSchema,
  provenance: provenanceSchema,
  points: z.array(pointSchema).max(NODE_LIMITS.points),
  media: z.array(mediaSchema).max(NODE_LIMITS.media),
  tags: z.array(tagSchema.pick({ slug: true, name: true })).max(NODE_LIMITS.tags),
  upvotes: countSchema,
  questionCount: countSchema,
  questions: z.array(questionSchema),
  incoming: z.array(incomingInfluenceSchema),
  outgoing: z.array(outgoingInfluenceSchema),
  olderNodeId: idSchema.nullable(),
  newerNodeId: idSchema.nullable(),
});
export type NodeDetail = z.infer<typeof nodeDetailSchema>;

export const tagBranchSchema = branchStatsSchema.extend({
  headNode: nodeSummarySchema,
});
export type TagBranch = z.infer<typeof tagBranchSchema>;

export const tagBranchesSchema = z.object({
  tag: tagSchema,
  /** The realm whose storylines are listed first, when one was asked for. */
  realm: realmSlugSchema.nullable(),
  sort: branchSortSchema,
  items: z.array(tagBranchSchema),
  nextCursor: z.string().nullable(),
});
export type TagBranches = z.infer<typeof tagBranchesSchema>;

/** Query string of `GET /v1/tags/:slug/branches`. */
export const tagBranchesQuerySchema = z.object({
  /** Lists this realm's storylines first, then the rest. */
  realm: realmSlugSchema.optional(),
  sort: branchSortSchema.default('activity'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export type TagBranchesQuery = z.infer<typeof tagBranchesQuerySchema>;

/** Query string of `GET /v1/branches/:slug`. */
export const branchNodesQuerySchema = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type BranchNodesQuery = z.infer<typeof branchNodesQuerySchema>;

/** Query string of `GET /v1/search`. */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(SEARCH_LIMITS.queryMin).max(SEARCH_LIMITS.queryChars),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

/** An entry that a search found, with the storyline it is in. */
export const searchNodeSchema = nodeSummarySchema.extend({
  branch: branchRefSchema,
  /**
   * The part of one of its points that was found, when the headline alone
   * does not show why the entry is listed. Null when the headline does.
   */
  excerpt: z.string().nullable(),
});
export type SearchNode = z.infer<typeof searchNodeSchema>;

/**
 * What a search found in the public storylines, best first within each kind.
 * Nothing a person wrote on a tree of their own is ever in it.
 */
export const searchResultsSchema = z.object({
  /** The words that were looked for, as `searchTerms` read them. */
  terms: z.array(z.string()),
  branches: z.array(branchStatsSchema),
  tags: z.array(tagSchema),
  nodes: z.array(searchNodeSchema),
  /** How many entries were found in all. `nodes` lists the best of them. */
  nodeCount: countSchema,
});
export type SearchResults = z.infer<typeof searchResultsSchema>;
/*
 * Following: a signed-in reader names the public storylines they care about,
 * is told when one has grown, and may have what grew emailed to them once a
 * day or once a week.
 */

export const FOLLOW_LIMITS = {
  /** Storylines one account may follow. */
  storylines: 50,
} as const;

/** How often what grew is emailed. A daily one goes out every morning, a weekly one on Monday mornings. */
export const DIGEST_FREQUENCIES = ['off', 'daily', 'weekly'] as const;
export const digestFrequencySchema = z.enum(DIGEST_FREQUENCIES);
export type DigestFrequency = z.infer<typeof digestFrequencySchema>;

/** The hour, by the reader's own clock, at which a digest is sent. */
export const DIGEST_HOUR = 8;

/** An entry that was there before and has more points now. */
export const grownEntrySchema = z.object({
  node: nodeSummarySchema,
  newPoints: z.number().int().positive(),
});
export type GrownEntry = z.infer<typeof grownEntrySchema>;

/**
 * A storyline the signed-in account follows, with what was added to it since
 * they last looked: the growth they have not been told about yet.
 */
export const followedStorylineSchema = branchStatsSchema.extend({
  headNode: nodeSummarySchema,
  followedAt: dateTimeSchema,
  /** Entries added since then, oldest first. */
  newEntries: z.array(nodeSummarySchema),
  /** Older entries that gained points since then, oldest first. */
  grownEntries: z.array(grownEntrySchema),
});
export type FollowedStoryline = z.infer<typeof followedStorylineSchema>;

/** What was added to a storyline, as the three places that say so need it. */
export type Growth = Pick<FollowedStoryline, 'newEntries' | 'grownEntries'>;

export const hasGrown = (growth: Growth): boolean =>
  growth.newEntries.length > 0 || growth.grownEntries.length > 0;

/** "2 new entries and 3 new points", or an empty string for a storyline that has not grown. */
export function growthWords({ newEntries, grownEntries }: Growth): string {
  const points = grownEntries.reduce((sum, entry) => sum + entry.newPoints, 0);
  return [
    newEntries.length > 0 && `${newEntries.length} new ${newEntries.length === 1 ? 'entry' : 'entries'}`,
    points > 0 && `${points} new ${points === 1 ? 'point' : 'points'}`,
  ]
    .filter(Boolean)
    .join(' and ');
}

export const digestSettingSchema = z.object({
  frequency: digestFrequencySchema,
  /** The reader's time zone, such as `Asia/Kolkata`: a digest goes out by their clock. */
  timeZone: z.string(),
  /** When the next one is due. Null while it is off. */
  nextAt: dateTimeSchema.nullable(),
});
export type DigestSetting = z.infer<typeof digestSettingSchema>;

/** `GET /v1/me/follows`: the storylines the account follows, the ones that grew first. */
export const followListSchema = z.object({
  items: z.array(followedStorylineSchema),
  digest: digestSettingSchema,
  /** Whether this server sends email at all. Where it does not, a digest can be chosen but none arrives. */
  mail: z.boolean(),
});
export type FollowList = z.infer<typeof followListSchema>;

/** Body of `PATCH /v1/me/follows/digest`. */
export const updateDigestSchema = z.object({
  frequency: digestFrequencySchema,
  timeZone: z.string().min(1).max(64),
});
export type UpdateDigest = z.infer<typeof updateDigestSchema>;

/** Body of `POST /v1/me/follows/seen`: the storylines whose growth the person has now been told about. */
export const seenFollowsSchema = z.object({
  slugs: z.array(slugSchema).min(1).max(FOLLOW_LIMITS.storylines),
});
export type SeenFollows = z.infer<typeof seenFollowsSchema>;

/**
 * Query string of `POST /v1/digests/stop`: the key from the foot of a digest
 * email, which stops them without a sign-in.
 */
export const stopDigestSchema = z.object({ key: z.string().min(1).max(200) });
export type StopDigest = z.infer<typeof stopDigestSchema>;

/**
 * "Catch me up": a short recap of one storyline, written by AI from the
 * storyline's own entries and from nothing else. Every statement in it names
 * the entries it rests on, and the sources those entries give.
 */
export const RECAP_LIMITS = {
  /** A storyline with fewer entries is its own recap. */
  minEntries: 2,
  /** The newest entries a recap is written from. A longer storyline's recap says so. */
  entries: 40,
  /** Statements in "how it got here". */
  steps: 8,
  statementChars: 600,
} as const;

/** One or two sentences of a recap, and what they rest on. */
export const recapStatementSchema = z.object({
  text: z.string().min(1).max(RECAP_LIMITS.statementChars),
  /** The entries it was drawn from, oldest first. */
  entries: z.array(nodeSummarySchema).min(1),
  /** The addresses those entries give for it, without repeats. Empty only where the entries name none. */
  sources: z.array(z.url()),
});
export type RecapStatement = z.infer<typeof recapStatementSchema>;

export const branchRecapSchema = z.object({
  /** Where things stand as of the newest entry or, for a storyline that is over, how it ended. */
  now: recapStatementSchema,
  /** How it got there, oldest first. */
  story: z.array(recapStatementSchema).min(1).max(RECAP_LIMITS.steps),
  /** How many of the storyline's entries it was written from: the newest ones. */
  entriesRead: countSchema,
  /** How many entries the storyline had. */
  entriesTotal: countSchema,
  /** The last day it covers: where the newest entry it was written from ends. */
  through: dateSchema,
  writtenAt: dateTimeSchema,
});
export type BranchRecap = z.infer<typeof branchRecapSchema>;

/**
 * The answer to asking for a recap. Writing one takes a while, so the first
 * answer is usually `writing`: ask again every few seconds until it is not.
 */
export const recapStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ready'), recap: branchRecapSchema }),
  z.object({ status: z.literal('writing') }),
  /** It could not be written. `message` says why, in words for the reader. */
  z.object({ status: z.literal('failed'), message: z.string() }),
]);
export type RecapState = z.infer<typeof recapStateSchema>;

/** How a reader's device waits for a recap that is being written. */
export const RECAP_WAIT = {
  /** How long it leaves between asking. */
  everyMs: 2500,
  /** When it gives up. The recap goes on being written, and is there the next time. */
  forMs: 150_000,
} as const;

/**
 * Asks for a recap, and goes on asking while the answer is that it is being
 * written. Resolves to the recap, or to why there is none; never to
 * `writing`. Resolves to null once `stopped` says nobody is waiting any more.
 */
export async function awaitRecap(
  ask: () => Promise<RecapState>,
  stopped: () => boolean = () => false,
  pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<Exclude<RecapState, { status: 'writing' }> | null> {
  for (let waited = 0; ; waited += RECAP_WAIT.everyMs) {
    const state = await ask();
    if (stopped()) return null;
    if (state.status !== 'writing') return state;
    if (waited >= RECAP_WAIT.forMs) {
      return {
        status: 'failed',
        message: 'The recap is taking longer than usual. Try again in a moment.',
      };
    }
    await pause(RECAP_WAIT.everyMs);
    if (stopped()) return null;
  }
}

/**
 * What the sources of one statement are called: each by the name of its site,
 * and by a number too from the second source of one site on, so that no two
 * links under a statement read the same.
 */
export function sourceNames(urls: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return urls.map((url) => {
    const site = (/^[a-z]+:\/\/([^/:?#]+)/i.exec(url)?.[1] ?? url).replace(/^www\./, '');
    const nth = (seen.get(site) ?? 0) + 1;
    seen.set(site, nth);
    return nth === 1 ? site : `${site} (${nth})`;
  });
}

/**
 * The tags a drafted storyline may use, and their display names. A fixed list:
 * free-text tags drift into near-duplicates (`war`, `wars`, `conflict`).
 *
 * A tag says what a storyline is about; its realm says where it lives. So no
 * tag repeats a realm: `war`, `technology`, `science` and `history` were tags
 * until realms took their place. Regions and themes tell storylines apart
 * inside a realm, and a tag's page lists storylines from every realm.
 */
export const DRAFT_TAGS = {
  geopolitics: 'Geopolitics',
  business: 'Business',
  ai: 'AI',
  energy: 'Energy',
  climate: 'Climate',
  space: 'Space',
  'global-economy': 'Global economy',
  trade: 'Trade',
  // Regions.
  europe: 'Europe',
  'middle-east': 'Middle East',
  'south-asia': 'South Asia',
  'asia-pacific': 'Asia-Pacific',
  // Themes.
  nuclear: 'Nuclear',
  sanctions: 'Sanctions',
  antitrust: 'Antitrust',
  chips: 'Chips',
} as const;
export type DraftTag = keyof typeof DRAFT_TAGS;
const draftTagSchema = z.enum(Object.keys(DRAFT_TAGS) as [DraftTag, ...DraftTag[]]);

const httpUrlSchema = z.url({ protocol: /^https?$/ });

/** A drafted point must say where it comes from; a published point may predate that rule. */
const draftPointSchema = pointSchema.extend({
  sourceUrl: httpUrlSchema,
  otherSourceUrls: z.array(httpUrlSchema).min(1).max(NODE_LIMITS.otherSources).optional(),
});

/**
 * A person's sign-off on one drafted node: they read every point against its
 * source and found it holds. `fingerprint` is `draftNodeFingerprint` of the
 * node as it was read, so any later edit to the node voids the review.
 */
export const draftReviewSchema = z.object({
  /** The reviewer's handle on the site. */
  by: z.string().regex(/^[a-z0-9_]{3,24}$/),
  /** The day the review was done. */
  on: dateSchema,
  fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
  /** Anything the reviewer wants recorded, such as a point they could only partly confirm. */
  note: z.string().min(1).max(500).optional(),
});
export type DraftReview = z.infer<typeof draftReviewSchema>;

const draftNodeSchema = z.object({
  headline: z.string().min(1).max(NODE_LIMITS.headlineChars),
  /** The day this moment began. */
  occurredOn: dateSchema,
  /** The day it ended, when it ran for a period; otherwise null. */
  occurredUntil: dateSchema.nullable(),
  tags: z.array(draftTagSchema).min(1).max(NODE_LIMITS.tags),
  /** Oldest first. */
  points: z.array(draftPointSchema).min(3).max(NODE_LIMITS.points),
  media: z.array(mediaSchema.extend({ url: httpUrlSchema })).max(NODE_LIMITS.media),
  /** Present once a person has reviewed the node. Absent: still an AI draft. */
  review: draftReviewSchema.optional(),
});
export type DraftNode = z.infer<typeof draftNodeSchema>;

/**
 * A short fingerprint of what a reader sees in a drafted node: headline,
 * dates, tags, points and media, but not its review. Used to tell whether a
 * node changed after it was reviewed. Not a security measure: it catches
 * edits, not forgeries, which code review on the content files is for.
 */
export function draftNodeFingerprint(node: Omit<DraftNode, 'review'>): string {
  const text = JSON.stringify([
    node.headline,
    node.occurredOn,
    node.occurredUntil,
    node.tags,
    // A point with one source reads as it did before points could have more,
    // so reviews done then still stand.
    node.points.map((p) =>
      p.otherSourceUrls?.length
        ? [p.date, p.text, p.sourceUrl, p.otherSourceUrls]
        : [p.date, p.text, p.sourceUrl],
    ),
    node.media.map((m) => [m.kind, m.url, m.title]),
  ]);
  // Two 32-bit FNV-1a passes with different offsets: no crypto library, so it
  // runs the same in Node, the browser and plain scripts.
  const fnv = (seed: number) => {
    let hash = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  };
  return fnv(0x811c9dc5) + fnv(0x050c5d1f);
}

/** Whether a drafted node carries a review that still matches its content. */
export function isReviewCurrent(node: DraftNode): boolean {
  return node.review !== undefined && node.review.fingerprint === draftNodeFingerprint(node);
}

/** A link the drafter noticed between this storyline and another; resolved to node pairs later. */
const draftLinkSchema = z.object({
  /** `from`: the other storyline shaped this one. `to`: this one shaped the other. */
  direction: z.enum(['from', 'to']),
  otherSlug: slugSchema,
  /** 1-based position of the node in this storyline. */
  thisNode: z.number().int().positive(),
  /** The event in the other storyline, with its date. */
  otherEvent: z.string().min(1).max(200),
  note: z.string().min(1).max(300),
});

/**
 * One storyline as drafted for review: a file under `apps/api/content/storylines`.
 * This is how AI-drafted content enters the project until proposals exist.
 */
export const storylineDraftSchema = z.object({
  slug: slugSchema,
  title: z.string().min(1).max(60),
  /** The one realm the storyline lives in. What it touches elsewhere is carried by links. */
  realm: realmSlugSchema,
  color: colorSchema,
  /** `active`: still developing. `concluded`: over, with no "where things stand". */
  status: z.enum(['active', 'concluded']),
  /** The day the research was done. */
  draftedOn: dateSchema,
  /** Oldest first; on an active storyline the last one is where things stand. */
  nodes: z.array(draftNodeSchema).min(5).max(8),
  links: z.array(draftLinkSchema).max(12).default([]),
});
export type StorylineDraft = z.infer<typeof storylineDraftSchema>;

/** A drafted influence between two nodes: `apps/api/content/influences.json`. */
export const influenceDraftSchema = z.object({
  /** `storyline-slug#position`, the cause. */
  from: z.string().regex(/^[a-z0-9-]+#[1-9]\d*$/),
  /** `storyline-slug#position`, the effect. */
  to: z.string().regex(/^[a-z0-9-]+#[1-9]\d*$/),
  weight: z.number().gt(0).max(1),
  summary: z.string().min(1).max(240),
});
export type InfluenceDraft = z.infer<typeof influenceDraftSchema>;

/**
 * The public name of an account. Lower case only, so two handles can never
 * differ just by capitalisation.
 */
export const handleSchema = z
  .string()
  .regex(/^[a-z0-9_]{3,24}$/, '3 to 24 lower-case letters, digits or underscores');

/**
 * Which way time runs along a storyline's thread on the tree.
 * `newest_at_trunk`: where things stand sits nearest the trunk and the past
 * runs out to the tip. `newest_at_tip`: the thread grows outward, oldest at
 * the trunk. A reader's own preference; the content is the same either way.
 */
export const NODE_ORDERS = ['newest_at_trunk', 'newest_at_tip'] as const;
export const nodeOrderSchema = z.enum(NODE_ORDERS);
export type NodeOrder = z.infer<typeof nodeOrderSchema>;
/** What a reader sees before choosing, and when signed out. */
export const DEFAULT_NODE_ORDER: NodeOrder = 'newest_at_trunk';

/**
 * Whether the motes of light drifting around the crown are drawn. They are
 * decoration and carry no information, so a reader may switch them off.
 * This is what a reader sees before choosing, and when signed out.
 */
export const DEFAULT_SPARKLES = true;

/**
 * What a moderator stopped or hid, as the person it concerns is told: an
 * account that was suspended, or something of theirs that was taken down.
 */
export const restrictionSchema = z.object({
  since: dateTimeSchema,
  reason: z.string(),
});
export type Restriction = z.infer<typeof restrictionSchema>;

/** The signed-in account, as `GET /v1/me` returns it. Personal, so never cached. */
export const meSchema = z.object({
  id: idSchema,
  handle: handleSchema,
  /** Reading never needs a confirmed email address; contributing will. */
  emailVerified: z.boolean(),
  trustPoints: z.number().int(),
  nodeOrder: nodeOrderSchema,
  sparkles: z.boolean(),
  /** Whether this person decides about what others report. */
  moderator: z.boolean(),
  /** Set while the account is suspended: it can then read and delete, but add or change nothing. */
  suspension: restrictionSchema.nullable(),
  /**
   * Where to write to object to a suspension, or to something of theirs being
   * taken down. Null when whoever runs this server has named no address.
   */
  moderationEmail: z.email().nullable(),
  createdAt: dateTimeSchema,
});
export type Me = z.infer<typeof meSchema>;

/** Body of `PATCH /v1/me`: any of the things a person may change about their account. */
export const updateMeSchema = z
  .object({
    handle: handleSchema.optional(),
    nodeOrder: nodeOrderSchema.optional(),
    sparkles: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type UpdateMe = z.infer<typeof updateMeSchema>;

/** How many people one account may block. */
export const MAX_BLOCKED = 100;

/** `GET /v1/me/blocks`: the people this account blocked, by the handles they go by now. */
export const blockedListSchema = z.object({
  items: z.array(z.object({ handle: handleSchema })),
});
export type BlockedList = z.infer<typeof blockedListSchema>;

/**
 * Split of a merge overlay between the node's own branch and the incoming
 * causes, snapped to the steps the design allows (75–25, 60–40, 50–50).
 * Returns the incoming side's share.
 */
export function incomingShare(weights: readonly number[]): 0.25 | 0.4 | 0.5 {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total >= 0.45) return 0.5;
  if (total >= 0.325) return 0.4;
  return 0.25;
}

/*
 * "Add new info": the latest information about a storyline, as dated points
 * with sources, submitted as a proposal for review. It only ever lands at the
 * head of a storyline that is still running, so nodes are never renumbered.
 */

/** One point a person adds. Unlike drafted or published points, both date and source are required. */
export const newInfoPointSchema = z.object({
  date: dateSchema,
  text: z.string().trim().min(1).max(NODE_LIMITS.pointChars),
  sourceUrl: httpUrlSchema.max(2000),
});
export type NewInfoPoint = z.infer<typeof newInfoPointSchema>;

/**
 * Body of `POST /v1/nodes/:id/new-info`, where `:id` is the head node.
 * `add_to_head`: more points for where things stand now.
 * `new_node`: a new development, which would become the new head.
 */
export const newInfoSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('add_to_head'),
    points: z.array(newInfoPointSchema).min(1).max(NODE_LIMITS.points),
  }),
  z.object({
    kind: z.literal('new_node'),
    headline: z.string().trim().min(1).max(NODE_LIMITS.headlineChars),
    occurredOn: dateSchema,
    points: z.array(newInfoPointSchema).min(1).max(NODE_LIMITS.points),
  }),
]);
export type NewInfo = z.infer<typeof newInfoSchema>;

/**
 * "Suggest edit": corrections to an entry already published, on any entry of
 * any storyline. Changes points in place or adds one; never moves or inserts
 * entries, so nothing is renumbered.
 */
export const pointEditSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('change'),
    /** Position of the point in the entry, from 0. */
    index: z.number().int().min(0).max(NODE_LIMITS.points - 1),
    point: newInfoPointSchema,
  }),
  z.object({ op: z.literal('add'), point: newInfoPointSchema }),
]);
export type PointEdit = z.infer<typeof pointEditSchema>;

/** Body of `POST /v1/nodes/:id/edits`. */
export const nodeEditSchema = z.object({
  kind: z.literal('edit_node'),
  /** Why the entry is wrong or incomplete, for the reviewer. */
  reason: z.string().trim().min(1).max(500),
  edits: z.array(pointEditSchema).min(1).max(NODE_LIMITS.points),
});
export type NodeEdit = z.infer<typeof nodeEditSchema>;

/** Every kind of change a proposal can carry. */
export const proposalChangeSchema = z.union([newInfoSchema, nodeEditSchema]);
export type ProposalChange = z.infer<typeof proposalChangeSchema>;

export const proposalStatusSchema = z.enum(['open', 'accepted', 'rejected', 'withdrawn', 'conflicted']);
export type ProposalStatus = z.infer<typeof proposalStatusSchema>;

/** A suggested change waiting for review, as the API returns it to its author. */
export const proposalSchema = z.object({
  id: idSchema,
  status: proposalStatusSchema,
  authorHandle: handleSchema,
  branch: branchRefSchema,
  /**
   * The node the proposal was made against. For new information, the head at
   * the time; review checks it is still the head.
   */
  baseNodeId: idSchema,
  /** The base node's `updatedAt` when the proposal was made, to spot edits made since. */
  baseUpdatedAt: dateTimeSchema,
  change: proposalChangeSchema,
  createdAt: dateTimeSchema,
});
export type Proposal = z.infer<typeof proposalSchema>;

/*
 * Personal trees: a tree a signed-in person puts together themselves. It holds
 * public storylines they pinned and storylines they wrote. Nobody reviews it.
 * Only its owner can change it, and only its owner and the accounts they
 * share it with can read it.
 */

/** Whether a written storyline is still going. It never merges into another. */
export const writtenStatusSchema = z.enum(['active', 'concluded']);
export type WrittenStatus = z.infer<typeof writtenStatusSchema>;

/**
 * The colours a written storyline can take. A fixed list, because a thread is
 * made of light: a dark or muddy colour would not show against the sky.
 */
export const STORYLINE_COLORS = [
  '#ffcf7a',
  '#ff8f6b',
  '#ff7eb6',
  '#c08bff',
  '#6aa9ff',
  '#4fd8e8',
  '#5bd6a0',
  '#c5e86c',
] as const;
export const storylineColorSchema = z.enum(STORYLINE_COLORS);
export type StorylineColor = z.infer<typeof storylineColorSchema>;

/** What each colour is called, for a reader who cannot tell the swatches apart. */
export const STORYLINE_COLOR_NAMES: Record<StorylineColor, string> = {
  '#ffcf7a': 'Gold',
  '#ff8f6b': 'Coral',
  '#ff7eb6': 'Pink',
  '#c08bff': 'Violet',
  '#6aa9ff': 'Blue',
  '#4fd8e8': 'Cyan',
  '#5bd6a0': 'Green',
  '#c5e86c': 'Lime',
};

/** A storyline written on a personal tree, as the tree lists it. */
export const writtenStorylineSchema = z.object({
  id: idSchema,
  title: z.string(),
  color: colorSchema,
  status: writtenStatusSchema,
  nodeCount: countSchema,
});
export type WrittenStoryline = z.infer<typeof writtenStorylineSchema>;

/** A personal tree without its scene: enough to list it and to say what is on it. */
export const personalTreeSummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  /** The pinned storylines, in the order they were pinned. */
  branches: z.array(slugSchema).max(TREE_LIMITS.branches),
  /** The storylines written on it, oldest first. */
  written: z.array(writtenStorylineSchema).max(TREE_LIMITS.branches),
  /** How many accounts it is shared with. Null to anybody but its owner. */
  readerCount: countSchema.nullable(),
  /** Set when a moderator took the tree down: only its owner can then see it, and it cannot be shared. */
  takenDown: restrictionSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type PersonalTreeSummary = z.infer<typeof personalTreeSummarySchema>;

/** Storylines on a tree, pinned and written: what counts against `TREE_LIMITS.branches`. */
export const storylineCount = (tree: Pick<PersonalTreeSummary, 'branches' | 'written'>): number =>
  tree.branches.length + tree.written.length;

/** `GET /v1/me/trees`: the account's trees, oldest first. */
export const personalTreeListSchema = z.object({
  items: z.array(personalTreeSummarySchema).max(TREE_LIMITS.trees),
});
export type PersonalTreeList = z.infer<typeof personalTreeListSchema>;

/**
 * `GET /v1/me/trees/:id`: one tree with everything its scene draws. Answers
 * for the owner and for the accounts it is shared with; `tree.personal` says
 * which the caller is.
 */
export const personalTreeSchema = personalTreeSummarySchema.extend({
  tree: treeSnapshotSchema,
});
export type PersonalTree = z.infer<typeof personalTreeSchema>;

/** Body of `POST /v1/me/trees` and of `PATCH /v1/me/trees/:id`. */
export const personalTreeTitleSchema = z.object({ title: treeTitleSchema });
export type PersonalTreeTitle = z.infer<typeof personalTreeTitleSchema>;

/** One point of a written entry. A person's own note may leave out its date and its source. */
export const writtenPointSchema = z.object({
  date: dateSchema.nullable(),
  text: z.string().trim().min(1).max(NODE_LIMITS.pointChars),
  sourceUrl: httpUrlSchema.max(2000).nullable(),
});
export type WrittenPoint = z.infer<typeof writtenPointSchema>;

/**
 * What led to a written entry: an entry of another storyline, public or
 * written on the same tree. Links run one way. Nothing public ever points
 * into a personal tree.
 */
export const writtenCauseSchema = z.object({
  nodeId: idSchema,
  note: z.string().trim().max(TREE_LIMITS.causeNoteChars),
});
export type WrittenCause = z.infer<typeof writtenCauseSchema>;

/**
 * A written entry, whole: the body of `POST .../storylines/:id/nodes` and of
 * `PUT .../nodes/:id`. Entries carry no position. A storyline runs in the
 * order of their dates.
 */
export const writtenNodeSchema = z
  .object({
    headline: z.string().trim().min(1).max(NODE_LIMITS.headlineChars),
    occurredOn: dateSchema,
    occurredUntil: dateSchema.nullable().default(null),
    points: z.array(writtenPointSchema).max(NODE_LIMITS.points).default([]),
    causes: z.array(writtenCauseSchema).max(TREE_LIMITS.causes).default([]),
  })
  .refine((node) => node.occurredUntil === null || node.occurredUntil >= node.occurredOn, {
    message: 'It cannot end before it begins',
    path: ['occurredUntil'],
  })
  .refine((node) => new Set(node.causes.map((cause) => cause.nodeId)).size === node.causes.length, {
    message: 'Each cause can be named once',
    path: ['causes'],
  });
export type WrittenNode = z.infer<typeof writtenNodeSchema>;

/**
 * A written entry while its owner fills it in, on the website or in the app:
 * every field is text, and nothing has been checked yet.
 */
export interface WrittenEntryDraft {
  headline: string;
  occurredOn: string;
  /** Empty when it was over in a day. */
  occurredUntil: string;
  points: { date: string; text: string; sourceUrl: string }[];
  /** The causes, with what is needed to say which entries they are. */
  causes: (WrittenCause & Pick<NodeSummary, 'headline' | 'occurredOn'> & { storyline: string })[];
}

export const EMPTY_WRITTEN_POINT = { date: '', text: '', sourceUrl: '' };

/** An entry as it stands, ready to be changed in a form. */
export function writtenEntryDraft(node: NodeDetail): WrittenEntryDraft {
  return {
    headline: node.headline,
    occurredOn: node.occurredOn,
    occurredUntil: node.occurredUntil ?? '',
    points: node.points.map((point) => ({
      date: point.date ?? '',
      text: point.text,
      sourceUrl: point.sourceUrl ?? '',
    })),
    causes: node.incoming.map(({ fromNode, fromBranch, summary }) => ({
      nodeId: fromNode.id,
      note: summary,
      headline: fromNode.headline,
      occurredOn: fromNode.occurredOn,
      storyline: fromBranch.title,
    })),
  };
}

/**
 * The entry a filled-in form stands for. Points left blank are dropped.
 * Throws an error whose message says, to the person filling it in, the first
 * thing that is missing or wrong.
 */
export function writtenEntryFrom(draft: WrittenEntryDraft): WrittenNode {
  if (!draft.headline.trim()) throw new Error('Give the entry a headline.');
  if (!draft.occurredOn) throw new Error('Say when it happened.');
  if (draft.occurredUntil && draft.occurredUntil < draft.occurredOn) {
    throw new Error('It cannot end before it begins.');
  }
  const points = draft.points
    .map((point) => ({ ...point, text: point.text.trim(), sourceUrl: point.sourceUrl.trim() }))
    .filter((point) => point.text || point.sourceUrl || point.date);
  if (points.some((point) => !point.text)) {
    throw new Error('A point has a date or a source but no text.');
  }
  if (points.some((point) => point.sourceUrl && !/^https?:\/\/\S+\.\S+/.test(point.sourceUrl))) {
    throw new Error('A source has to be a web address starting with https://.');
  }
  const late = draft.causes.find((cause) => cause.occurredOn > draft.occurredOn);
  if (late) {
    throw new Error(`“${late.headline}” happened after this entry, so it cannot have led to it.`);
  }
  const parsed = writtenNodeSchema.safeParse({
    headline: draft.headline,
    occurredOn: draft.occurredOn,
    occurredUntil: draft.occurredUntil || null,
    points: points.map((point) => ({
      date: point.date || null,
      text: point.text,
      sourceUrl: point.sourceUrl || null,
    })),
    causes: draft.causes.map(({ nodeId, note }) => ({ nodeId, note })),
  });
  if (!parsed.success) throw new Error('Something in the form is not filled in correctly.');
  return parsed.data;
}

const writtenStorylineFieldsSchema = z.object({
  title: z.string().trim().min(1).max(TREE_LIMITS.titleChars),
  color: storylineColorSchema,
  status: writtenStatusSchema,
});

/** Body of `POST /v1/me/trees/:id/storylines`. A storyline starts with its first entry, so none is ever empty. */
export const newStorylineSchema = writtenStorylineFieldsSchema.extend({
  first: writtenNodeSchema,
});
export type NewStoryline = z.infer<typeof newStorylineSchema>;

/** Body of `PATCH /v1/me/trees/:id/storylines/:id`. */
export const updateStorylineSchema = writtenStorylineFieldsSchema
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type UpdateStoryline = z.infer<typeof updateStorylineSchema>;

/** What saving a written entry answers: where it is, and the tree as it now stands. */
export const writtenEntrySavedSchema = z.object({
  storylineId: idSchema,
  nodeId: idSchema,
  tree: personalTreeSummarySchema,
});
export type WrittenEntrySaved = z.infer<typeof writtenEntrySavedSchema>;

/** An email address, in the one spelling it is compared in. */
export const emailAddressSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/**
 * An invitation to read a tree, sent to an email address, as the tree's owner
 * sees it. It says nothing about whether the address belongs to an account,
 * nor whether whoever has it said no.
 */
export const sentInviteSchema = z.object({
  id: idSchema,
  email: z.string(),
  /** When it lapses unless it is accepted. */
  expiresAt: dateTimeSchema,
});
export type SentInvite = z.infer<typeof sentInviteSchema>;

/** `GET /v1/me/trees/:id/readers`: who the tree is shared with, for its owner. */
export const treeReadersSchema = z.object({
  items: z.array(z.object({ handle: handleSchema })).max(TREE_LIMITS.readers),
  /** The invitations that nobody has accepted yet, oldest first. */
  invited: z.array(sentInviteSchema).max(TREE_LIMITS.readers),
  /** Where the tree is on the website, to put in a message. Null when the API was not told where that is. */
  address: httpUrlSchema.nullable(),
});
export type TreeReaders = z.infer<typeof treeReadersSchema>;

/** Body of `POST /v1/me/trees/:id/invites`. */
export const newInviteSchema = z.object({ email: emailAddressSchema });
export type NewInvite = z.infer<typeof newInviteSchema>;

/** What inviting somebody answers: who the tree is shared with now, and whether they were written to. */
export const treeInvitedSchema = treeReadersSchema.extend({
  /** False when this server sends no email, or could not send this one. The invitation is open either way. */
  emailed: z.boolean(),
});
export type TreeInvited = z.infer<typeof treeInvitedSchema>;

/**
 * An invitation for an owner to send themselves, from their own mail program:
 * a `mailto:` address with the message filled in. `until` is the last day it
 * is open, already in words.
 */
export function inviteMailto({
  email,
  title,
  address,
  until,
}: {
  email: string;
  title: string;
  address: string | null;
  until: string;
}): string {
  const body = [
    `I put together a tree on Yggdrasil, “${title}”, and would like you to read it.`,
    address ? `It is here: ${address}` : 'You find it in Yggdrasil under the trees shared with you.',
    `To open it, sign in with this email address (${email}), or make an account with it and ` +
      `confirm the address. The invitation is open until ${until}.`,
  ].join('\r\n\r\n');
  // The address is part of the path, where everything but its @ has to be escaped.
  const to = encodeURIComponent(email).replace('%40', '@');
  const subject = encodeURIComponent('A tree I would like to share with you');
  return `mailto:${to}?subject=${subject}&body=${encodeURIComponent(body)}`;
}

/** A tree somebody shared with the signed-in account, as a list shows it. */
export const sharedTreeSchema = z.object({
  id: idSchema,
  title: z.string(),
  ownerHandle: handleSchema,
  storylineCount: countSchema,
  updatedAt: dateTimeSchema,
  /** The account has not been told about it yet; see `seenTreesSchema`. */
  isNew: z.boolean(),
});
export type SharedTree = z.infer<typeof sharedTreeSchema>;

/**
 * An invitation to read a tree, as the person who got it sees it. Accepting
 * it is up to them, because it shows the tree's owner the handle that goes
 * with the email address they wrote to.
 */
export const treeInvitationSchema = z.object({
  /** The tree's id. An address has at most one invitation to a tree. */
  id: idSchema,
  title: z.string(),
  ownerHandle: handleSchema,
  expiresAt: dateTimeSchema,
  isNew: z.boolean(),
});
export type TreeInvitation = z.infer<typeof treeInvitationSchema>;

/** `GET /v1/me/shared-trees`. */
export const sharedTreeListSchema = z.object({
  /** Most recently changed first. */
  items: z.array(sharedTreeSchema),
  /** Invitations to the account's confirmed email address that it has not answered. */
  invitations: z.array(treeInvitationSchema),
});
export type SharedTreeList = z.infer<typeof sharedTreeListSchema>;

/** Body of `POST /v1/me/shared-trees/seen`: the trees and invitations the person has now been told about. */
export const seenTreesSchema = z.object({ ids: z.array(idSchema).min(1).max(100) });
export type SeenTrees = z.infer<typeof seenTreesSchema>;

/** Body of `POST /v1/me/shared-trees/:id/report`. */
export const treeReportSchema = z.object({
  reason: z.string().trim().min(1).max(TREE_LIMITS.reportChars),
});
export type TreeReport = z.infer<typeof treeReportSchema>;

/*
 * The community tab: personal trees their owners chose to make public. What
 * is published is a frozen copy, so what people liked and answered does not
 * change under them; the owner publishes again to replace it. The public
 * storylines pinned to it stay live. Nobody reviews a tree before it appears.
 */

/** How the community tab can be ordered. */
export const COMMUNITY_SORTS = ['newest', 'likes'] as const;
export const communitySortSchema = z.enum(COMMUNITY_SORTS);
export type CommunitySort = z.infer<typeof communitySortSchema>;

/** What its owner says about a tree when they publish it: the body of `PUT /v1/me/trees/:id/publication`. */
export const publishTreeSchema = z.object({
  about: z.string().trim().max(COMMUNITY_LIMITS.aboutChars),
  /** The realm it is closest to, to be found under. Null when none fits. */
  realm: realmSlugSchema.nullable(),
});
export type PublishTree = z.infer<typeof publishTreeSchema>;

/** A published tree as the community tab lists it. */
export const communityCardSchema = z.object({
  /** The published copy's own id, which is not that of the tree it was made from. */
  id: idSchema,
  title: z.string(),
  about: z.string(),
  realm: realmSlugSchema.nullable(),
  authorHandle: handleSchema,
  /** What is on it: the pinned storylines and then the written ones. */
  storylines: z.array(branchRefSchema.pick({ title: true, color: true, written: true })),
  likeCount: countSchema,
  commentCount: countSchema,
  /** When it first appeared, and when its owner last replaced the copy. */
  publishedAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type CommunityCard = z.infer<typeof communityCardSchema>;

/** Query string of `GET /v1/community`. */
export const communityQuerySchema = z.object({
  sort: communitySortSchema.default('newest'),
  realm: realmSlugSchema.optional(),
  cursor: z.string().max(200).optional(),
});
export type CommunityQuery = z.infer<typeof communityQuerySchema>;

export const communityPageSchema = z.object({
  items: z.array(communityCardSchema),
  nextCursor: z.string().nullable(),
});
export type CommunityPage = z.infer<typeof communityPageSchema>;

/** `GET /v1/community/:id`: a published tree with everything its scene draws. */
export const communityTreeSchema = z.object({
  card: communityCardSchema,
  /** The storylines written on it, oldest first. */
  written: z.array(writtenStorylineSchema).max(TREE_LIMITS.branches),
  tree: treeSnapshotSchema,
});
export type CommunityTree = z.infer<typeof communityTreeSchema>;

/** `GET /v1/me/trees/:id/publication`: the public copy of one's own tree. */
export const publicationSchema = z.object({
  /** Null while there is none. */
  card: communityCardSchema.nullable(),
  /** Set when a moderator took the copy down: nobody can read it, and it cannot be published again. */
  takenDown: restrictionSchema.nullable(),
});
export type Publication = z.infer<typeof publicationSchema>;

/** Whether the signed-in account likes a published tree, and how many do. */
export const communityLikeSchema = z.object({ liked: z.boolean(), likeCount: countSchema });
export type CommunityLike = z.infer<typeof communityLikeSchema>;

/** Body of `POST /v1/me/community/:id/comments`. Plain text; nothing in it is read as markup. */
export const newCommentSchema = z.object({
  text: z.string().trim().min(1).max(COMMUNITY_LIMITS.commentChars),
});
export type NewComment = z.infer<typeof newCommentSchema>;

export const commentSchema = z.object({
  id: idSchema,
  authorHandle: handleSchema,
  text: z.string(),
  createdAt: dateTimeSchema,
});
export type Comment = z.infer<typeof commentSchema>;

/** `GET /v1/community/:id/comments`, newest first. */
export const commentPageSchema = z.object({
  items: z.array(commentSchema),
  nextCursor: z.string().nullable(),
});
export type CommentPage = z.infer<typeof commentPageSchema>;

/**
 * `GET /v1/me/community/:id/taken-down-comments`: the account's own comments
 * on a published tree that a moderator took down, so that it learns of it.
 */
export const takenDownCommentsSchema = z.object({
  items: z.array(commentSchema.extend({ takenDown: restrictionSchema })),
});
export type TakenDownComments = z.infer<typeof takenDownCommentsSchema>;

/**
 * `GET /v1/branches`: every storyline a person can pin, for choosing from.
 * Merged threads are left out; they come along with the storyline they
 * flowed into.
 */
export const branchListSchema = z.object({
  items: z.array(branchStatsSchema),
});
export type BranchList = z.infer<typeof branchListSchema>;
export type BranchStats = z.infer<typeof branchStatsSchema>;

/*
 * Moderation: what people report, and what a moderator decides about it. Only
 * moderators can ask for any of this.
 */

/** The kinds of thing that can be reported and taken down. */
export const SUBJECT_KINDS = ['shared_tree', 'community_tree', 'community_comment'] as const;
export const subjectKindSchema = z.enum(SUBJECT_KINDS);
export type SubjectKind = z.infer<typeof subjectKindSchema>;

/** How long the reason for a decision may be. */
export const DECISION_REASON_CHARS = 500;

/** Somebody's account, as a moderator sees it. */
export const moderatedAccountSchema = z.object({
  id: idSchema,
  handle: handleSchema,
  suspension: restrictionSchema.nullable(),
});
export type ModeratedAccount = z.infer<typeof moderatedAccountSchema>;

export const moderationReportSchema = z.object({
  id: idSchema,
  /** The handle of whoever reported it. The owner of what was reported is never told. */
  reporter: handleSchema.nullable(),
  reason: z.string(),
  createdAt: dateTimeSchema,
});
export type ModerationReport = z.infer<typeof moderationReportSchema>;

/** One thing people reported, with every report of it that is still open. */
export const reportedSubjectSchema = z.object({
  kind: subjectKindSchema,
  id: idSchema,
  /** What it was called when it was last reported. */
  title: z.string(),
  owner: moderatedAccountSchema.nullable(),
  /** Oldest first. */
  reports: z.array(moderationReportSchema),
});
export type ReportedSubject = z.infer<typeof reportedSubjectSchema>;

/** `GET /v1/moderation/queue`: what waits for a decision, the longest waiting first. */
export const moderationQueueSchema = z.object({
  items: z.array(reportedSubjectSchema),
  /** Whether more reports wait than are listed here. */
  more: z.boolean(),
});
export type ModerationQueue = z.infer<typeof moderationQueueSchema>;

/** What can be decided about something that was reported. */
export const subjectActionSchema = z.enum(['dismiss', 'take_down', 'put_back']);
export type SubjectAction = z.infer<typeof subjectActionSchema>;

/** What can be decided about an account. */
export const accountActionSchema = z.enum(['suspend', 'reinstate']);
export type AccountAction = z.infer<typeof accountActionSchema>;

/** A decision as it was recorded. Never changed afterwards: undoing one is another decision. */
export const decisionSchema = z.object({
  id: idSchema,
  action: z.union([subjectActionSchema, accountActionSchema]),
  reason: z.string(),
  /**
   * The handle of the moderator who decided. Null once their account is gone,
   * and for what no moderator decided: a suspension that came back with a
   * person who had deleted the suspended account.
   */
  moderator: handleSchema.nullable(),
  /** Whose thing or whose account it was about. */
  account: moderatedAccountSchema.nullable(),
  /** What it was about. Null for a decision about the account itself. */
  subject: z.object({ kind: subjectKindSchema, id: idSchema, title: z.string() }).nullable(),
  createdAt: dateTimeSchema,
});
export type Decision = z.infer<typeof decisionSchema>;

/** `GET /v1/moderation/decisions`, newest first. */
export const decisionListSchema = z.object({
  items: z.array(decisionSchema),
  /** Hand back as `before` for the ones decided earlier. */
  nextBefore: dateTimeSchema.nullable(),
});
export type DecisionList = z.infer<typeof decisionListSchema>;

export const decisionsQuerySchema = z.object({ before: dateTimeSchema.optional() });
export type DecisionsQuery = z.infer<typeof decisionsQuerySchema>;

/** A piece of what somebody wrote, laid out for reading: an entry on a tree, or a comment. */
export const subjectBlockSchema = z.object({
  /** What it is part of, such as the title of its storyline. */
  part: z.string().nullable(),
  heading: z.string().nullable(),
  date: dateSchema.nullable(),
  lines: z.array(
    z.object({
      text: z.string(),
      date: dateSchema.nullable(),
      sourceUrl: z.string().nullable(),
    }),
  ),
});
export type SubjectBlock = z.infer<typeof subjectBlockSchema>;

/**
 * A report as the page for one reported thing lists it, with what became of
 * the copy that was taken of the thing when it was reported: `same` when the
 * thing still reads as it did then, `changed` when it does not or is gone, and
 * `none` when no copy was kept, as for reports from before copies were.
 */
export const reviewedReportSchema = moderationReportSchema.extend({
  copy: z.enum(['same', 'changed', 'none']),
});
export type ReviewedReport = z.infer<typeof reviewedReportSchema>;

/**
 * `GET /v1/moderation/reports/:id/copy`: what a reported thing said at the
 * moment of one report, whatever its owner did to it afterwards.
 */
export const reportCopySchema = z.object({
  title: z.string(),
  takenAt: dateTimeSchema,
  blocks: z.array(subjectBlockSchema),
});
export type ReportCopy = z.infer<typeof reportCopySchema>;

/** `GET /v1/moderation/subjects/:kind/:id`: everything a moderator needs to decide. */
export const subjectReviewSchema = reportedSubjectSchema.extend({
  /** The reports that wait for a decision, oldest first. */
  reports: z.array(reviewedReportSchema),
  /** The latest reports that were decided about, newest first: what to go by when somebody objects. */
  closed: z.array(reviewedReportSchema),
  /** The thing as it stands now. Null when its owner deleted it. */
  current: z
    .object({
      title: z.string(),
      takenDown: restrictionSchema.nullable(),
      changedAt: dateTimeSchema,
      blocks: z.array(subjectBlockSchema),
    })
    .nullable(),
  /** Earlier decisions about it or about its owner, newest first. */
  decisions: z.array(decisionSchema),
});
export type SubjectReview = z.infer<typeof subjectReviewSchema>;

const decisionReasonSchema = z.string().trim().max(DECISION_REASON_CHARS).default('');
const NEEDS_REASON = { message: 'Say why: the person is shown it', path: ['reason'] };

/** Body of `POST /v1/moderation/subjects/:kind/:id/decisions`. */
export const subjectDecisionSchema = z
  .object({ action: subjectActionSchema, reason: decisionReasonSchema })
  .refine((body) => body.action !== 'take_down' || body.reason !== '', NEEDS_REASON);
export type SubjectDecision = z.infer<typeof subjectDecisionSchema>;

/** Body of `POST /v1/moderation/accounts/:id/decisions`. */
export const accountDecisionSchema = z
  .object({ action: accountActionSchema, reason: decisionReasonSchema })
  .refine((body) => body.action !== 'suspend' || body.reason !== '', NEEDS_REASON);
export type AccountDecision = z.infer<typeof accountDecisionSchema>;
