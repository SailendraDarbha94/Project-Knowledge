# Architecture

Status: December 2026. Sections 1–2 describe what is built. Sections 3–8 are
recommendations and designs that are **not built yet**.

## 1. What is built

| Piece | State |
| --- | --- |
| World tree landing scene (space backdrop, trunk, branches, twigs, roots with tags) | Built |
| Camera that follows the URL: tree → storyline → node → tag | Built |
| Node overlay, 75% × 75%, with heading, chronology, questions, media | Built |
| Split overlay when another storyline flows in (50/50, 60/40, 75/25) | Built |
| Tag view with horizontal strip and three sort orders | Built |
| Read API, versioned, validated, cache headers, keyset paging | Built, 8 tests |
| Accounts: sign up, sign in, email confirmation, password reset, choosing a handle | Built, 8 tests. Tried in the browser against the Firebase Auth emulator only, never against a real Firebase project |
| Content: 13 storylines drafted by AI research agents (104 nodes, 486 points, each with a source) | Built. **Not reviewed by a person.** Labelled "AI-drafted, not yet reviewed" on the site. Where an agent could not open a page it relied on search-result text, and the search allowance ran out partway, so coverage is uneven |
| Concluded storylines (wars that ended), shown without a "where things stand" | Built |
| Sources shown as a link on every point | Built |
| Checks for drafted content: format and sourcing rules, and that cited addresses exist | Built. They do not check that a source says what the point claims |
| AI fact-check of the drafts (3 December 2026) | Done once, in two passes, by Sonnet agents that opened each cited page. Claims about 2026: 131 points checked, 83 held, 46 corrected or given a better source, 2 unconfirmed. Earlier years: 397 points checked, 279 held, 113 corrected or given a better source, 5 unconfirmed. These counts include a fourteenth storyline, Return to the Moon, which was removed afterwards. Nothing was found to be invented; the usual faults were a wrong date or figure, a claim the source does not make, or a contested claim stated as fact. Some confirmations rest on search-result text where a page would not open. This is still not review by a person |
| Demo fixture | Kept for the tests only (`CONTENT_SET=demo`) |
| Asking and answering, proposals, votes, watchers, bookmarks, trust changes, AI checks, the "Add new info" form | **Not built.** The button is a disabled stub. An account can exist but cannot do anything yet |
| Rate limits | **Not built**, including on sign-in routes |
| Real Postgres path (`DATABASE_URL`, `db:seed`) | Written, never run against a real server |

### How a request flows

```
browser ── HTML/RSC ──> Next.js (apps/web) ── JSON ──> NestJS (apps/api) ──> Postgres
   │                        'use cache', 1 min             s-maxage=30, SWR=300
   └── WebGL scene loads after the text, stays mounted across navigations
```

- Every screen is a real URL: `/`, `/b/[slug]`, `/n/[id]`, `/t/[slug]?sort=`. The 3D
  canvas lives in the root layout and never unmounts; a navigation only changes the
  camera pose. Links are shareable, the back button works, and the text is in the HTML
  for search engines and screen readers.
- The API contract lives in `packages/shared` as Zod schemas. Both sides import it.
- Sign-in is Firebase Authentication. The browser signs in with Firebase and sends
  the resulting ID token as `Authorization: Bearer` to `/api/v1/me` on the site's own
  origin, which Next forwards to the API. The API verifies the token against Google's
  public keys (it holds no Firebase secret) and creates the `users` row on the first
  request. Firebase keeps the email address and password; the API never sees them.
- With no Firebase project configured, sign-in is off and everything else works.
- Tree layout is computed in the browser by a pure, deterministic function
  (`layout.ts`), so the same data always draws the same tree.

## 2. The model

