/**
 * Loads the demo graph into the Postgres at DATABASE_URL (development only):
 *   pnpm --filter @yggdrasil/api build && pnpm --filter @yggdrasil/api db:seed
 */
import { loadEnv } from '../config.js';
import { openDatabase } from './database.js';
import { seed } from './seed.js';

const env = loadEnv();
if (!env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL: the embedded database seeds itself.');
}
if (env.NODE_ENV === 'production') {
  throw new Error('Refusing to load demo data into a production database.');
}

const handle = await openDatabase(env);
try {
  await seed(handle.db);
  console.log('Demo graph loaded.');
} finally {
  await handle.close();
}
