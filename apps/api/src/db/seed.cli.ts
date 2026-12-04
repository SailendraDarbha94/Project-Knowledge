/**
 * Makes Firestore hold the storylines written in this repository:
 *   pnpm --filter @yggdrasil/api build && pnpm --filter @yggdrasil/api db:seed
 *
 * Needs `DATABASE=firestore`. Loads the AI-drafted storylines under
 * `apps/api/content`; with `CONTENT_SET=demo` it loads the invented demo
 * fixture instead, which is refused in production.
 *
 * Safe to run again: storylines that have not changed are left alone. It
 * also REMOVES any storyline in Firestore that is not in the files, so once
 * the site itself can change content, this command must stop being the way
 * content gets there.
 */
import { loadEnv, loadEnvFile } from '../config.js';
import { toContent } from './content.js';
import { chooseGraph, openStores } from './stores.js';

loadEnvFile();
const env = loadEnv();
if (env.DATABASE !== 'firestore') {
  throw new Error('Set DATABASE=firestore: kept in memory, the content loads itself on every start.');
}
const graph = chooseGraph(env);
if (graph.provenance === 'demo' && env.NODE_ENV === 'production') {
  throw new Error(
    env.CONTENT_SET === 'demo'
      ? 'Refusing to load demo data into a production database.'
      : 'No drafted storylines found under apps/api/content, and demo data is refused in production.',
  );
}

const stores = await openStores(env);
try {
  const content = toContent(graph);
  const report = await stores.content.replace(content);
  await stores.accounts.reserveHandles(content.authors);
  const kind = graph.provenance === 'ai_draft' ? 'AI-drafted storylines' : 'demo storylines';
  console.log(
    `${stores.description}: wrote ${report.written.length} ${kind}, ` +
      `left ${report.unchanged.length} unchanged, removed ${report.removed.length}.`,
  );
  if (report.removed.length > 0) console.log(`Removed: ${report.removed.join(', ')}`);
} finally {
  await stores.close();
}