| Concept | Meaning |
| --- | --- |
| **Storyline** (`branches`) | One story. `active` ones are still developing and `concluded` ones are over; both rise from the trunk. `merged` ones ended by flowing into another storyline and are drawn as twigs |
| **Provenance** (`nodes.provenance`) | Where a node's content came from: `demo` (invented), `ai_draft` (written by AI, unreviewed) or `reviewed`. The site tells readers which they are looking at |
| **Node** (`nodes`) | One moment in a storyline. `seq` 1 is the oldest; the highest is the head, which is the live edge only while the storyline is `active` |
| **Influence** (`influences`) | "This node in storyline A shaped that node in storyline B", with a weight from 0 to 1 and a one-line summary |
| **Tag** (`tags`) | A root of the tree. Clicking it lists the storylines under it |

Rules the schema enforces or the service assumes:

- An influence must point forward in time. That makes the graph acyclic by
  construction, so no cycle detection is needed at read time.
- The split ratio is the summed weight of incoming influences, snapped to three
  buckets (`incomingShare` in `packages/shared`).
- Content limits are in `NODE_LIMITS`: headline 140 characters, 8 points of 320
  characters, 6 media items, 5 tags. This is my proposed answer to "how much can an
  overlay hold": at these limits everything fits the 75% overlay on a laptop without the
  page itself scrolling. More than that is a sign the node should be split.
- Counters (`node_count`, `watcher_count`, `updates_7d`, `upvotes`, `question_count`)
  are stored on the row, never counted at read time.

## 3. Where I changed or would change your plan

| Your idea | What I did or recommend | Why |
| --- | --- | --- |
| Stock space photo as background | Procedural nebula, stars and asteroids drawn by the GPU | No licence to clear, no multi-megabyte image on the critical path, and it has real depth when the camera moves |
| AI removes false statements and docks trust automatically | AI **flags** with citations; a moderator or reviewer quorum confirms; trust changes only on confirmation; every decision can be appealed | Models are confidently wrong often enough that automatic punishment on war and politics topics will hit correct users. That destroys trust in the product faster than a wrong bullet does. Automatic action is reasonable only for spam, abuse and broken links |
| Split ratio "based on how affected the tags are" | An explicit weight on each influence, set by the people proposing the link | Tag overlap is a poor proxy: two war stories share every tag and still barely affect each other. A stated weight is reviewable and disputable |
| A branch "merging" into a node | Two separate things: an **influence** (both storylines continue, like Iran → inflation) and a **merge** (the incoming storyline ends there) | Your Iran example is the first kind. Treating it as a merge would end the Iran storyline |
| Trust "rating of 1 with 100 points" | One integer balance per user plus an append-only ledger of every change with its reason | A ledger makes deductions explainable, reversible on appeal and auditable. Levels can be derived from the balance |
| The whole tree on the landing page | A capped snapshot: 24 most active storylines, 8 newest nodes each, 12 tags | A tree with 5,000 branches is unreadable and unrenderable. Everything else is reachable through tags, search and paging |
| NestJS on Fastify | Kept as you asked | Nest 12's docs now favour its own Node adapter and claim a few percent more throughput. The database and cache decide this system's speed, not the HTTP adapter, so it is not worth deviating |
| Current date on the head node | "As of" the date the node was last updated (decided, built) | Today's date on a node last edited a week ago implies freshness it does not have |

## 4. Community features: proposed design

### Tables to add

| Table | Purpose |
| --- | --- |
| `users` (built) | One row per account, keyed by `firebase_uid`. Holds the handle, the trust balance and a copy of "email confirmed". Firebase Authentication holds identities and sessions, so there are no tables for them |
| `answers` | Replies to `questions` |
| `votes` (`user_id`, `subject_type`, `subject_id`, `value`) | One row per user per subject, unique. Counters updated asynchronously |
| `watches` (`user_id`, `branch_id`) | Watch list, capped per user |
| `bookmarks` (`user_id`, `node_id`) | Saved nodes |
| `node_revisions` | Immutable snapshot of a node's content after every accepted change. `nodes` holds the current one and a `revision` number |
| `proposals` | A suggested change: edit node, add node, split node, merge nodes, add or reweight an influence, retag. Carries `base_revision` and a JSON patch |
| `proposal_reviews` | Approve or request changes, with the reviewer's trust at that moment |
| `flags` | Raised by AI or users: subject, claim, verdict, confidence, sources, status |
| `trust_ledger` | Append-only: user, delta, reason, linked flag or proposal, who decided |
| `branch_moderators` | Who can merge and resolve flags on a storyline |
| `node_redirects` | Old node id → new node id after a split or merge, so links never break |
| `outbox` | Events written in the same transaction as the change they describe |

