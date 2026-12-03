# Yggdrasil (working name)

A knowledge graph of current events drawn as a glowing world tree. Every thread is a
storyline, every light on it is a moment, every root is a tag. Clicking a light flies
the camera to it and opens what happened there; where another storyline flowed in, the
overlay splits to show both.

The name and the `@yggdrasil/*` package scope are placeholders.

## Run it

Needs Node 22+ and pnpm 9.

```bash
pnpm install
pnpm dev
```

- Web: http://localhost:3000 (Next picks the next free port if 3000 is taken)
- API: http://localhost:4000 (`/health`, `/v1/tree`)

No database to install. With `DATABASE_URL` unset, the API starts an in-memory Postgres
(PGlite), applies the migrations and loads the storylines under `apps/api/content`.
**Those storylines were researched and written by AI agents and have not been reviewed
by a person.** Every point links to its source, and the UI labels them "AI-drafted, not
yet reviewed".

Sign-in is off until you connect it (next section); the site is read-only without it.

Other commands, all from the repo root:

| Command | What it does |
| --- | --- |
| `pnpm test` | API tests (boot the app in-process against the embedded database) |
| `pnpm typecheck` | Type-check every package |
| `pnpm build` | Production builds. The web build calls the API, so the API must be running |
| `pnpm emulators` | Starts a local Firebase Auth emulator on port 9099 |
| `node apps/api/content/check.mjs` | Checks the drafted storylines against the content rules |
| `node apps/api/content/check-links.mjs` | Asks every cited address whether it still exists |

## Sign-in

Accounts use Firebase Authentication: email and password, with a confirmation email.
Firebase keeps the email address and password. The API only verifies the token Firebase
issues and keeps its own record per account (handle, trust points).

### Try it locally, with no Firebase project

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm emulators   # in one terminal
pnpm dev         # in another
```

The emulator sends no email. The confirmation link is printed in the emulator's
terminal; open it, then choose "I've confirmed it" in the account dialog. Accounts made
this way disappear when the emulator stops.

### Connect a real Firebase project

This path is written but has only been tried against the emulator.

1. In the Firebase console, create a project. Under Authentication, enable the
   Email/Password sign-in method.
2. Under Project settings, add a Web app and copy its `apiKey`, `authDomain`,
   `projectId` and `appId` into `apps/web/.env.local` as the four
   `NEXT_PUBLIC_FIREBASE_*` values. Remove the emulator line.
3. In `apps/api/.env`, set `FIREBASE_PROJECT_ID` to the same project id and remove
   `FIREBASE_AUTH_EMULATOR_HOST`.
4. When the site has a real domain, add it under Authentication > Settings >
   Authorized domains.

The web values are public by design: every visitor's browser receives them. The API
needs no Firebase key at all.

## Content

The storylines are JSON files under `apps/api/content/storylines`, one per storyline,
with the links between them in `apps/api/content/influences.json`. They were drafted by
AI research agents working from the brief in
[apps/api/content/README.md](apps/api/content/README.md), which also describes the file
format. The rules a draft must meet are checked by `check.mjs`: every point has a source,
at least four different websites per storyline, at most a quarter of the points from
Wikipedia, dates in order.

Passing the check means a draft is well formed and its links exist. It does not mean
the facts are right. Every point has been checked once against its cited page by a second
set of AI agents, which corrected about three in ten. No person has reviewed any of it.

## Layout

```
apps/api         NestJS 12 on Fastify. Postgres via Drizzle. Serves /v1/*
apps/api/content The AI-drafted storylines, their brief and their checks
apps/web         Next.js 16 (App Router, Cache Components) + three.js scene
packages/shared  The API contract: Zod schemas, types and content limits
docs/            Architecture, scaling, deployment, open questions
firebase.json    Local emulator settings
```

`packages/shared` is the single source of truth for what the API returns. The API builds
its responses to those schemas and the web app parses every response against them, so a
contract change that one side misses fails loudly instead of rendering wrong data.

The browser reaches the API through the website's own origin: `/api/v1/...` is forwarded
by Next to the API, so there are no cross-origin requests.

## Configuration

The API reads `apps/api/.env` if it exists; the website reads `apps/web/.env.local`.

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `DATABASE_URL` | api | unset | Postgres connection string. Unset means an embedded in-memory database. Required when `NODE_ENV=production` |
| `DB_POOL_MAX` | api | `10` | Connection pool size per API instance |
| `CONTENT_SET` | api | `drafts` | What an empty database is filled with: `drafts` for the AI-drafted storylines, `demo` for the invented fixture the tests use |
| `PORT`, `HOST` | api | `4000`, `0.0.0.0` | Listen address |
| `WEB_ORIGINS` | api | empty | Comma-separated origins allowed to call the API directly from a browser. Empty allows any localhost port in development and none in production. The website itself needs no entry |
| `FIREBASE_PROJECT_ID` | api | unset | Firebase project whose sign-in tokens are accepted. Unset turns sign-in off |
| `FIREBASE_AUTH_EMULATOR_HOST` | api | unset | Address of the local Auth emulator. The API refuses to start with this set in production, because the emulator's tokens are unsigned |
| `API_URL` | web | `http://127.0.0.1:4000` | Where the web server reaches the API. Also read at build time, for the `/api` forwarding |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._APP_ID` | web | unset | The Firebase web app's public config. Unset turns sign-in off. Read at build time |
| `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` | web | unset | Address of the local Auth emulator, such as `http://127.0.0.1:9099` |

Against a real Postgres:

```bash
pnpm --filter @yggdrasil/api db:migrate   # apply migrations
pnpm --filter @yggdrasil/api build
pnpm --filter @yggdrasil/api db:seed      # loads the drafted storylines into the empty database
```

This path is written but has not been run against a real server yet. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for what is and is not built.
