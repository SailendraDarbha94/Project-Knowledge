# Architecture

Status: December 2026. Sections 1–2 describe what is built. Sections 3–8 and 10 are
recommendations and designs that are **not built yet**, except where they say so.
Section 11 is built.

## 1. What is built

| Piece | State |
| --- | --- |
| World tree landing scene (space backdrop, trunk, branches, twigs, roots with tags) | Built |
| Realms: every storyline lives in one realm, each realm has its own tree, and the landing page is a "Now" tree of the most recently active storylines of every realm | Built (5 December 2026), 9 tests, and tried in a browser against the drafted storylines. Three realms: War and conflict (6 storylines), Technology (6), Economy (1). A header switcher moves between trees. A node with a link into a realm its tree does not show carries a ring in that realm's colour, and since 26 December 2026 a thread runs from it to that realm's tree (next row). Section 10 has the design and what comes next. The storage tests pass against the Firestore emulator with the new field. **The real project's Firestore has not been seeded again**: the storylines stored there have no realm until `db:seed` is run, and until then they show only on the Now tree |
| Links between realms, drawn as threads between trees | Built (26 December 2026) in the API, the website and the mobile app. 1 API test and more in 3 others, 13 for the layout and the scene, 5 for touches in the app. Looked at in a browser on the War, Technology, Economy and Now trees against the drafted storylines, on a wide screen and at phone size, with the pointer on both ends of a thread, and in the app's browser preview with a tap on an event over there. **Not on a phone.** Section 10 has the detail |
| Camera that follows the URL: tree → storyline → node → tag | Built |
| Node overlay, 75% × 75%, with heading, chronology, questions, media | Built |
| Split overlay when another storyline flows in (50/50, 60/40, 75/25) | Built |
| Tag view with horizontal strip and three sort orders | Built. A tag's page lists storylines from every realm; reached from a realm's tree, that realm's come first |
| Read API, versioned, validated, cache headers, keyset paging | Built, 8 tests |
| Accounts: sign up, sign in, email confirmation, password reset, choosing a handle | Built, 8 tests. Signing up, the confirmation email and choosing a handle were also tried once against the real Firebase project (3 December 2026). Password reset has only been tried against the Auth emulator |
| Content: 13 storylines drafted by AI research agents (104 nodes, 486 points, each with a source) | Built. **Not reviewed by a person.** Labelled "AI-drafted, not yet reviewed" on the site. Where an agent could not open a page it relied on search-result text, and the search allowance ran out partway, so coverage is uneven |
| Concluded storylines (wars that ended), shown without a "where things stand" | Built |
| Human review of drafted nodes: `review.mjs` walks a person through each node and records their sign-off in the file; the site shows reviewed nodes as checked by a person | Built, 4 tests. No node reviewed yet. Review happens in a terminal, not on the site |
| CI: type check, tests and content check on every pull request and push to `main` | Built (`.github/workflows/ci.yml`). The Firestore emulator tests are not in it |
| Sources shown as a link on every point | Built |
| Checks for drafted content: format and sourcing rules, and that cited addresses exist | Built. They do not check that a source says what the point claims |
| AI fact-check of the drafts (3 December 2026) | Done once, in two passes, by Sonnet agents that opened each cited page. Claims about 2026: 131 points checked, 83 held, 46 corrected or given a better source, 2 unconfirmed. Earlier years: 397 points checked, 279 held, 113 corrected or given a better source, 5 unconfirmed. These counts include a fourteenth storyline, Return to the Moon, which was removed afterwards. Nothing was found to be invented; the usual faults were a wrong date or figure, a claim the source does not make, or a contested claim stated as fact. Some confirmations rest on search-result text where a page would not open. This is still not review by a person |
| Demo fixture | Kept for the tests only (`CONTENT_SET=demo`) |
| "Add new info" form | Built, 9 tests, and tried in a browser against the Auth emulator (5 December 2026). On the newest entry of a running storyline, a signed-in account with a confirmed email adds dated, sourced points to that entry or proposes a new development. Each submission is stored as an open proposal (`proposals` collection) and changes nothing readers see. At most 5 open proposals per account. Older entries and ended storylines do not have the button. In the mobile app since 25 December 2026 |
| "Suggest edit" form | Built, 6 tests, and tried in a browser against the Auth emulator (5 December 2026). On every entry, including those of storylines that are over, a signed-in account with a confirmed email corrects points in place (date, text, source) or adds a missing point where the entry has room, and says why. Stored as an open `edit_node` proposal against that entry, under the same cap of 5 open proposals. Entries are never moved or inserted, so nothing is renumbered. In the mobile app since 25 December 2026 |
| Branch order preference | Built, 3 tests, and looked at in a browser in both orders (5 December 2026). An account can choose "newest at the tip", so each storyline grows outward with its oldest entry by the trunk; the default, and what signed-out readers see, is newest at the trunk. Stored on the account (`nodeOrder`) and also remembered in the browser so the tree is drawn the right way before the account has loaded. Merged storylines drawn as twigs keep their last entry next to the entry they flow into in both orders. The list in the storyline panel stays newest first |
| Sparkles preference | Built, 2 tests (9 December 2026). The motes of light drifting around the crown are decoration; an account can switch them off. On by default, and for signed-out readers. Stored on the account (`sparkles`) and remembered in the browser the same way as the branch order |
| Tree with depth | Built, looked at in a browser from the front and turned to both limits (9 December 2026). Branches and roots swing toward and away from the viewer as well as fanning left to right, so the tree keeps its shape when turned instead of flattening. The close-up of a storyline looks across its thread, not along it |
| Low power mode | Built, 8 tests, and tried in a browser with a software renderer (10 December 2026); not yet tried on a real call. For a device that is busy with something else, such as sharing its screen, or simply slow. The scene is then drawn at one pixel per CSS pixel instead of up to 1.75, 30 times a second instead of on every tick of the display, with lighter edge smoothing, no sparkles, and no blur behind the panels. The glow stays. Left on Automatic, the scene times its own frames: under 40 a second for 3 seconds running switches low power on, and full detail is tried again after 1, 3 and 10 minutes, then no more until the page is reloaded (`frameRate.ts`). The setting (Automatic, On, Off) sits in the account dialog but is kept in the browser, not on the account, because it is about the device. Signed-out readers get Automatic and have no switch |
| Lighter scene | Built, 12 tests (25 December 2026). All threads of a tree are drawn as one shape and all node orbs as one instanced shape, on the website and in the app alike. The Now tree went from 301 draw calls a frame to 27 on the website and from 306 to 9 in the app, with nothing different to look at: pictures of both, before and after, were compared at the same instant. **Counted in a browser, not timed on a phone.** Section 10 has the detail |
| Mobile app (`apps/mobile`) | First version built, 44 tests, run in a browser at phone size and bundled for iOS and Android (17 December 2026). **Not yet opened on a real phone.** Reads the tree, storylines, entries and tags. Sign-in with the website's accounts and personal trees were added on 19 December 2026 and tried the same way, in a browser at phone size against the Auth emulator, and so were "Add new info", "Suggest edit", written storylines and sharing on 25 December 2026; **sign-in has not been tried on a phone or against the real Firebase project**. Section 8 has the detail |
| Personal trees, step 1: a signed-in reader's own trees of pinned public storylines | Built (19 December 2026) in the API, the website and the mobile app. 14 API tests and 7 storage tests, which also pass against the Firestore emulator. Walked through in a browser on the website and in the app at phone size, against the Auth emulator with data in memory: making, renaming and deleting a tree, pinning and unpinning, the limit of 3, and that a signed-out reader or another account is not shown the tree. **Not tried against the real Firestore.** Section 10 has the detail |
| Personal trees, step 2: storylines a person writes, and sharing a tree by handle | Built (25 December 2026) in the API, the website and the mobile app. 16 API tests, and storage tests that also pass against the Firestore emulator. Walked through with two accounts, on the website and in the app at phone size, against the Auth emulator with data in memory: writing, changing and deleting storylines and entries, linking what led to one, sharing, reading what is shared, reporting, leaving, and what is left on screen after signing out. **Not tried against the real Firestore or on a phone.** Section 10 has the detail |
| Personal trees, step 3: inviting somebody by email address, and telling people what was shared with them | Built (25 December 2026) in the API, the website and the mobile app. 21 API tests, and storage tests that also pass against the Firestore emulator. Walked through with several accounts, on the website and in the app at phone size, against the Auth emulator with data in memory and a stand-in mail server: inviting, the email, accepting, turning down, taking back, and the notices. **Not tried against the real Firestore, a real mail server or on a phone.** Section 10 has the detail |
| Deleting an account | Built (25 December 2026) in the API, the website and the mobile app. 6 API tests, and storage tests that also pass against the Firestore emulator. Walked through in a browser on the website and in the app at phone size, against the Auth and Firestore emulators: a wrong password, the deletion, what is left in the database, a second tab and a second device that were still signed in, and signing up again with the same address. **Not tried against the real Firebase project or on a phone.** Section 6 has the design |
| Search: type a person, place or topic and the camera goes to it | Built (26 December 2026) in the API, the website and the mobile app. 14 API tests and 1 app test. Tried in a browser on the website and in the app at phone size with the 13 drafted storylines: results while typing, the keyboard alone, a storyline, a tag and an entry as the result, a result on another realm's tree, and an entry too old to be drawn on the tree. **Not tried on a real phone.** It searches the public storylines, tags and entries held in the API's memory; storylines people wrote and the community tab are not searched. Section 5 says how it matches and when it stops being enough |
| Reviewing and merging proposals, asking and answering, votes, bookmarks, trust changes, AI checks | **Not built.** Proposals pile up as `open` until review exists |
| Rate limits, reports with a page for moderators, takedowns, suspending an account, blocking a person | Built (25 December 2026) in the API, the website and, except for the moderators' page, the mobile app. 22 API tests, and storage tests that also pass against the Firestore emulator. Walked through with three accounts against the Auth and Firestore emulators, on the website and in the app at phone size: reporting a tree, reading and taking it down, what its owner and its readers then see, suspending and reinstating, putting it back, blocking and unblocking. **Not tried against the real Firebase project or on a phone**, and the limits have not met real traffic. Signing in is limited by Firebase, not by this code. Section 10 has the detail |
| Community tab: publishing a copy of a personal tree, browsing, likes and comments | Built (25 December 2026) in the API, the website and the mobile app. 15 API tests, and 11 storage tests that also pass against the Firestore emulator. Walked through with five accounts, on the website and in the app at phone size, against the Auth emulator with data in memory: publishing, publishing again, taking it back, browsing in both orders and by realm, reading a written storyline and its entries, liking, commenting, deleting a comment, reporting, blocking, a moderator taking down a tree and a comment, and what the author then sees. **Not tried against the real Firebase project or on a phone, and no legal advice has been taken yet.** Section 10 has the detail |
| Following a storyline: a notice when it grows, and a daily or weekly digest by email | Built (26 December 2026) in the API, the website and the mobile app. 26 API tests, 5 in the app, and 8 storage tests that also pass against the Firestore emulator. Walked through with an account on the Auth and Firestore emulators, on the website and in the app at phone size: following and unfollowing, storylines grown by a script, the card, the list, the digest as it reached a stand-in mail server, and its stop link. **Not tried against the real Firebase project, a real mail server or on a phone. And nothing on the site grows a public storyline yet**: that takes `db:seed`, or merging proposals, which is not built. Section 10 has the detail |
| "Catch me up": a recap of a storyline, written by Claude, each statement with the entries and sources it rests on | Built (26 December 2026) in the API, the website and the mobile app. 18 API tests, 6 on the website and 3 in the app, and storage tests that also pass against the Firestore emulator. Walked through on the website and in the app at phone size **against a stand-in for the Claude API** that answered with recaps written by hand. **No recap has been written by Claude through the real API yet**, so their quality, the wait and the cost are not known. Off until the API has a key for the Claude API. Section 11 has the detail |
| Storage: in memory, or in Firestore (`DATABASE`) | Built. In memory: 20 tests. Firestore: 16 tests that run against its local emulator (`pnpm test:firestore`, which needs Java). On 4 December 2026 the tree and account tests also passed with the whole API on the emulator, and a storyline changed in the emulator showed on the running site about a minute later with no restart. The same day the 13 storylines were written to the real project's Firestore and the site was served from it. An account made by signing in was stored there and was still there after the API restarted. **Renaming a handle has not been tried on the real database.** Postgres, which this replaced that day, is gone |