### Proposals, GitHub style

1. A user opens a proposal against a node at `base_revision`.
2. An AI pass runs in the background: checks each new claim against the cited sources
   and attaches findings. It never blocks or merges.
3. Reviewers approve. The threshold is trust-weighted and higher on protected
   storylines.
4. Merge is one transaction: check `nodes.revision = base_revision`, write the new
   content, insert a `node_revisions` row, bump the revision, write an outbox event.
   If the revision moved, the proposal is marked conflicted and must be rebased.
5. A worker reads the outbox: purges caches, updates counters, notifies watchers.

Splitting a node needs later nodes renumbered because `(branch_id, seq)` is unique.
Do it in the merge transaction, or replace `seq` with a sparse sort key before this
feature ships. Decide before writing the proposals code.

### "Add new info"

The button on a node opens a form: the latest information, as dated points, each with
a source. Submitting it creates a proposal against that storyline (a new node, or an
edit to the head node) and it goes through the same review as any other proposal.
There is no separate "request" queue. Sources are required, not optional.

### Day-one content

Until there is a community, storylines are drafted by AI. The same rules should apply
to it as to a person: every point carries a source, the draft is stored as a proposal
with its author recorded as AI, and published nodes that no person has reviewed say
so. Without that provenance there is no way later to tell reviewed content from
unreviewed, or to find and recheck what one bad run produced.

What is built is the first half of that. Sonnet research agents each drafted one
storyline to the brief in `apps/api/content/README.md`. Drafts are files in the
repository, not proposals, because proposals do not exist yet; the API loads them into
an empty database. Every point has a source, every node is stored as `ai_draft`, and
the site says so on the header and on each node. No votes, watchers or questions are
invented for them. A second set of agents then checked every point against its cited page (the brief is
in the same file) and corrected about three in ten, mostly dates, figures and who
said what. Still missing: a person reading each point against its source, a way to
mark a node `reviewed`, and moving drafts into proposals once those exist.

### Trust

- Capabilities unlock at thresholds: ask, answer, propose, review, moderate.
- Points come from accepted proposals and upheld flags, and go on confirmed
  falsehoods and rejected spam. Every change is a ledger row.
- New accounts are rate limited regardless of points.
- "Verified" means a confirmed email address. That is cheap to create in bulk, so
  the rate limits above, blocking disposable email domains, and requiring earned
  points (not just verification) before a vote or review counts carry the weight.

### Watching

The landing page stays one cached document for everyone. After it paints, the browser
asks `/v1/me` (built, without a watch list yet) for the watch list and flies the camera to the first watched storyline's
head. Personal data is never rendered into shared HTML.

## 5. Scale and reliability

- **Reads are public and cacheable.** Three layers absorb them before Postgres: the
  CDN, Next's data cache (1 minute), and the API's `s-maxage=30,
  stale-while-revalidate=300`. A traffic spike on a breaking story mostly never
  reaches the database.
- **Writes go to one Postgres primary.** Side effects go through the transactional
  outbox and a queue, so a slow AI call or a notification burst cannot fail or slow a
  merge.
- **Counters** are updated in batches by a worker and reconciled nightly against the
  source rows.
- **Paging is keyset everywhere**, never `OFFSET`. Cursors are opaque.
- **The tree snapshot** is one query set today. When it gets expensive, precompute it
  on change and store it, and move layout to the server so every client, including
  the native apps, gets positions instead of computing them.
- **Search**: Postgres full-text first. A dedicated engine only when that hurts.
- **Abuse**: per-user and per-IP rate limits at the edge, slow mode and protection
  levels per storyline for breaking news, and a moderation queue.
