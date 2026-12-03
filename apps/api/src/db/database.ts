import { fileURLToPath } from 'node:url';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import type { Env } from '../config.js';
import * as schema from './schema.js';
import { seed } from './seed.js';

/** The driver-independent database type every provider injects. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  db: Database;
  /** True when running on the in-process development database. */
  embedded: boolean;
  close(): Promise<void>;
}

/** `drizzle/` sits two levels above this file in both `src/db` and `dist/db`. */
const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * With `DATABASE_URL` set, connects to that Postgres through a pool and leaves
 * migrations to the release step (`pnpm db:migrate`). Without it, starts an
 * in-memory Postgres (PGlite), migrates it and loads the demo graph, so
 * `pnpm dev` needs no infrastructure.
 */
export async function openDatabase(
  env: Pick<Env, 'DATABASE_URL' | 'DB_POOL_MAX' | 'NODE_ENV'>,
): Promise<DatabaseHandle> {
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
    });
    return {
      db: drizzlePg(pool, { schema }),
      embedded: false,
      close: () => pool.end(),
    };
  }

  if (env.NODE_ENV === 'production') {
    throw new Error(
      'DATABASE_URL is required in production: the embedded database loses its data on every restart.',
    );
  }

  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  await seed(db);
  return { db, embedded: true, close: () => client.close() };
}
