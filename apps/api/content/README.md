# Drafted content

Storylines drafted by AI research agents, one JSON file each under `storylines/`, plus
`influences.json` for the links between them. The API loads these into the database on
start (see `src/db/drafts.ts`). Readers see them labelled "AI-drafted, not yet reviewed".

Check everything with:

```bash
node apps/api/content/check.mjs            # all storylines and the influences
node apps/api/content/check.mjs <slug>     # one storyline
```

A person marks nodes reviewed with `review.mjs`; see "Reviewing content" in the
repository README. Agents never add or edit a node's `review`.

The rest of this file is the brief every drafting agent works from.

---

## Brief for a drafting agent

You are drafting one storyline for a site that shows world events as a tree. A storyline
is a chain of dated **nodes** (moments). Each node holds a few dated **points**, and every
point names its source. Readers will see your draft labelled "AI-drafted, not yet
reviewed", so accuracy and sourcing matter more than coverage.

Your task message gives you the storyline's `slug`, working title, realm, colour, status
and scope, and today's date.

### What to produce

1. Write exactly one file: `apps/api/content/storylines/<slug>.json` (the task message
   gives the absolute path).
2. Run `node apps/api/content/check.mjs <slug>` (absolute path in the task message) and
   fix the file until it prints `ok`.
3. Do not create, edit or delete any other file. Do not run git, install anything or
   start servers.

### Format

```json
{
  "slug": "<slug>",
  "title": "<title, at most 60 characters>",
  "realm": "<realm from the task message>",
  "color": "<colour from the task message>",
  "status": "active or concluded",
  "draftedOn": "<today's date, YYYY-MM-DD>",
  "nodes": [
    {
      "headline": "A plain statement of what happened, at most 140 characters",
      "occurredOn": "YYYY-MM-DD, the day this moment began",
      "occurredUntil": "YYYY-MM-DD if it ran for a period, otherwise null",
      "tags": ["1 to 5 tags from the list below"],
      "points": [
        {
          "date": "YYYY-MM-DD, or null when the exact day is not known",
          "text": "One or two plain sentences, at most 320 characters.",
          "sourceUrl": "https://...",
          "otherSourceUrls": ["https://... (optional: other outlets that say the same)"]
        }
      ],
      "media": [{ "kind": "link or youtube", "url": "https://...", "title": "At most 140 characters" }]
    }
  ],
  "links": [
    {
      "direction": "from or to",
      "otherSlug": "<slug of another storyline>",
      "thisNode": 3,
      "otherEvent": "The event in the other storyline, with its date",
      "note": "One sentence on how one shaped the other"
    }
  ]
}
```

- **nodes**: 5 to 8, oldest first. Each is one turning point or phase. Together they
  should let someone new follow the storyline from its beginning to its end, or to today.
- **points**: 3 to 6 per node, oldest first.
- **otherSourceUrls**: optional, at most 4 per point. Readers are told how many outlets
  say each point, counted from these. See research rule 5.
- **realm**: the one realm the storyline lives in: `war`, `technology` or `economy`
  (`REALMS` in `packages/shared`). A storyline that touches another realm still has one
  home; say what it touches in `links`.
- **tags**: what a node is about, never its realm. Only `geopolitics`, `business`, `ai`,
  `energy`, `climate`, `space`, `global-economy`, `trade`; the regions `europe`,
  `middle-east`, `south-asia`, `asia-pacific`; and the themes `nuclear`, `sanctions`,
  `antitrust`, `chips`. Use a region or theme wherever one fits: they are what tells
  storylines in the same realm apart.
- **media**: 0 to 3 per node. Only pages or official videos you actually found. One
  authoritative overview or primary document per node is plenty. Leave it empty rather
  than guess.
- **links**: 0 to 8 suggestions of how this storyline connects to the others named in
  your task message. `from` means the other storyline shaped this one; `to` means this
  one shaped the other. `thisNode` is the 1-based position of the node in your file.
- **status**: `active` if the story is still developing, `concluded` if it is over.

### Research rules

1. **Do not write from memory.** Use web search and open pages. Check every fact against
   a page you opened in this session.
2. **Every point needs a `sourceUrl`** for a page you actually opened, or whose content
   you saw in search results, that supports that specific point. Never invent or guess a
   URL. If you cannot source a claim, leave the claim out.
