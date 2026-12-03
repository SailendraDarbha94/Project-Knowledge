/**
 * Fills the empty Postgres at DATABASE_URL:
 *   pnpm --filter @yggdrasil/api build && pnpm --filter @yggdrasil/api db:seed
 *
 * Loads the AI-drafted storylines under `apps/api/content`. With
 * `CONTENT_SET=demo` it loads the invented demo fixture instead, which is
 * refused in production.
 */
import { loadEnv } from '../config.js';
import { chooseContent, openDatabase } from './database.js';
import { seed } from './seed.js';

const env = loadEnv();
if (!env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL: the embedded database fills itself.');
}
const content = chooseContent(env);
if (content.provenance === 'demo' && env.NODE_ENV === 'production') {
  throw new Error(
    env.CONTENT_SET === 'demo'
      ? 'Refusing to load demo data into a production database.'
      : 'No drafted storylines found under apps/api/content, and demo data is refused in production.',
  );
}

const handle = await openDatabase(env);
try {
  await seed(handle.db, content);
  console.log(
    content.provenance === 'ai_draft'
      ? `Loaded ${content.branches.length} AI-drafted storylines.`
      : 'Demo graph loaded.',
  );
} finally {
  await handle.close();
}