- **Operations**: OpenTelemetry traces across web → API → database, structured logs,
  `/health` already checks the database, point-in-time recovery on the database, and
  expand-then-contract migrations so deploys never need downtime.
- **Security**: all input validated by the shared schemas, node text stored as plain
  text (no HTML), media limited to an allowlist of hosts, a strict CSP, and any
  server-side fetching of user-supplied URLs protected against SSRF.

## 6. Edge cases

| Case | Handling |
| --- | --- |
| One event belongs to two storylines | One canonical node, linked by an influence. Never duplicate the text |
| Cycles | Impossible while influences must point forward in time. Same-day events need a tiebreak rule |
| New facts about an old event | Insert a node mid-storyline. Needs the renumbering decision above |
| Node split or merged | `node_redirects` keeps old URLs and bookmarks working |
| A storyline forks | A new storyline with an influence from the fork point |
| A merged storyline restarts | Flip it back to `active`; it grows from the trunk again |
| Imprecise or ranged dates | `occurred_on` and `occurred_until` exist. A precision field (day, month, year) is still needed |
| Time zones | Event dates are calendar dates. "Today" is computed in the reader's browser |
| Contested facts | Mark a point as disputed and show both sourced positions. Deleting one side invites an edit war |
| Edit wars on breaking news | Protection levels, slow mode, higher review threshold |
| Deleted accounts | Anonymise authorship, keep revisions and ledger rows |
| Link rot, removed videos | Store an archive link with every source. Check links periodically |
| Image rights | Images will be uploaded to Firebase storage (decided). That brings licensing, moderation and illegal-content scanning duties, so the rules need settling before uploads open. Videos stay as links |
| Defamation and takedowns | A takedown path with an audit trail. Get legal advice before launch |
| Tag sprawl (`war`, `wars`, `conflict`) | Curated tags with aliases and merges. No free-text tags |
| Many incoming influences on one node | Show the strongest three, link to the rest. The UI currently shows all |
| Storylines longer than 8 nodes | Only the newest 8 are drawn. The API pages back; the scene does not draw older ones yet. Drafted storylines are capped at 8 nodes for now |
| Many storylines on the tree | Names show only for the thread being pointed at, so they cannot collide. With 13 the crown is full; past about 20 the tree needs paging or grouping |
| A cited page disappears, or never existed | `check-links.mjs` finds addresses that answer 404. Two were found in the first drafts and the claims resting on them were removed. Sites that block automated visitors cannot be checked this way |
| No WebGL, weak GPU | The text is server-rendered and readable, but there is no 2D fallback tree and no automatic quality reduction yet |
| Colour-blind readers | Storylines are also labelled, but the split overlay leans on colour. Needs a second cue |
| Reduced-motion preference | Honoured: camera moves and overlay animations become instant |
| Cache stampede when a hot page expires | Stale-while-revalidate serves the old copy while one request refreshes it |
| Next keeps hidden routes mounted | Handled: the overlay resets its closing state when hidden |

## 7. Deployment for fast loads worldwide

What makes this fast everywhere is that almost every byte can sit at the edge:

1. **HTML.** Public routes prerender a static shell and stream the rest, with
   `s-maxage` and `stale-while-revalidate` already set. A CDN that respects those
   serves them from the nearest point of presence.
2. **JavaScript.** About 210 KB gzip for the app and framework, plus a 300 KB gzip
   chunk for the 3D scene that loads after the text is readable. All hashed and
   cacheable for a year. One known saving: `@react-three/postprocessing` drags in an
   ambient-occlusion library that is not used.
3. **API reads.** Cacheable at the edge with the headers already sent.
4. **Personal data.** Fetched by the browser after paint, never cached.
5. **Purge on publish.** A merged proposal must revalidate the Next cache tag and
   purge the CDN for that node, storyline and tag. Without it, readers wait out the
   TTL.

### Recommended path

Start in **one region with a CDN in front**, then add regions when measurements say
so. With reads served from the edge, a single origin region carries a long way, and
multi-region writes are the most expensive thing to get right.