3. **Prefer authoritative sources**: reference works (Britannica); museums and archives
   (Imperial War Museums, national archives, the Library of Congress, the US State
   Department's Office of the Historian); official bodies and primary documents (the UN,
   IAEA, IEA, NASA, government sites, company newsrooms, investor-relations pages, SEC
   filings); and established news organisations (Reuters, AP, BBC, major newspapers).
4. **Use at least 4 different websites.** Wikipedia may be the source for at most a
   quarter of the points; use it mainly to find better sources.
5. **Say who else says it.** When you saw a second outlet state the same thing as a
   point, add its page to that point's `otherSourceUrls`. It must be a different outlet
   from `sourceUrl`, not another page of the same one, and not a page that only repeats
   the first (a syndicated copy, or an article quoting it as its source). It must
   support the whole point: the event, the date and each number. Do this first for
   large or disputed claims: casualty figures, sums of money, who did what. Leave the
   field out when you found nobody else, rather than guess. One exception: where the
   point itself says that two outlets differ on a detail and names them, the second
   outlet's page goes here too, so that a reader can open both. It must still report
   the same event and date.
6. **Check dates.** Give the exact day where sources give one. Otherwise set `date` to
   `null` and say the month or year in the text.
7. **For an active storyline, the last node is where things stand today.** Search
   specifically for developments in the most recent months. Do not assume the situation
   is as you remember it. The last points should be the latest confirmed developments.

### Writing rules

- Your own words. Do not copy sentences from a source.
- Neutral and factual. No words of judgement, no speculation, no predictions.
- Where facts are disputed (casualty figures, who started something, who won), say who
  claims what, or give the range and who reports it.
- Plain language: short sentences. Explain an unfamiliar term the first time.
- Plain text only: no markdown, no URLs in the text, no quotation longer than a few words.

### When you are done

Reply with a short report, under 150 words: how many nodes and what period they cover;
the websites you relied on most; anything you were unsure of or left out because you
could not source it; any disputed points and how you handled them; and whether you
changed the title. Do not paste the file.

---

## Brief for a fact-checking agent

You are checking part of one drafted storyline against its sources. A drafting agent
wrote it under the brief above, often from search-result text because pages would not
open. Your job is to find what is wrong and fix it, not to confirm the draft.

Your task message names the storyline, which points to check, today's date, and how
many web searches you may use.

### How to check a point

1. **Open the cited page first.** Opening a page does not count against your search
   limit. Read what it says about the claim: the event, the date, each number, each
   name, and who is said to have said or done what.
2. **Search only when you need to**: the page will not open, it does not support the
   point, or the claim is large and rests on a single source. One search can cover
   several related points. Stop when you reach your limit.
3. Give each point one verdict:
   - **confirmed**: the cited page, or another reliable page you saw, supports it as
     written.
   - **corrected**: the event is real but a date, number, name or attribution is
     wrong. Fix the text or date to match the source.
   - **re-sourced**: the claim holds but the cited page does not show it. Point
     `sourceUrl` at a page you saw that does.
   When another reliable outlet you opened says the same as a point you confirmed, add
   its page to the point's `otherSourceUrls` (drafting research rule 5). Check the
   pages already listed there as you check `sourceUrl`, and remove any that does not
   support the point.
   - **removed**: no reliable source supports it, or sources contradict it.
   - **unconfirmed**: you could not open the source and ran out of searches. Leave it
     as it is and report it.

### What you may change

- Edit only the storyline file named in your task message, and only as far as the
  verdicts require: point text, point date, `sourceUrl`, `otherSourceUrls`, and a node's
  `headline`, `occurredOn` or `occurredUntil` when a correction or removal makes them
  wrong.
- A node must keep at least 3 points. If removing a point would leave fewer, replace
  it with a different fact about the same moment that you have confirmed. If you
  cannot, leave the point in place and report it as a problem.
- Do not add nodes, reorder nodes or rewrite points that are fine. Do not touch points
  outside your assignment unless you find a clear error, and say so if you do.
- Keep to the drafting rules above: your own words, neutral, disputed claims
  attributed, no invented addresses.
- Run `node apps/api/content/check.mjs <slug>` and leave it printing `ok`.

### When you are done

Reply with a report under 250 words: how many points got each verdict; every
correction as "was, now, source"; every removal and why; every point left unconfirmed;
anything that surprised you; and how many searches you used. Do not paste the file.