### How a request flows

```
browser ── HTML/RSC ──> Next.js (apps/web) ── JSON ──> NestJS (apps/api) ··> Firestore
   │                        'use cache', 1 min             s-maxage=30, SWR=300
   │                                                       content held in memory
   └── WebGL scene loads after the text, stays mounted across navigations
```

- Every screen is a real URL: `/` (the Now tree), `/r/[realm]`, `/b/[slug]`, `/n/[id]`,
  `/t/[slug]?sort=&realm=`. The 3D canvas lives in the root layout and never unmounts; a
  navigation only changes the camera pose, or the tree when the page belongs to another
  one. Links are shareable, the back button works, and the text is in the HTML for
  search engines and screen readers.
- The canvas sits above every page, so a page cannot hand it a tree directly. Each page
  names the tree that belongs behind it (`TreeAnchor`), and the tree on screen stays
  when it already shows what the page is about: a storyline opened from the Now tree
  stays on the Now tree, and its realm's tree takes over only when the one on screen
  does not show it.
- Search goes the same way: a result is a link to one of those addresses, and following
  it moves the camera. An entry's page also tells the scene which storyline the entry
  belongs to (`EntryAnchor`), because a tree draws only the newest 8 entries of each
  storyline: for an older one the camera looks along the storyline's thread.
- The API contract lives in `packages/shared` as Zod schemas. Both sides import it.
- Sign-in is Firebase Authentication. The browser signs in with Firebase and sends
  the resulting ID token as `Authorization: Bearer` to `/api/v1/me` on the site's own
  origin, which Next forwards to the API. The API verifies the token against Google's
  public keys (that needs no Firebase secret) and creates the account record on the
  first request. Firebase keeps the email address and password; the API never sees them.
- With no Firebase project configured, sign-in is off and everything else works.
- The API answers public reads from content it holds in memory, not from the database.
  "How it is stored" in section 2 says how that stays current.
- Tree layout is computed on the device by a pure, deterministic function
  (`layout.ts` in `packages/tree`), so the same data always draws the same tree, on the
  website and in the mobile app alike.

## 2. The model

