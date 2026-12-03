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
(PGlite), applies the migrations and loads the demo graph. **The demo content is
illustrative, not verified reporting**, and the UI says so.

Other commands, all from the repo root:

| Command | What it does |
| --- | --- |
| `pnpm test` | API tests (boot the app in-process against the embedded database) |
| `pnpm typecheck` | Type-check every package |
| `pnpm build` | Production builds. The web build calls the API, so the API must be running |

## Layout

```
apps/api         NestJS 12 on Fastify. Postgres via Drizzle. Serves /v1/*
apps/web         Next.js 16 (App Router, Cache Components) + three.js scene
packages/shared  The API contract: Zod schemas, types and content limits
docs/            Architecture, scaling, deployment, open questions
```

`packages/shared` is the single source of truth for what the API returns. The API builds
its responses to those schemas and the web app parses every response against them, so a
contract change that one side misses fails loudly instead of rendering wrong data.

## Configuration

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `DATABASE_URL` | api | unset | Postgres connection string. Unset means embedded demo database. Required when `NODE_ENV=production` |
| `DB_POOL_MAX` | api | `10` | Connection pool size per API instance |
| `PORT`, `HOST` | api | `4000`, `0.0.0.0` | Listen address |
| `WEB_ORIGINS` | api | `http://localhost:3000` | Comma-separated origins allowed by CORS |
| `API_URL` | web | `http://127.0.0.1:4000` | Where the web server reaches the API |

Against a real Postgres:

```bash
pnpm --filter @yggdrasil/api db:migrate   # apply migrations
pnpm --filter @yggdrasil/api build
pnpm --filter @yggdrasil/api db:seed      # optional demo graph; refuses in production
```

This path is written but has not been run against a real server yet. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for what is and is not built.