| Layer | Start with | Add when needed |
| --- | --- | --- |
| Web | A host that runs Next natively at the edge, or containers running `next start` behind a CDN | Origins in 2–3 regions |
| API | Containers in the same region as the database | Instances in each region reading from the nearest replica |
| Database | Firebase's Postgres (SQL Connect, on Cloud SQL) with point-in-time recovery, reached through `DATABASE_URL` | Read replicas per region. Writes still go to the one primary |
| Sign-in | Firebase Authentication | |
| Cache and queue | Managed Redis: Next cache handler, rate limits, job queue | |
| Media | Cloud Storage for Firebase behind the CDN | |

If you self-host Next on more than one instance, three things are required, all from
Next's own self-hosting guide: a shared cache handler so instances do not serve
different versions of a page, a fixed `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, and a
`deploymentId` for version-skew protection. The CDN must keep the `_rsc` query
parameter in its cache key and forward the `rsc` header, or client navigation breaks.

After a write, a reader in a far region may hit a replica that is behind. Route that
user's reads to the primary for a few seconds after their own write.

### Measure, then tune

- Budget: Largest Contentful Paint under 2.5 s at the 75th percentile on a mid-range
  phone on 4G. Collect real-user web vitals by country from day one.
- Lower the render resolution and drop bloom automatically on weak GPUs. Not built.
- The pictures inside nodes will outweigh everything above once real content exists.
  Serve them resized and in modern formats, lazily.

## 8. Native apps later

- The API is plain versioned JSON, so Kotlin and Swift clients can be generated from
  an OpenAPI document derived from the shared schemas. Not generated yet.
- Sign-in is already token-based: the API accepts a Firebase ID token as a bearer
  token and uses no cookies. Firebase has Kotlin and Swift SDKs that produce the
  same token, so the apps need nothing new from the API.
- The 3D tree is the expensive part to port. Moving layout to the API (section 5)
  means each app only has to draw curves and points it is handed.

## 9. Decisions and open questions

Decided on 3 December 2026:

| Question | Decision |
| --- | --- |
| What does "verified user" mean? | A confirmed email address |
| Where does content come from on day one? | Drafted by AI, for now |
| What does "Request new info" do? | It becomes "Add new info": a form for the latest information with sources, submitted for community review |
| Head node date | "As of" its last update, not today's date |
| First storylines | Russia–Ukraine war, the Iran conflict, the AI race, energy transition, World War I, World War II, India–Pakistan wars, Vietnam War, Microsoft, Apple, Google, Yahoo, Meta. Return to the Moon was drafted too and then dropped |
| Names on the tree | Storyline and tag names appear only when their thread or root is pointed at, or reached with the keyboard, so the tree is not crowded. On a touch screen a tap opens the storyline or tag, which names it |
| Build order | Accounts first, then AI-drafted content |
| Who drafts the AI content | Sonnet sub-agents |
| Sign-in | Firebase Authentication, email and password with email verification |
| Database | Postgres, hosted by Firebase (SQL Connect, which runs on Cloud SQL). The API connects to it directly with `DATABASE_URL`; SQL Connect's own query layer is not used. Firestore was considered and set aside: the model is relational, and its direct-from-client strengths go unused behind an API |
| Images | Cloud Storage for Firebase. Needs the pay-as-you-go Blaze plan |
| Videos | Stay as YouTube links. Hosting video means transcoding, download costs and harder moderation |

Still open:

1. **May the AI ever remove content by itself?** I recommend only for spam and abuse.
2. **Who reviews AI-drafted content before a community exists?** Until someone does,
   it is unreviewed and is labelled that way. This now applies to all 13 storylines.
3. **Scope:** current affairs only, or any knowledge with a timeline? It changes date
   precision and what "live" means.
4. **Neutrality and sourcing rules for wars and politics**, and who the first
   moderators are. This is a policy and legal question more than a technical one.
5. **Languages.** A global audience suggests translation, which multiplies content
   and moderation.