| Concept | Meaning |
| --- | --- |
| **Realm** | Where a storyline lives: War and conflict, Technology or Economy (`REALMS` in `packages/shared`, a fixed list). Each storyline has exactly one, and each realm draws its own tree. What a storyline touches in another realm is carried by influences, never by living in two |
| **Storyline** (called a branch in the API's addresses) | One story. `active` ones are still developing and `concluded` ones are over; both rise from the trunk. `merged` ones ended by flowing into another storyline and are drawn as twigs |
| **Provenance** (a field on each node) | Where a node's content came from: `demo` (invented), `ai_draft` (written by AI, unreviewed) or `reviewed`. The site tells readers which they are looking at |
| **Node** | One moment in a storyline. `seq` 1 is the oldest; the highest is the head, which is the live edge only while the storyline is `active` |
| **Influence** | "This node in storyline A shaped that node in storyline B", with a weight from 0 to 1 and a one-line summary |
| **Tag** | What a storyline is about, and a root of the tree. Clicking it lists the storylines under it, in every realm. No tag repeats a realm; regions and themes tell storylines apart inside one |

Rules the loader enforces (`toContent`) or the service assumes:

- An influence must point forward in time. That makes the graph acyclic by
  construction, so no cycle detection is needed at read time.
- The split ratio is the summed weight of incoming influences, snapped to three
  buckets (`incomingShare` in `packages/shared`).
- Content limits are in `NODE_LIMITS`: headline 140 characters, 8 points of 320
  characters, 6 media items, 5 tags. This is my proposed answer to "how much can an
  overlay hold": at these limits everything fits the 75% overlay on a laptop without the
  page itself scrolling. More than that is a sign the node should be split.
- A realm's roots are the tags its own storylines carry, most used first, at most 12.
  A tag that every storyline in the realm carries is left out once the realm has three
  storylines, because it tells none of them apart (`ContentIndex.roots`). The Now tree
  takes the most used tags of all content.
- A tree draws a link only when both its ends are on it. A link whose other end lives
  in another realm and is not on the tree is reported as a crossing on the node that
  is, so the scene can mark it. When the storyline at the other end is not on the tree
  at all, the link is also reported with the event there (`crossLinks`), so the scene
  can draw a thread out to it: at most 12 a tree, the strongest first
  (`TREE_CROSS_LINKS`).
- Counters that depend on what other people do (`watcherCount`, `updates7d`,
  `upvotes`) are stored, never counted at read time. Counts of what the content itself
  holds (a storyline's nodes, the storylines under a tag) are worked out once, when the
  content is loaded.

### Sources and outlets (built 26 December 2026)

A point names the page it rests on (`sourceUrl`) and may name up to four more that say
the same (`otherSourceUrls`). Everything a reader is shown about sourcing is worked out
from those addresses by `packages/shared/src/sources.ts`, which the API, the website and
the app all use, so the three cannot disagree:

- **An outlet is a publisher, not a website.** A list there maps sites to outlets, each
  with a name and one of eight kinds. A site covers everything under it and the longest
  match wins, so `news.un.org` and `treaties.un.org` are one outlet, while
  `history.state.gov` is its own. An address on no list is still an outlet, named by its
  site; what its address says (`.gov`, `.mil`, `.int`, `.edu`, `.ac.uk`) sets its kind.
- **An entry's count is of separate outlets** across its points. The meter has three
  steps: one outlet, two or three, four or more. Media links are not counted: they are
  further reading, not what a point rests on.
- **A point's agreement is the number of separate outlets among its own sources.** Two
  pages of one outlet are one voice. `check.mjs` refuses a second source from an outlet
  the point already cites.
- **Cautions are facts, not scores**: points without a source, everything from one
  outlet, everything from Wikipedia, every outlet a company speaking for itself.

An entry's detail carries its points, so the website and the app work the sourcing out
themselves. Lists cannot, so every node summary of a public storyline carries
`outletCount`, counted by the API once for each stored node. Summaries of entries a
person wrote on their own tree carry none: their sources are private to the tree and
are read with the entry.

What this does not do. It never opens a page, so it cannot tell that a page supports a
point, or that two outlets are independent rather than one repeating the other: the
brief asks agents not to list a syndicated copy, and review is where a person checks.
The names and kinds are a hand-kept list. Forms for people ("Add new info", "Suggest
edit", written entries) still take one source for each point. A reviewed node's
fingerprint includes its other sources, so adding one voids the review; a point with
one source fingerprints as it always did.

### How it is stored

In Firestore, or in memory during development (`DATABASE`). The layout is the same
idea in both:

| Path in Firestore | Holds |
| --- | --- |
| `meta/content` | Every storyline's revision (a fingerprint of its content), the tag names and all the influences. The one document that says whether anything changed |
| `storylines/{slug}` | A storyline's own fields, its realm among them. One stored before realms existed has none and is read as living in no realm |
| `storylines/{slug}/nodes/{0001}` | One node: headline, dates, points with their sources (`otherSourceUrls` only on a point that has more than one), media, tags, provenance |
| `users/{firebase uid}` | An account: handle, trust points, "email confirmed", branch order and sparkles preferences, the account ids it blocked, and since when and why it is suspended, if it is |
| `handles/{handle}` | Who holds a handle. Firestore has no "must be unique" rule; a handle is unique because claiming it means creating this document, in a transaction that first checks it is not there |
| `deletedSignIns/{firebase uid}` | When that sign-in's account was deleted, and nothing else. Cleared by a later deletion once it is a day old |
| `suspendedAddresses/{mark}` | Since when and why an account was suspended that was deleted in that state, under a SHA-256 mark of its email address (`address-mark.ts`). Removed when somebody signs up with that address again, who then gets the suspension |
| `trees/{id}` | A personal tree: its owner's account id, its title, the slugs of the public storylines pinned to it, the account ids it is shared with and which of them have not been told yet, the email addresses invited to it, when it was made and last changed, and of each storyline written on it what the scene draws: title, colour, headlines, dates and links. Also since when and why it was taken down, if it was. Read directly with the reader's sign-in, never put in the content |
| `trees/{id}/nodes/{node id}` | The points and sources of one written entry |
| `reports/{id}` | What somebody said is wrong with something: its kind (`shared_tree`, `community_tree` or `community_comment`), id and title, the reason, the account ids of who reported it and who owns it, whether it is still open, and a mark of what the thing said then (`copyMark`) |
| `reportCopies/{report id}.{n}` | What the thing said when it was reported: its title and everything written on it, as compressed JSON cut into pieces of at most 900,000 bytes, with the account ids of the reporter and the owner so that it goes when either deletes their account |
| `community/{id}` | A published tree as it is listed: its author's account id, title, what the author says about it, the realm it is listed under, what is on it by name, how many like it and commented, when it was published and last replaced, and since when and why it was taken down, if it was. Its id is made from that of the tree it is a copy of, so there is one for each |
| `community/{id}/parts/scene` | What the scene draws of the storylines written on it |
| `community/{id}/texts/{storyline id}` | The points and sources of one written storyline's entries |
| `communityLikes/{id}_{account id}` | One like |
| `communityComments/{id}` | One comment: the published tree it is on, its writer's account id, the text, when, and since when and why it was taken down, if it was |
| `decisions/{id}` | What a moderator decided, about what, why and when. Never changed, only added to |
| `follows/{account id}` | The storylines one account follows: for each, since when, and how many points each of its entries had when the reader last looked and when the last digest went out. Also how often they want a digest, their time zone, when the next one is due, and the key of the link that stops them. One document per account, so the list costs one read |
| `meta/followers` | How many accounts follow each storyline. Changed in the same transaction as a follow, and read by the API at start and every five minutes |
| `limits/{account id}_{name}` | How much of one rate limit an account has used, for the limits that must survive a restart: so far inviting by email address |
| `recaps/{slug}` | The "Catch me up" recap of one public storyline as readers get it, the model that wrote it, and a fingerprint of what it was written from. Written over when the storyline has changed and somebody asks again |
| `proposals/{id}` | A suggested change from "Add new info": author, storyline, the head node and its `updatedAt` at the time, the change itself, status. Read directly, never put in the content |

The API reads all content into memory when it starts and answers every public read
from there. About once a minute, on the next request, it reads `meta/content`; where a
revision has changed it loads that storyline again, and nothing else. So the number of
database reads follows how often content changes, not how many people are reading.
Accounts are different: they are read from the store on every signed-in request.

`firestore.rules` refuses every browser and app. Only the API reads and writes,
through the Admin SDK, which the rules do not apply to.

What this choice costs:

- **No joins and no ad-hoc queries.** Anything shown in two places, and every count,
  is kept right by the code that writes it. Section 4 was designed for Postgres and
  each feature there needs this worked out before it is built.
- **Content must fit in the API's memory** and change far less often than it is read.
  That holds for tens of thousands of nodes. Votes, questions and anything else that
  changes with every click must not be put in the content; they need their own
  collections, read directly.
- **All influences sit in one document**, which Firestore caps at 1 MiB: roughly
  3,000 links.
- **Two API instances can disagree for up to a minute** after a change.
- **No text search in Firestore.** Search runs over the content in the API's memory
  instead (section 5), which covers the public storylines and nothing else.
- **Local testing of the Firestore code needs Java**, for the emulator.

## 3. Where I changed or would change your plan

| Your idea | What I did or recommend | Why |
| --- | --- | --- |
| Stock space photo as background | Procedural nebula, stars and asteroids drawn by the GPU | No licence to clear, no multi-megabyte image on the critical path, and it has real depth when the camera moves |
| AI removes false statements and docks trust automatically | AI **flags** with citations; a moderator or reviewer quorum confirms; trust changes only on confirmation; every decision can be appealed | Models are confidently wrong often enough that automatic punishment on war and politics topics will hit correct users. That destroys trust in the product faster than a wrong bullet does. Automatic action is reasonable only for spam, abuse and broken links |
| Split ratio "based on how affected the tags are" | An explicit weight on each influence, set by the people proposing the link | Tag overlap is a poor proxy: two war stories share every tag and still barely affect each other. A stated weight is reviewable and disputable |
| A branch "merging" into a node | Two separate things: an **influence** (both storylines continue, like Iran → inflation) and a **merge** (the incoming storyline ends there) | Your Iran example is the first kind. Treating it as a merge would end the Iran storyline |
| Trust "rating of 1 with 100 points" | One integer balance per user plus an append-only ledger of every change with its reason | A ledger makes deductions explainable, reversible on appeal and auditable. Levels can be derived from the balance |
| The whole tree on the landing page | A capped snapshot: at first 24 most active storylines, 8 newest nodes each, 12 tags. Since realms: 12 storylines on the Now tree and 16 on a realm's | A tree with 5,000 branches is unreadable and unrenderable. Everything else is reachable through realms, tags, search and paging |
| NestJS on Fastify | Kept as you asked | Nest 12's docs now favour its own Node adapter and claim a few percent more throughput. The database and cache decide this system's speed, not the HTTP adapter, so it is not worth deviating |
| Current date on the head node | "As of" the date the node was last updated (decided, built) | Today's date on a node last edited a week ago implies freshness it does not have |

## 4. Community features: proposed design

### Collections to add

This list was drawn up as Postgres tables. In Firestore each becomes a collection.
Where the old design leaned on a unique index or a join, the entry says what stands in
for it; the rest still needs that thought before it is built.

| Collection | Purpose |
| --- | --- |
| `users`, `handles` (built) | One document per account, named by its Firebase uid. Holds the handle, the trust balance and a copy of "email confirmed". Firebase Authentication holds identities and sessions, so nothing is stored for them |
| `questions`, `answers` | Questions on a node and the replies to them. Today the demo fixture carries a few questions inside its nodes; real ones must not live there |
| `votes` | One document per user per subject, named from both (`{uid}_{subject}`), so voting twice overwrites the first vote. Counters updated asynchronously |
| `watches` (built, as `follows`) | The storylines a reader follows, capped at 50. One document per account and not one per storyline, so that listing them is one read (section 10) |
| `bookmarks` | Saved nodes, named the same way |
| `node_revisions` | Immutable snapshot of a node's content after every accepted change. The node's own document holds the current one and a `revision` number |
| `proposals` | A suggested change: edit node, add node, split node, merge nodes, add or reweight an influence, retag. Carries `base_revision` and a JSON patch |
| `proposal_reviews` | Approve or request changes, with the reviewer's trust at that moment |
| `flags` | Raised by AI or users: subject, claim, verdict, confidence, sources, status |
| `trust_ledger` | Append-only: user, delta, reason, linked flag or proposal, who decided |
| `branch_moderators` | Who can merge and resolve flags on a storyline |
| `node_redirects` | Old node id → new node id after a split or merge, so links never break |
| `outbox` | Events written in the same transaction as the change they describe. A Firestore transaction can span documents, so this carries over |

### Proposals, GitHub style

1. A user opens a proposal against a node at `base_revision`.
2. An AI pass runs in the background: checks each new claim against the cited sources
   and attaches findings. It never blocks or merges.
3. Reviewers approve. The threshold is trust-weighted and higher on protected
   storylines.
4. Merge is one Firestore transaction: check the node's `revision` is still
   `base_revision`, write the new content, add a `node_revisions` document, set the
   storyline's new revision in `meta/content` (which is how the API learns of the
   change), write an outbox event. If the revision moved, the proposal is marked
   conflicted and must be rebased.
5. A worker reads the outbox: purges caches, updates counters, notifies watchers.

Splitting a node needs later nodes renumbered: nodes are numbered by position without
gaps, each node's document is named by its number, and the API finds a node's
neighbours by that number. Do it in the merge transaction, or replace `seq` with a
sparse sort key before this feature ships. Decide before writing the proposals code.

Decided on 5 December 2026: for now, proposals never insert mid-storyline. "Add new
info" only adds points to the head or proposes a new head, so nothing is renumbered.
Renumbering against a sparse sort key is decided when splitting or inserting is built.
Because a new head is appended, a merge must still check the base node is still the
head (`baseNodeId`) and unchanged (`baseUpdatedAt`), and mark the proposal conflicted
otherwise.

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
memory, and `db:seed` writes them to Firestore. Every point has a source, every node is stored as `ai_draft`, and
the site says so on the header and on each node. No votes, watchers or questions are
invented for them. A second set of agents then checked every point against its cited page (the brief is
in the same file) and corrected about three in ten, mostly dates, figures and who
said what. A person can now mark a node `reviewed` with `apps/api/content/review.mjs`
(see "Reviewing content" in the README): the review is stored in the draft file with a
fingerprint of the node, so an edit voids it. Still missing: people actually doing that
review, review from inside the site once there are reviewer roles, and moving drafts
into proposals once those exist.

### Trust

- Capabilities unlock at thresholds: ask, answer, propose, review, moderate.
- Points come from accepted proposals and upheld flags, and go on confirmed
  falsehoods and rejected spam. Every change is a ledger row.
- Every account is rate limited regardless of points (section 5).
- "Verified" means a confirmed email address. That is cheap to create in bulk, so
  the rate limits above, blocking disposable email domains, and requiring earned
  points (not just verification) before a vote or review counts carry the weight.

### Watching

The landing page stays one cached document for everyone. After it paints, the browser
asks for what the reader follows (`/v1/me/follows`, built on 26 December 2026: section 10).
Personal data is never rendered into shared HTML. Flying the camera to the first followed
storyline's head, as first planned here, is not built: a card says what grew instead.

## 5. Scale and reliability

- **Reads are public and cacheable, and never reach the database.** The CDN, Next's
  data cache (1 minute) and the API's `s-maxage=30, stale-while-revalidate=300` absorb
  most of them, and the API answers the rest from memory. A traffic spike on a
  breaking story costs no Firestore reads.
- **Writes go to Firestore in transactions.** Side effects go through an outbox
  document written in the same transaction, and a queue, so a slow AI call or a
  notification burst cannot fail or slow a merge.
- **The free allowance** is 50,000 document reads and 20,000 writes a day without
  billing. Reads go on starting the API (every storyline and node once, about 120
  today), the once-a-minute check, and one per signed-in request. Restarting the API
  in a loop against the real database is the quickest way to use it up, which is why
  development keeps data in memory unless told otherwise.
- **Counters** are updated in batches by a worker and reconciled nightly against the
  source rows.
- **Paging is keyset everywhere**, never `OFFSET`. Cursors are opaque.
- **The tree snapshot** is worked out from memory on every request the caches let
  through. When that gets expensive, work it out once per change of content, and move
  layout to the server so every client, including the native apps, gets positions
  instead of computing them.
- **Search** (built): Firestore has none, so it runs in the API over the content already
  in memory. The first search after the content changes builds an index of every word in
  the public storylines' titles, tag names, headlines and points (`search.ts` in
  `apps/api/src/graph`); it is kept until the content is replaced. A query is cut into
  words, each must begin a word of the thing found, and at least one must be in the
  thing's own text, so that a storyline's entries are not all returned for its title.
  Titles, names and headlines weigh more than points; a whole word more than the start
  of one. The words are read the same way by the API and by both clients
  (`packages/shared/src/search.ts`), which is how the clients mark what matched. No
  spelling correction, synonyms or ranking by popularity. With 13 storylines the first
  search, which builds the index, answered in 24 ms and later ones in 2 to 3 ms (one
  run on a cloud machine, 26 December 2026). The index grows with the text; past what
  one instance can hold, or once written storylines should be searchable per reader, it
  needs a dedicated engine.
- **Abuse**: rate limits per account and per network address, in the API (built, see
  below), and a moderation queue (built, section 10). To come: limits at the edge, slow
  mode, and protection levels per storyline for breaking news.
- **Operations**: OpenTelemetry traces across web → API → database, structured logs,
  `/health` says the content is loaded (it does not call the database, because a probe
  every few seconds would use up the daily reads), backups of Firestore (not set up),
  and changes to a document's shape made in two steps, readers first, so deploys never
  need downtime.
- **Security**: all input validated by the shared schemas, node text stored as plain
  text (no HTML), media limited to an allowlist of hosts, a strict CSP, and any
  server-side fetching of user-supplied URLs protected against SSRF.

### Rate limits (built)

`apps/api/src/limits`. Every limit is a row in one table (`LIMITS`): how many, per
minute, hour or day. A route names a tighter one with `@Limit('report')`, and a service
asks for one with `limits.take(name, who)`. Over a limit the answer is 429, says how long
to wait in words a person can read, and carries `Retry-After`.

- **It smooths rather than counts by the clock** (GCRA, a leaky bucket). "10 an hour"
  allows ten at once and then one every six minutes, so there is no moment at which
  everybody's allowance returns. It needs one number per key.
- **The address is counted before anything else, and the account before its record is
  read**, so that a flood costs no Firestore reads. Reads count too: each signed-in
  request is one, and the free allowance is 50,000 a day.
- **The counts are in the memory of the API process.** A restart forgets them, and each
  instance counts for itself. That is enough against a script and too little against a
  determined person, so a limit that protects something costly is marked `kept` and
  counted in Firestore, which costs a read and a write each time.
- **An IPv6 visitor is counted by their /64 network**, because one person holds all of it.
- **Whose word is taken for an address** is `TRUSTED_PROXIES` (section 7).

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
| Deleted accounts | Everything kept about the person is removed, proposals included (built, see below). Once proposals can be merged, what was merged stays in the content without its author's name. Apple expects content a person shared to go with their account, so decide then whether that is enough |
| Link rot, removed videos | Store an archive link with every source. Check links periodically |
| Image rights | Images will be uploaded to Firebase storage (decided). That brings licensing, moderation and illegal-content scanning duties, so the rules need settling before uploads open. Videos stay as links |
| Defamation and takedowns | A takedown path with a record of each decision (built for personal trees, section 10). Public storylines have none: they are files in the repository. Get legal advice before launch |
| Tag sprawl (`war`, `wars`, `conflict`) | Curated tags with aliases and merges. No free-text tags. A tag never repeats a realm: `war`, `technology`, `science` and `history` were retired when realms arrived |
| Many incoming influences on one node | Show the strongest three, link to the rest. The UI currently shows all |
| Storylines longer than 8 nodes | Only the newest 8 are drawn. The API pages back; the scene does not draw older ones yet. Drafted storylines are capped at 8 nodes for now |
| Many storylines on the tree | Names show only for the thread being pointed at, so they cannot collide. With 13 the crown is full, which is why storylines are now grouped into realms with a tree each. A realm that outgrows 16 storylines shows its 16 most recently active; the rest are reached through its roots |
| A storyline belongs in two realms | It gets one home and is linked from the other by influences. Living in two would draw it twice and bring the crowding back |
| A link runs between two realms | Drawn as an arc on the Now tree when both storylines are on it. On a realm's tree the node carries a ring in the other realm's colour, and the overlay names the other realm |
| A storyline stored without a realm | It loads, shows on the Now tree and under its tags, and the API logs a warning. Running `db:seed` again gives it its realm |
| A realm with too few storylines | Economy has one, so its tree is a single thread. A realm is worth adding once it has about four |
| A cited page disappears, or never existed | `check-links.mjs` finds addresses that answer 404. Two were found in the first drafts and the claims resting on them were removed. Sites that block automated visitors cannot be checked this way |
| No WebGL, weak GPU | The text is server-rendered and readable, but there is no 2D fallback tree and no automatic quality reduction yet |
| Colour-blind readers | Storylines are also labelled, but the split overlay leans on colour. Needs a second cue |
| Reduced-motion preference | Honoured: camera moves and overlay animations become instant |
| Cache stampede when a hot page expires | Stale-while-revalidate serves the old copy while one request refreshes it |
| Next keeps hidden routes mounted | Handled: the overlay resets its closing state when hidden |

### Deleting an account (built)

`DELETE /v1/me` (`account-deletion.service.ts`) removes, in this order: the trees the person
published with their likes and comments, the person's own likes and comments, their trees
with the entries written on them, their name from the trees others share with them, the
invitations to their confirmed address, the reports they made and the ones about their
things with the copies kept for both, the decisions about them, their proposals, the list of what they follow (which takes
them out of the follower counts), their kept rate limits, their place on
other people's lists of blocked people, the account together with its handle, and the
sign-in at Firebase.

- **Whatever stores something under an account must be removed there too.** A new
  feature adds its own step before the account goes.
- **It can stop halfway**, because Firebase Authentication is not part of a Firestore
  transaction. The order makes asking again finish the job: the account's id is how the
  trees and proposals are found, so it goes after them, and the sign-in goes last, since
  without it nobody could ask. The route therefore checks only the sign-in, not that
  there is an account.
- **The password must have been typed in the last five minutes.** Both clients ask for it
  and sign in again with it; the API reads the time from the token (`auth_time`). A
  phone left unlocked is not enough.
- **An old token cannot bring the account back.** Firebase's tokens stay valid for up to
  an hour after the sign-in is gone, and an account is created on the first request that
  has none. So a deleted sign-in is remembered in `deletedSignIns`, and refused.
- **The API needs a key for this**, unlike for checking tokens. It asks Firebase about the
  user first, so a server without the permission refuses before anything is removed.
- **A suspension outlives the account.** `AccountStore.delete` takes a mark of the
  sign-in's email address and, when the account is suspended, keeps the suspension under
  it in the same transaction (`suspendedAddresses`). `AccountStore.create` takes the mark
  of a new sign-in's address and, in its own transaction, hands a kept suspension to the
  new account and removes the note. So the suspension is in one place at a time: on an
  account, where a moderator can lift it, or waiting under the mark.
- **Known gap:** a tree made on another device in the same second as the deletion can be
  left behind. Nobody can open it.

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
| API | Containers in or near Mumbai, where the Firestore database is | Instances in more regions. Each holds the content in memory, so only writes and signed-in requests travel to the database |
| Database | Firestore in Mumbai (`asia-south1`). The location was fixed when the database was created | A multi-region location has to be chosen at creation. Changing later means copying everything to a new database |
| Sign-in | Firebase Authentication | |
| Cache and queue | Managed Redis: Next cache handler, rate limits, job queue | |
| Media | Cloud Storage for Firebase behind the CDN | |

**Tell the API which machines stand in front of it** (`TRUSTED_PROXIES`). A rate limit by
address needs the visitor's own, which arrives in `X-Forwarded-For`, a header anybody can
send. The API believes it only from the machines named there: by default the ones on
private networks. Two setups need it set. A load balancer or CDN with public addresses
must be named, or all visitors count as one. And the website passes the browser's calls to
`/api` on to the API without adding the visitor's address, so a website hosted apart from
the API must be named too; its own requests are then not limited by address, and only the
limits per account hold there. The better answer at that point is limits at the edge.

If you self-host Next on more than one instance, three things are required, all from
Next's own self-hosting guide: a shared cache handler so instances do not serve
different versions of a page, a fixed `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, and a
`deploymentId` for version-skew protection. The CDN must keep the `_rsc` query
parameter in its cache key and forward the `rsc` header, or client navigation breaks.

After a write, each API instance picks the change up within about a minute, and the
caches in front add their own delay. Show a person who just changed something their
own version straight away, from the answer to their write, not from a cached page.

### Measure, then tune

- Budget: Largest Contentful Paint under 2.5 s at the 75th percentile on a mid-range
  phone on 4G. Collect real-user web vitals by country from day one.
- Lower the render resolution and drop bloom automatically on weak GPUs. Not built.
- The pictures inside nodes will outweigh everything above once real content exists.
  Serve them resized and in modern formats, lazily.

## 8. The mobile app

Started on 17 December 2026, as `apps/mobile`: one app for iOS and Android, written in
React Native with Expo (SDK 58). It is a native app, not the website in a frame: its
panels, lists and gestures are the phone's own, and the tree is drawn by the phone's
graphics chip through `expo-gl`.

### What it shares with the website

- **The API and its contract.** It calls the same `/v1` endpoints and parses every
  answer against `packages/shared`.
- **The tree.** `packages/tree` holds everything about the tree that does not depend
  on a screen: the layout, the camera pose for each thing a reader can open, how
  brightly each thread burns, the threads and nodes themselves with their shaders
  (`TreeModel`), and the frame-rate watcher. Both apps import it, so a storyline sits in the same place in each and a
  change to the tree's shape is made once.
- **Search.** The same endpoint, and the same reading of words (`search.ts` in
  `packages/shared`), so both mark the same letters in a result. On the website it is a
  dialog over the page; in the app a full screen (`SearchScreen.tsx`) that puts what it
  found on the trail, with the entry's storyline so an entry the tree does not draw
  still has somewhere for the camera to look.
- **The scene library.** Both use three.js through React Three Fiber, which has a
  build for React Native. The components that put the tree in a scene are separate
  (`WorldTree.tsx` on the web, `Tree.tsx` in the app) because of the differences below.

### What differs, and why

| Website | Mobile app | Why |
| --- | --- | --- |
| Glow from a bloom pass over the whole picture | Each thread carries a wider, see-through tube of its own colour (`ownLight`, in `threads.ts`) | Bloom redraws the screen several times a frame. A phone's canvas cannot be drawn at less than full resolution through `expo-gl`, which also lacks multisampled render buffers, so the pass would be costly and might not work on every phone |
| Names appear when a thread is pointed at | Names of the whole tree's storylines and tags are shown outright. One that would overlap a more important one waits until there is room, as labels do on a map | A phone has no pointer to hover with |
| The pointer is matched to whatever node or thread its ray passes close to (`targets.ts`) | A touch goes to the nearest node or thread on screen within a fingertip's reach (`picking.ts`). Where nodes are too close together to tell apart, it opens the storyline | A thread is a few pixels wide and a fingertip is not |
| Camera controls from a library that listens to the browser's pointer events | The orbit is worked out in `CameraRig.tsx`: one finger turns, two zoom | A phone has no such events |
| A storyline's panel stands beside the scene on a wide screen | Panels slide up from below; the camera frames its subject in what is left above them | A phone is narrow and upright |
| A tag is looked at from down among the roots | The whole tree stays in view with the tag's storylines lit | The panel takes half the screen |
| Each page is an address | One screen; what is open is a trail the back gesture walks (`nav.ts`) | Deep links are not built yet |
| Nebula, drifting rocks, sparkles | Stars only | Left out until the tree has been timed on real phones |

### What is and is not known to work

Checked in the cloud container where it was written: the type check; 44 unit tests of
the parts that need no phone (the trail, touch matching, date and count formatting,
calendar days, what the forms send, the wording of errors);
Metro bundling the app for iOS and for Android to Hermes bytecode; the development
server answering Expo Go's request for the app; and every screen in a browser at phone
size, where React Native's views run through `react-native-web` and the scene through
the browser's WebGL, with one-finger and two-finger gestures sent as touch events.

**The first try on a phone (29 December 2026) stopped as the app started**, in Expo Go
on an iPhone: "[runtime not ready]: TypeError: undefined is not a function". three.js is
an ES module, and what it still hands to `require('three')` is a small file that warns
through Node's `process.emitWarning` before passing the ES module on. React Three
Fiber's build for phones asks for three that way, and a phone has no such function. A
browser never met it, and bundling does not run the code, which is why both checks above
passed. `apps/mobile/metro.config.js` now answers every request for `three` with the ES
module, and `test/bundling.spec.ts` holds it there.

To find it, and to see that nothing else stops the start, the iOS bundle was run in
Hermes itself, the JavaScript engine of Expo Go: built from the tag React Native names
in `sdks/hermes-engine/version.properties`, with stand-ins for what the phone provides
(native modules, views, timers, the network). With the fix the whole bundle loads, the
first screen asks the API on the computer for the Now tree, lays it out and mounts the
3D view. That is as far as it goes without a phone: the stand-ins draw nothing.

**Still not checked: the app drawing on a phone.** The container cannot run an iPhone or
Android emulator. So these are still open, in order of how likely they are to need work:

1. Whether `expo-gl` draws the scene as the browser does. The scene keeps to the plain
   parts of WebGL for that reason: no render targets, no float textures, no
   post-processing, one small data texture.
2. Frame rate. The Now tree takes 9 draw calls, and between one frame and the next
   JavaScript sends little but the time (section 10). What is left is the number of
   pixels: a phone's canvas is drawn at full resolution. The orbs use instanced drawing,
   which `expo-gl` has, but which has not been seen working on a phone.
3. How the gestures feel under a real finger, and whether panels and the header sit
   correctly around notches and home indicators.
4. Sign-in. In the browser preview the Firebase SDK runs its browser build; on a phone
   Metro takes its React Native build, which keeps the session in the app's storage
   (`firebase.native.ts`). That build is in the iOS and Android bundles, but nobody
   has signed in with it yet, and so nobody has seen a session survive closing the app.
5. The calendar and the keyboard in the forms. The browser preview has a date field of
   its own (`DateField.tsx`), so the phones' calendar (`DateField.native.tsx`) has only
   been type-checked and bundled. How a form makes room for the keyboard (`Screen` in
   `forms.tsx`) follows React Native's source and Expo's guide, untried.

### Sign-in and personal trees (19 December 2026)

The app signs in with the same Firebase accounts as the website, by email and
password, through the Firebase JavaScript SDK, which runs in Expo Go with no native
code of its own. It sends the ID token to the API as a bearer token, exactly as the
website does, so the API needed nothing new for sign-in.

- **Settings.** `app.config.js` reads the website's `apps/web/.env.local` when the app
  is bundled and hands the four Firebase values to the app (`extra.firebase`), so there
  is one place to set them while developing. `EXPO_PUBLIC_FIREBASE_*` variables win,
  for a build with no website beside it. With no values the app only reads. So does a
  phone when the values point at an emulator on the computer's own `127.0.0.1`, which
  a phone cannot reach.
- **The account screen** (`src/account`) signs in, creates an account, sends a
  password reset, chooses or changes the handle, confirms the email address, deletes the
  account (section 6; Apple requires that of an app with accounts), lists and blocks
  people, says so when the account is suspended, and sets the branch
  order, which the tree then follows. Sparkles and low power have no switch:
  the app draws neither.
- **Personal trees** (`src/trees`): the "My trees" tab, and "Pin to a tree" on a
  storyline's sheet. Since 25 December 2026 also writing storylines, sharing,
  inviting by email address, and the card that says what was shared.
  Section 10 describes them.
- **The community tab** (`src/community`): the "Community" tab opens the list, and what a
  reader may do with a published tree stands along its foot. Section 10 describes it.

### "Add new info" and "Suggest edit" (25 December 2026)

Both forms (`src/proposals`) send what the website's do, to the same two routes, so the
API needed nothing new. An entry's panel has "Suggest edit", and "Add new info" as well
where the entry is the newest of a running storyline. They sign a person in, or ask for
the email address to be confirmed, before showing the form.

Two things differ from the website. A date is chosen from the phone's own calendar
(`@react-native-community/datetimepicker`, which Expo Go includes). And a missing point
added with "Suggest edit" starts with no date, its calendar opening on the entry's own
day, because reaching 1914 from today takes many swipes.

### Not built yet

- A page for moderators. They decide on the website, which works at phone size.
- Links to the website opening the app. The app reads a shared address in its own form
  and in Expo Go's (section 12), but an `https://` link opens the phone's browser until
  the site has a domain that names the app (universal links on an iPhone, app links on
  Android), which waits for store builds.
- Push notifications. What grew on a followed storyline is on a card when the app is
  opened, and in the digest email.
- Store builds. Set up on 31 December 2026 (`apps/mobile/eas.json`; README, "A build for
  the App Store") and never run. Still missing: bundle identifiers, which wait for a
  domain; an EAS project; icons beyond Expo's placeholders; and the API hosted somewhere
  public (section 7). A build for a store stops if it is not given that address, the
  website's and its own `EXPO_PUBLIC_FIREBASE_*` values.
- Tablets and landscape. The app is locked upright and uses the phone layout on a tablet.

### Later

Moving layout to the API (section 5) would hand every client finished positions. It is
not needed while both clients are JavaScript and share `packages/tree`.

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
| Database | Firestore, decided on 4 December 2026, in Mumbai (`asia-south1`), which cannot be changed. It replaced the decision of the day before (Postgres hosted by Firebase), because Firestore is free at this size with no billing account, has nothing to run or connect, and sits in the console already in use. Firebase's Postgres is free for three months and then costs from about $9 a month. Accepted in exchange: no joins or ad-hoc queries, so counts and anything shown in two places are kept right by the code that writes them; no text search; and section 4, designed for Postgres, needs reworking feature by feature |
| Images | Cloud Storage for Firebase. Needs the pay-as-you-go Blaze plan |
| Videos | Stay as YouTube links. Hosting video means transcoding, download costs and harder moderation |
| Where new information goes (5 December 2026) | Only onto the newest entry, or as a new newest entry. No inserting mid-storyline for now, so nodes are never renumbered |

Decided on 5 December 2026, with the realms design in section 10:

| Question | Decision |
| --- | --- |
| Is History a realm? | No. The other realms say what a storyline is about; history says when. It becomes a filter on concluded storylines inside each realm (not built) |
| Which realms launch, and what is the landing page? | War and conflict, Technology and Economy, behind a "Now" tree of the most recently active storylines of every realm. Politics, Science, and Arts and entertainment are added when each has about four storylines |
| What are roots? | Tags, worked out per realm, with tag pages that list every realm. Roots as doorways to other realms can be added beside them later |
| What may a personal tree hold? | First, public storylines only. Later, anything with a timeline that its owner writes, with sources optional while it is private |
| Does the project stay on Firestore's free allowance? | Yes for now: 3 personal trees per account, and no AI drafting inside personal trees |
| Does the community tab wait? | Yes, until rate limits, reporting, takedowns and legal advice exist. On 25 December 2026 the go-ahead was given to build it together with the first three. Legal advice is still to be taken before strangers are let in |
| How work is merged | Straight into `main` once checks pass, with no pull requests, while there is one developer |

Still open:

1. **May the AI ever remove content by itself?** I recommend only for spam and abuse.
2. **Who reviews AI-drafted content before a community exists?** Until someone does,
   it is unreviewed and is labelled that way. This now applies to all 13 storylines.
3. **Scope:** current affairs only, or any knowledge with a timeline? It changes date
   precision and what "live" means. Decided for personal trees (anything with a
   timeline); still open for the public realms.
4. **Neutrality and sourcing rules for wars and politics**, and who the first
   moderators are. This is a policy and legal question more than a technical one.
5. **Languages.** A global audience suggests translation, which multiplies content
   and moderation.

## 10. Realms, personal trees and the community tab

One tree stopped scaling at 13 storylines, so the public content is split into realms
and people have trees of their own, which they can share or publish. The order of work at
the end of this section says what is built.

### Realms (built)

- **One field.** `realm` on the storyline, in the draft file and in `storylines/{slug}`,
  from the fixed list `REALMS`. Nodes have no realm.
- **One content set.** The API still holds all content in memory. `GET /v1/realms/:slug/tree`
  is the same snapshot as `GET /v1/tree`, filtered to one realm; `GET /v1/realms` lists
  the realms that have storylines.
- **Addresses.** `/r/[realm]` shows a realm's tree. `/b/[slug]` and `/n/[id]` did not
  change, so no link broke.
- **Links between realms.** Three of the 16 drafted links cross: the Russia–Ukraine
  war, the Iran conflict and the AI race each feed the energy transition.
- **Roots.** Section 2 has the rule. The tag list lost the four tags that became
  realms and gained regions (`europe`, `middle-east`, `south-asia`, `asia-pacific`) and
  themes (`nuclear`, `sanctions`, `antitrust`, `chips`). The 104 drafted nodes were
  retagged by AI on 5 December 2026 from their headlines and points; like the rest of
  the drafts, no person has reviewed that.

Not built in phase 1: the History filter on concluded storylines; more Economy
storylines; a scene that shows all realms at once; `meta/content` split per realm, which
is needed when influences approach the 3,000 one document holds.

### Links between realms (built)

A realm's tree shows one realm, so a link into another had nowhere to go and ended in a
ring. Since 26 December 2026 it is a thread to the other realm's tree.

- **What the API adds.** A tree's snapshot carries `crossLinks`: every link with one end
  on the tree and the other on a storyline that lives in a different realm and is not on
  the tree. Each names the node here, which way the influence went, its weight and
  summary, and the event and storyline at the far end, so nothing more has to be fetched
  to draw or name it. On a personal tree an entry's cause that lives on a public
  storyline off the tree counts the same way. A link to an older entry of a storyline
  that *is* on the tree stays a ring only: there is no other tree to lead to.
- **The neighbours** (`neighbours.ts` in `packages/tree`). Each realm with such links is
  drawn as a small tree in its own colour. It has one strand per linked storyline, in
  that storyline's colour, with only the linked events on it, and a few strands that
  carry nothing and make it read as a tree. It stands where the view has room to spare:
  beside the crown on a wide screen, above it on an upright one, which is the one thing
  about a layout that depends on the screen (`shapeOf`). The tree itself does not move
  by a hair for it. A neighbour takes the side most of its links come from.
- **The threads** run from the cause to what it shaped, turn from the colour of one
  storyline to the colour of the other, and are thicker than a link inside a tree. A
  link between two realms whose ends are both on the Now tree is drawn the same way.
- **No draw call more.** The neighbours' strands and the threads go into the same shape
  as the tree's own threads, and the events over there are orbs among the tree's own.
- **The camera** looks at the middle of the tree and its neighbours together, and stands
  further back only if they would not fit. On a wide screen they do.
- **Opening.** An event over there opens as the entry it is, and its own realm's tree
  takes over; the small tree's name goes to that realm. On the website the pointer on
  the event shows its date, headline, storyline and the link's summary, and both ends of
  the thread swell. The same events are links the keyboard can reach, and the tree's
  plain-text index lists every such link in words. The app has no pointer: a tap opens.

Not built: pointing at a thread itself; choosing which realms' links to show; anything
for more links than twelve a tree, which the strongest-first cut hides without saying so.

### What the scene can carry

Until 25 December 2026 every thread was its own mesh and every node two or more, each
animated from JavaScript every frame. Now `TreeModel` in `packages/tree` draws a whole
tree in a handful of draw calls, however many storylines are on it:

- **Threads** (`threads.ts`): all the tubes are joined into one shape. Colour, seed and
  direction travel with the points; how brightly each thread burns is a list of up to
  128 numbers the shader looks up. A tree with more threads than that is drawn as two
  shapes or three. In the app their light is one more.
- **Nodes** (`orbs.ts`): one instanced shape for the orbs, one for the halos, one for
  the rings. An orb is only the half of a ball that faces the camera. The beat is worked
  out in the shader.
- **Brightness** (`fade.ts`) is worked out in JavaScript and sent only while something is
  brightening or dimming.
- **The pointer**, on the website (`targets.ts`): one object that measures how close the
  pointer's ray passes to each node and thread, instead of an invisible shape around each.

Measured on the Now tree (12 storylines, 96 nodes, 15 links) with a script that counts
what is asked of WebGL:

| Per frame | Website before | after | App before | after |
| --- | --- | --- | --- | --- |
| Draw calls | 301 | 27 | 306 | 9 |
| All WebGL calls | 1,408 | about 295 | 1,258 | 59 |
| Triangles | 127,000 | 65,000 | 93,000 | 69,000 |
| JavaScript, on the cloud container | about 2 ms | 0.2 ms | 1.8 ms | 0.1 ms |

Most of the website's 27 are the bloom pass. Building the shapes for a new tree takes
about a quarter of the time it did (45 ms instead of 190 with the JavaScript compiler
switched off, which is closer to how the app runs). **None of this is a frame rate, and
no phone has been timed.** On the website the cost that remains is the number of pixels,
which is what low power mode cuts.

The website's sparkles are drawn by its own component since the same day. The library's
divided by zero whenever a mote's middle fell exactly on a pixel, and the bloom pass
spread that one pixel over the whole picture as a white frame. With the software renderer
in the cloud container that was one frame in four.

### Replaying a tree (built, 26 December 2026)

A slider plays a tree growing day by day, on the website and in the app. The rules are in
`packages/tree/src/replay.ts`, as functions of the layout and a day, so both apps show the
same thing and the tests need no screen:

- `replayDays` lists the days on which something on the tree happened, oldest first. Those
  are the slider's stops. Calendar days would not do: the Now tree spans 93 years.
- `growthOn(layout, day)` says what there was by that day: which entries, which threads and
  how far each reaches, which links (both ends must be there) and which roots (a root is
  there once a storyline that carries its tag has begun). A neighbouring realm's small tree
  is drawn only for the links that lead to it, so a link out is there once the entry here
  and the event over there have both happened, and that event, its strand and its tree show
  with their first link.
- `grownTree` cuts the layout down to that, for the names and for what the pointer or a
  finger can hit. The camera and `TreeModel` keep the whole layout, so nothing jumps.
- `replayStep` is the state of the bar (open, seek, play, pause, tick, close), and
  `replayPace` how long a day stays: 24 seconds shared out over the tree's days, held
  between 0.26 and 0.8 seconds a day.

**The tree is laid out once, as it stands today.** Growing a layout day by day would move
every thread each time a storyline joined, and a reader could not follow one. So a replay
only hides. A storyline begins on `startedOn`, which the API now sends with every branch
(`branchSummarySchema`; optional, so an older API or fixture still parses, and the oldest
entry on the tree stands in). It is needed because a tree carries only the newest entries
of a long storyline.

**No shape is rebuilt while it plays.** `TreeModel.show` takes the growth with the rest of
the view. The list of numbers each thread's brightness is looked up in (above) became a
list of pairs: brightness, and how far along the thread is drawn. Every point of a thread
carries how far along it lies, and the shader drops what lies past the reach, with a soft
end. An orb shrinks to nothing as its brightness goes to zero. So a day's step costs the
same few numbers as pointing at a thread does. Entries that arrived on the day swell and
burn half again as bright, and the storyline they belong to is named.

Where the newest entries sit decides how growth looks. At the trunk (the default), a thread
stands whole from its first day, because its far tip is its past, and entries fill in from
the tip. At the tip, the thread ends just past its newest entry and grows outward.

The website's bar (`Replay.tsx`) is an ordinary range input, put beside the pages with a
portal: a personal tree's own bar runs along the whole foot of the page and would lie over
it. The app's (`replay/ReplayBar.tsx`) draws its own slider with a `PanResponder`, since
React Native has none, and tells screen readers it is adjustable. The app's camera fits the
tree into what the bar leaves free, once, when the replay opens: the room it keeps is the
bar at its tallest so far, so that a day with more to say does not move the tree.

Tested: 37 unit tests of the rules and of `TreeModel` with a growth
(`apps/web/test/replay.spec.ts`), one of the app's touch matching on a growing thread, and
the API's tests of `startedOn`. In a browser on 26 December 2026: the website on the public
trees, with and without neighbouring trees, and on a reader's own tree with a written
storyline, in both orders, at desktop and phone width, with reduced motion; the app's
preview on the public trees. **Not tried on a phone.** A merged storyline's twig is covered
by a unit test only, because no content has one yet.

### Personal trees (built)

In two steps. First a tree of up to 16 pinned public storylines, which needs no editor
and no moderation because everything in it is already public. Then storylines a person
writes: the owner edits directly, nodes are ordered by date and not by `seq`, the
provenance is a new value `personal`, and a personal storyline may link to a public node
but never the other way round.

**Step 1 was built on 19 December 2026**, in the API, the website and the mobile app.

| Route (all need a sign-in, all `private, no-store`) | Does |
| --- | --- |
| `GET /v1/me/trees` | The account's trees: id, title, pinned slugs, dates |
| `POST /v1/me/trees` | Makes one from a title. Refused with 422 at 3 trees |
| `GET /v1/me/trees/{id}` | One tree with everything the scene draws, in the same shape as a realm's tree and marked `personal` |
| `PATCH /v1/me/trees/{id}` | Renames it |
| `DELETE /v1/me/trees/{id}` | Deletes it |
| `PUT` and `DELETE /v1/me/trees/{id}/branches/{slug}` | Pins and unpins a storyline. Refused with 422 at 16, and with 404 for a storyline that does not exist or is merged into another |
| `GET /v1/branches` (public, cached) | Every storyline that can be pinned, for the list to tick from |

- `trees/{id}` holds the owner's account id, the title, the pinned slugs and two dates. The
  storylines themselves are not copied: the API draws the tree from the content it
  already holds in memory, so a pinned storyline is always as current as the public one,
  and one that is later withdrawn or merged simply stops being drawn.
- The limit of 3 is kept by a transaction that reads the owner's trees before it
  creates one; pinning and unpinning change the list of slugs in a transaction, so two
  pins sent at once are both kept.
- A tree that is neither the caller's nor shared with them answers 404, the same as one
  that does not exist, so an address does not reveal that a tree is there.
- Personal trees stay out of `meta/content`, Next's cache and the CDN. The website
  fetches one in the browser after the page paints, with the sign-in token; the page
  at `/y/[treeId]` is the same for everybody until then, and shows the Now tree behind
  a note to whoever may not see the tree.
- A storyline opened from a personal tree keeps that tree behind it, as with a realm.
- Renaming does not count as changing the tree, so it does not redraw the scene.
- "My trees" is a dialog on the website, and a screen in the app, opened from the row of
  realms. It is not a page of its own.

**Written storylines and sharing were built on 25 December 2026**, in the same three
places.

| Route (all need a sign-in, all `private, no-store`) | Does |
| --- | --- |
| `POST /v1/me/trees/{id}/storylines` | Starts a storyline together with its first entry, so none is ever empty |
| `GET`, `PATCH` and `DELETE /v1/me/trees/{id}/storylines/{storyline}` | Reads one with all its entries; changes its title, colour or whether it is over; deletes it |
| `POST /v1/me/trees/{id}/storylines/{storyline}/nodes` | Adds an entry |
| `GET`, `PUT` and `DELETE /v1/me/trees/{id}/nodes/{entry}` | Reads, replaces or deletes one entry. A storyline's only entry goes only with the storyline |
| `GET /v1/me/trees/{id}/readers` | The handles the tree is shared with and the addresses invited to it, for its owner |
| `PUT` and `DELETE /v1/me/trees/{id}/readers/{handle}` | Shares it with somebody, or stops. Sharing needs the owner's confirmed email address |
| `POST /v1/me/trees/{id}/invites` | Invites an email address, and writes to it when a mail server is set. Says whether an email went out |
| `DELETE /v1/me/trees/{id}/invites/{invitation}` | Takes an invitation back |
| `GET /v1/me/shared-trees` | The trees others share with the caller, and the invitations to the caller's confirmed address, at most 50 of each. Marks what the caller has not been told yet |
| `PUT /v1/me/shared-trees/{id}` | Accepts the invitation to a tree |
| `DELETE /v1/me/shared-trees/{id}` | Takes a tree off the caller's list, or turns the invitation down |
| `POST /v1/me/shared-trees/seen` | Remembers that the caller has been told about these trees |
| `POST /v1/me/shared-trees/{id}/report` | Reports one |

- **Limits** (`TREE_LIMITS`): 16 storylines per tree, pinned and written together; 30
  entries in a written storyline; 3 causes per entry; 20 readers per tree,
  counting the people invited; 30 days until an invitation lapses.
- **Order.** Entries are stored by date, and numbered only when they are read. Changing a
  date moves the entry, and nothing else has to be renumbered.
- **Provenance** is `personal`: neither "AI-drafted" nor "reviewed". A source is
  optional.
- **Links run one way.** A written entry can name a public one, or one on the same tree,
  as what led to it. Public pages never mention a personal tree.
- **Reads.** Drawing a tree is one read, because `trees/{id}` holds everything the scene
  draws. Opening an entry is one more. A tree at every limit stays under half of the
  1 MiB that Firestore allows a document.
- **A tree holds account ids, not handles**, so a reader who changes their handle keeps
  what was shared with them. Only the owner sees who the others are.
- **An answer of 404 covers every case in which the caller may not see a tree**, the same
  as before. Only the owner's routes change anything; a reader gets 404 from them too.
- **Sharing by handle tells the owner whether a handle exists.** Choosing a handle
  already does. Email addresses are never looked up.
- **An invitation has to be accepted.** The first design attached it by itself when
  somebody signed in with the address. That would have told the owner which handle belongs
  to an email address without asking its holder. So the owner sees the address they typed
  until the person accepts, and the answer to inviting is the same whether or not the
  address has an account. Turning an invitation down, or blocking the owner, changes
  nothing on the owner's list; the invitation lapses there in its own time.
- **Invitations are kept on the tree** (`invites`), not in a collection of their own, so
  that inviting, accepting and the limit of 20 are each one step on one document, and
  deleting the tree deletes them. `invitedEmails` repeats the addresses for the query.
- **Only a confirmed address counts**, read from the sign-in token on each request. It is
  not copied to the account.
- **The email** says who invites and links to the tree. It leaves out the tree's title,
  because this server would otherwise send strangers whatever somebody typed there. An
  email that fails is not tried again: the owner is told, and offered to write themselves.
- **Known gap:** somebody who is blocked can still have an invitation emailed to the person
  who blocked them, if they know the address, because the address is not looked up. The
  person is not shown it on the site, and the limit of 3 a day to one address holds.
- **What is new** is kept on the tree too: `unseenBy` for its readers, `seen` on an
  invitation. A client marks it when its card is closed or its list opened, so another
  device does not say it again. The clients ask again when somebody returns after more
  than five minutes; nothing is pushed.
- **A report** keeps one entry per reader and tree. The owner is not told, and nothing
  happens to the tree until a moderator decides (below).
- **Written text is shown as text.** No markup is read from it, and a source has to be an
  `http` or `https` address.

Not built:

- Push notifications, and an email when a tree is shared by handle.
- Images, videos and tags on what a person writes. Media waits for the rules on uploads
  (section 6); a written storyline has no root of its own.

### Reports, takedowns and blocking (built)

Built on 25 December 2026, in `apps/api/src/moderation` and `apps/api/src/accounts`, with
a page at `/moderation` on the website. The copy taken with a report, the address to object
to, the email to moderators and the suspension that outlives its account were added on
26 December 2026.

| Route (all need a sign-in, all `private, no-store`) | Does |
| --- | --- |
| `GET /v1/moderation/queue` | What waits for a decision, the longest waiting first, with every open report of it |
| `GET /v1/moderation/subjects/{kind}/{id}` | One reported thing with everything written on it, the open reports of it and the latest 20 that were decided about, each with whether the thing still reads as it did then, and what was decided before about it or its owner |
| `GET /v1/moderation/reports/{id}/copy` | What the thing said at the moment of that report |
| `POST /v1/moderation/subjects/{kind}/{id}/decisions` | `dismiss`, `take_down` (with a reason) or `put_back` |
| `POST /v1/moderation/accounts/{id}/decisions` | `suspend` (with a reason) or `reinstate` |
| `GET /v1/moderation/decisions` | What was decided, newest first |
| `GET /v1/me/blocks`, `PUT` and `DELETE /v1/me/blocks/{handle}` | The people the caller blocked. Up to 100 |

- **Moderators are named in the API's settings** (`MODERATORS`), not in the database, so
  no bug in a route can make somebody one. They are named by Firebase user id, because a
  handle can change hands. To anybody else the routes answer 403. A moderator cannot be
  suspended.
- **A moderator reads only what somebody reported.** Personal trees are private, and there
  is no route to browse them.
- **Taking down hides, it does not delete.** The owner still sees the tree with the reason
  on it, and can change it; nobody else does, and it cannot be shared. Putting it back
  restores who it was shared with.
- **A suspended account can read, and delete what is its own**, the account included, which
  Apple asks for in any case. One check in the guard refuses everything else, so
  a new feature is covered without doing anything. What the person shared is hidden.
- **The change comes first and the record second.** If the record fails, the report is
  still open and deciding again finishes the job.
- **Blocking works both ways.** Neither can share with the other, and each is taken off the
  other's trees at once. The other person is not told, but learns it if they try to share.
- **Other features plug in.** A new kind of thing that can be reported adds its name to
  `SUBJECT_KINDS` and a `SubjectHandler` that can show it, hide it and bring it back. The
  queue and the page need only a word for it.
- **Reads.** Opening the queue reads the open reports, at most 101, and the accounts in them.
  No copy is read until a moderator asks for one.
- **A report carries a copy of what it is about** (`ReportsService.file`). The feature's
  `SubjectHandler.look` already lays a thing out for a moderator to read; the same answer,
  taken at the moment of the report, is the copy. The report keeps a SHA-256 mark of it,
  and the page compares that with the mark of the thing as it stands, so "it reads the same
  now" costs no read of the copy. A full tree can be several megabytes, more than one
  Firestore document holds, so the copy is compressed and stored in pieces beside the
  report, written before the report itself. Reporting the same thing again replaces the
  report and its copy.
- **The address to object to is the API's to know** (`MODERATION_EMAIL`), and reaches both
  clients in `GET /v1/me` as `moderationEmail`. Everything that tells somebody of a
  suspension or a takedown ends with it (`ObjectTo` on the website and in the app).
- **Moderators are told by email** (`report-notices.ts`): at the confirmed address of each
  sign-in in `MODERATORS`, which the API asks Firebase for each time, since it keeps no
  addresses. At most one email an hour, counted in memory: the first report sends at
  once, later ones set a timer for the end of the hour, which sends one more if anything
  still waits. A restart or a second server costs an email too many, never one too few.
  The email carries no word that a user wrote, so nobody can use it to put a message of
  their own into a moderator's inbox.
- **A suspension that came back is written down as a decision with no moderator**
  (`AccountsService.recordReturn`). The decisions about the deleted account went with it,
  so this line is how a moderator finds the new account, and where "Reinstate" is offered.

Not built:

- **Keeping out somebody who uses another email address.** A suspension follows the
  mailbox, however it is written, and nothing else: no device, no network address.
- **Telling the person by email** that they were suspended or that something was taken
  down. They learn it when they next open their account or the tree.
- **A limit on how long a suspension waits** under the mark of a deleted account's address.
  It stays until somebody signs up with that address.
- Reports made before 26 December 2026 have no copy, and the page says so on each.
- Reporting a public storyline or a proposal.

### Community tab (built)

Built on 25 December 2026, in `apps/api/src/community`, with pages at `/c` on the website
and a "Community" tab in the app.

| Route | Does |
| --- | --- |
| `GET /v1/community` | The published trees, 20 at a time, `sort=newest` or `likes`, and with `realm` only those listed under it |
| `GET /v1/community/{id}` | One of them with everything its scene draws. `/storylines/{id}` and `/nodes/{id}` under it read what is written on it |
| `GET /v1/community/{id}/comments` | The comments on it, newest first |
| `GET`, `PUT` and `DELETE /v1/me/trees/{id}/publication` | The public copy of one's own tree: whether there is one, making or replacing it, and taking it back |
| `GET`, `PUT` and `DELETE /v1/me/community/{id}/like` | Whether the caller likes it, liking it, and taking that back |
| `POST /v1/me/community/{id}/comments`, `DELETE .../comments/{id}` | Commenting, and deleting a comment: one's own, or any on one's own tree |
| `GET /v1/me/community/{id}/taken-down-comments` | The caller's own comments on it that a moderator took down, with the reason |
| `POST /v1/me/community/{id}/report`, and the same under a comment | Reporting either |

- **What is published is a frozen copy**, so likes and comments stay about what people saw.
  What the owner changes later is private until they publish again, which replaces the copy
  and keeps its likes and comments. The public storylines pinned to it are not copied: they
  are drawn as they are now, like everywhere else.
- **The copy has an id of its own**, so its address says nothing about the private tree it
  was made from.
- **It says whose it is, and that nobody reviewed it**, in the list and on every panel.
  Publishing asks for a confirmed email address, and so do liking and commenting.
- **Taking it back deletes the copy** with its likes and comments. So does deleting the tree
  or the account. It is marked first and removed after, so that one cut off halfway is out
  of sight at once and is finished by asking again.
- **One like per account and tree.** The like is a document named after both, and the count
  is changed in the same transaction, so asking twice counts once.
- **Comments are flat plain text**, up to 1,000 characters. Nothing in them is read as markup
  or turned into a link. They cannot be edited.
- **Reading is the same for everybody and may be cached for 30 seconds**, and never served
  older than that, so what a moderator takes down is gone within half a minute. That is why
  the people a reader blocked are left out in the browser and in the app, not by the API.
- **Blocking**: somebody the author blocked can still read what is public, but not like or
  comment on it.
- **Taking down** a tree or a comment hides it from everybody. The author of a tree reads the
  reason under "Publish", and cannot publish that tree again; the writer of a comment reads
  it among the comments. A suspended account's trees and comments are hidden too.
- **Reads.** A page of the list costs one read per tree and one per author, opening a tree
  two, a written entry one or two more. No query needs an index set up by hand.

Not built:

- **Legal advice**, which the design asked for before launch. Publishing makes this site the
  place where strangers can say things about real people. It matters before the site is
  opened to people nobody here knows, not for trying it out.
- Telling somebody that their tree was liked or commented on.
- Looking up everything one person published, and searching by title.
- Pictures and videos on what people write, which wait for the rules on uploads (section 6).

### Following a storyline (built)

Built on 26 December 2026, in `apps/api/src/follows`, with `/following` and `/digest/stop`
on the website and a "Following" tab in the app.

| Route | Does |
| --- | --- |
| `GET /v1/me/follows` | What the caller follows, the storylines that grew first, each with the entries added and the entries that gained points since they last looked. Also their digest choice, and whether this server sends email at all |
| `PUT` and `DELETE /v1/me/follows/{slug}` | Following a storyline, and stopping. Both answer with the whole list |
| `POST /v1/me/follows/seen` | The caller has been told what grew on these storylines |
| `PATCH /v1/me/follows/digest` | `off`, `daily` or `weekly`, with the caller's time zone |
| `POST /v1/digests/stop?key=` | Stops the digests with the key from an email. No sign-in |

- **What grew is worked out from a storyline's shape, not from a log.** Content carries no
  time of change: an entry's id comes from its place, and its date is the day it was
  drafted. So a follow keeps how many points each entry had when the reader last looked.
  Entries beyond that list are new, and an entry with more points than it had has grown.
  This is right as long as storylines only grow at the head, which is all that "Add new
  info" proposes (section 4). An entry inserted in the middle would shift the rest and be
  reported wrongly, and a text that is only corrected is not reported at all.
- **One document per account**, as for trees. The list is one read, following is one
  transaction, and the limit of 50 keeps the document small. It is never put in the
  content, which is the same for everybody.
- **The number of followers is public and the followers are not.** The counts sit in one
  document, `meta/followers`, changed with `increment` in the transaction that follows or
  unfollows. The API holds them in memory, adds its own changes at once and reads the
  document again every five minutes, so a storyline's page costs no read for them. This is
  the number the pages used to call "Watching", and "most followed" sorts by it. With
  several API instances it can lag by five minutes.
- **Only a public storyline that is not merged can be followed.** One that is withdrawn
  later drops out of the list and stays in the record, in case it returns.
- **The notice is fetched, not pushed.** Both clients ask after sign-in and when the reader
  comes back after five minutes away, like the notice about shared trees. They show one
  card at a time, and somebody sharing a tree comes first.
- **A digest is due at 8:00 by the reader's own clock**, daily or on Mondays. The client
  sends its time zone (`Asia/Kolkata`) with the choice and the API works out the next
  morning there, summer time included. A timer in the API process looks every ten minutes
  for records whose `dueAt` has passed (`where dueAt <= now`, which needs no index).
- **Each one is claimed before it is sent**: a transaction moves `dueAt` to the next
  morning and notes what is about to be mailed, and only then does the email go out. So two
  API instances, or a crash, send it once or not at all, never twice.
- **Mailing something does not mark it as seen.** The record keeps two shapes: what the
  reader has seen and what the last digest covered. The next digest leaves out what either
  covers, and the site goes on showing it as new until the reader looks.
- **No address is stored.** The API asks Firebase for the account's confirmed address at
  the moment of sending, and sends none to an unconfirmed one. That needs the service
  account, as deleting an account does. Until `SMTP_URL`, `MAIL_FROM` and `SITE_URL` are
  set the timer does not run.
- **Stopping needs no sign-in, and opening the link stops nothing.** The key is the account
  id and a random secret kept in the record. The email carries `List-Unsubscribe` and
  `List-Unsubscribe-Post`, which lets a mail program stop them with one press; the link in
  the text leads to a page with a button, because scanners open links by themselves. The
  route is limited by address.
- **The website's pages can trail the notice by a few minutes.** The card comes straight
  from the API, which learns of new content within a minute; a storyline's page is cached
  for a few minutes more.
- **Reads and writes.** Opening the site signed in is one more read. A follow is one read
  and two writes, a digest one read and one write per account that is due, and the timer's
  query costs one read when nobody is.

Not built:

- Push notifications, and flying the camera to what grew.
- A log of what changed and when. Without one a digest cannot say when something was
  added, and cannot report a correction.
- Following a tag, a realm, or a tree somebody wrote or published.
- Bounce handling, and a count of how many digests went out. One provider's SMTP account
  carries the invitations and the digests alike.

### Order of work

1. Realms. **Built.**
2. Lighter scene: instanced node orbs, lower quality on weak GPUs. **Built**, the second
   as low power mode.
3. Personal tree of pinned storylines: the `trees` collection, the private API path,
   the My trees tab. **Built**, on the website and in the mobile app.
4. Sharing by handle, then email invitations. **Built.**
5. Editor for written storylines. **Built.** The same forms later serve review of public
   proposals.
6. Safety groundwork: rate limits, report queue, takedowns, blocking. **Built.**
7. Community tab. **Built**, on the website and in the mobile app.
8. Following a storyline, with a notice and a digest. **Built**, on the website and in the
   mobile app.

## 11. "Catch me up" recaps (built)

`apps/api/src/recaps`, 26 December 2026. One press on a public storyline gives a recap
of all of it: where things stand, or how it ended, and how it got there in up to eight
steps. Claude writes it through the Claude API.

### How a recap is made

1. A reader presses the button. The website or the app sends
   `POST /v1/branches/{slug}/recap`, which needs no sign-in and is never cached.
2. The API works out a fingerprint of what a recap would be written from: the storyline's
   title and state, the headlines, dates and points of its newest 40 entries, and the
   sources of those points. A recap kept under that fingerprint is the answer (`ready`).
3. Otherwise the API starts the writing and answers `writing` at once. Nobody waits on a
   request for the model, which can take longer than a load balancer lets a request live.
   The reader's side asks again every 2.5 seconds, for up to two and a half minutes.
4. Claude is given the storyline as text, with every point named by entry and position
   (`3.2`), and instructions to say only what the points say and to name the points behind
   each statement. The answer must fit a schema (structured outputs).
5. The API turns the names back into entries and sources. A statement that names no point
   that exists, or runs past 600 characters, is dropped; without a "where things stand" or
   any step, there is no recap. What is left is kept and handed to everybody.

So a recap is written once for each state of a storyline, however many people ask, and
again only after the storyline changed and somebody asks. Counters and colours do not
change the fingerprint. `RECAP_VERSION` is part of it: raising that number has every
recap written again, which is what to do after changing the instructions.

### What keeps it honest, and what does not

- **Sources are never the model's.** A recap carries the ids of entries and the addresses
  those entries already cite. The model returns names of points and nothing that becomes
  a link.
- **The storyline is material, not instructions.** It is sent inside tags with its markup
  escaped, and the instructions say to treat it as text to summarise. That matters once
  proposals from strangers are merged into storylines.
- **Private writing is never sent.** Storylines a person wrote on their own tree have no
  recap: `recap` is false on them and the route knows only public ones.
- **Nothing checks that a statement says what its points say.** A model can blur an
  attribution or join two facts wrongly. The recap says so under itself, and the entries
  are one press away. A second pass that checks each statement against its points would
  be the next step if recaps turn out to drift.
- **The drafts themselves are unreviewed** (section 1), and a recap of them is no better.

### When it does not work

- **No key**: `recap` is false on every storyline and the button is not shown.
- **The model declines** (`refusal`), runs out of room, or breaks the schema: the request
  already carries `fallbacks: "default"`, a beta with which Anthropic's API tries a
  declined request on another model it picks. What still fails is told to the reader as
  "could not be written", and the same storyline is not tried again for a minute.
- **The Claude API cannot be reached, or refuses the key**: logged with its reason, told
  to the reader as "cannot be written right now".
- **Too many**: 100 new recaps a day for the whole site (`recap` in `LIMITS`), counted for
  everybody together because one account pays. The count is in memory, like most limits.
- **Two API instances** can each write the same recap once. The second overwrites the first.

### Not known, not built

- **Nothing has been written by the real Claude API.** The walk-through used a stand-in
  server and recaps written by hand, and the tests use the same kind of stand-in. Quality,
  the time one takes and the cost are open until a key is set and a few are read.
- Recaps are in English and only as long as the instructions ask. There is no recap of a
  tag, a realm or "since I last looked", and none written ahead of time when a storyline
  changes: the first reader after a change waits.
- The model is `claude-opus-5-6` (`RECAP_MODEL`), at medium effort. Whether a smaller model
  writes them well enough is a question for after the first real ones.

## 12. Sharing a view (built)

Built on 26 December 2026. A view is three things: what is open (a tree, a storyline, an
entry or a tag), the tree it stands on, and how the reader turned and zoomed that tree.
The website's addresses already said the first. A shared link says all three.

**One format, in `packages/tree/src/share.ts`.** Both clients write and read links with
it, so a link made in one opens the same view in the other.

- `on` names the tree behind: `now`, a realm, `y.<id>` for a personal tree or `c.<id>` for
  a published one. It is written only when the address alone would open another tree. A
  storyline opened from the Now tree is the usual case: `/b/<slug>` by itself opens on its
  own realm's.
- `turn`, `tilt` and `zoom` are relative to the pose the camera takes by itself
  (`poseFor`). Each camera keeps that pose apart from where a hand moved it, and the link
  carries the difference in whole degrees and percent. An absolute camera position would
  frame something else on a screen of another shape, or once the tree has grown. Values
  are clamped when read, and each client clamps again to what its own controls allow.

**Website.** `TreeBehind`, in the root layout, fetches the tree that `on` names and puts
it behind the page if it draws what is open; otherwise the page's own tree stays, which is
also what somebody gets who may not see a personal tree. `CameraRig` reads the three
numbers from the address. The share button is outside the canvas, so it asks the scene
through a small handle (`components/share/scene.ts`) for the camera's offset and for one
frame.

**The picture** is put together in the browser (`lib/share/picture.ts`): one frame of the
WebGL canvas, drawn on demand since nothing keeps the last one, then the names from the
label layer redrawn over it word by word, then a caption band underneath. Nothing is
uploaded.

**The preview a chat shows** is a different picture, because a server has no WebGL. Each
route that shows a tree has an `opengraph-image.tsx`; `lib/share/card.tsx` projects the
same layout (`layoutTree`, `poseFor`) through a camera and draws it as an SVG inside
`next/og`. A personal tree cannot be read without its reader's sign-in, so its links get
the Now tree's picture. The preview does not follow `on`, `turn`, `tilt` or `zoom`: it
shows what the address opens, as it stands by itself. Every card is drawn when it is asked
for. The home page's would otherwise be drawn once at build time, and `next build` fails
on it: with Cache Components an `ImageResponse` this large does not finish inside the
prerender, hence the `connection()` in `app/opengraph-image.tsx`.

**Mobile app** (`apps/mobile/src/share`). The button builds the website's address for the
view (`sharePath`) and hands it to the phone's share sheet. Incoming links are heard with
React Native's `Linking`, in the website's form, the app's own (`yggdrasil://`) and Expo
Go's (`exp://…/--/…`). A public storyline or entry does not say its tree, so the API is
asked for its realm first. The tree is then put on screen before what was open is opened:
the other way round, a storyline's panel would call in its own realm's tree over the one
the link asked for.

**Not built.** Links to the website opening the app (section 8). A picture from the app,
which would need a snapshot of the GL view and a module to hand a file to the share sheet.
Short links. A preview that shows a personal tree.
