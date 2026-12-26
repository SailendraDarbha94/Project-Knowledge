/**
 * Asks every source and media URL in the drafted storylines whether it still answers.
 *
 *   node apps/api/content/check-links.mjs              all storylines
 *   node apps/api/content/check-links.mjs world-war-i  one storyline
 *
 * A 404 or 410 means the page does not exist: a dead link, or a URL that was
 * never real. Those fail the check. A 401, 403 or 429 only means the site
 * turns away automated visitors, and a network error may be temporary, so
 * those are listed but do not fail it. This checks that a page exists, not
 * that it says what the point claims.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STORYLINES = join(dirname(fileURLToPath(import.meta.url)), 'storylines');
const PARALLEL = 8;
const TIMEOUT_MS = 20_000;
const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
  'accept-language': 'en',
};

const only = process.argv[2];
const slugs = only
  ? [only]
  : readdirSync(STORYLINES)
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -5))
      .sort();

/** url -> where it is used, so each address is fetched once. */
const uses = new Map();
for (const slug of slugs) {
  const draft = JSON.parse(readFileSync(join(STORYLINES, `${slug}.json`), 'utf8'));
  draft.nodes.forEach((node, n) => {
    const note = (url, what) => {
      const list = uses.get(url) ?? [];
      list.push(`${slug}#${n + 1} ${what}`);
      uses.set(url, list);
    };
    node.points.forEach((point, p) => {
      note(point.sourceUrl, `point ${p + 1}`);
      (point.otherSourceUrls ?? []).forEach((url) => note(url, `point ${p + 1}, another source`));
    });
    node.media.forEach((item, m) => note(item.url, `media ${m + 1}`));
  });
}

async function probe(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const response = await fetch(url, {
        method,
        headers: HEADERS,
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Some servers answer HEAD with an error but serve the page to GET.
      if (method === 'HEAD' && response.status >= 400) continue;
      return response.status;
    } catch (error) {
      if (method === 'GET') return error.cause?.code ?? error.name;
    }
  }
  return 'unknown';
}

const queue = [...uses.keys()];
const results = new Map();
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let url = queue.pop(); url; url = queue.pop()) {
      results.set(url, await probe(url));
    }
  }),
);

const missing = [];
const refused = [];
const unreachable = [];
for (const [url, status] of results) {
  if (status === 404 || status === 410) missing.push([url, status]);
  else if (status === 401 || status === 403 || status === 429) refused.push([url, status]);
  else if (typeof status !== 'number' || status >= 400) unreachable.push([url, status]);
}

const show = (title, list) => {
  if (list.length === 0) return;
  console.log(`\n${title} (${list.length})`);
  for (const [url, status] of list.sort()) {
    console.log(`  ${status}  ${url}`);
    console.log(`        used by ${uses.get(url).join(', ')}`);
  }
};
const answered = results.size - missing.length - refused.length - unreachable.length;
console.log(`${results.size} addresses checked: ${answered} answer, ${refused.length} turn away automated visitors, ${unreachable.length} could not be reached, ${missing.length} do not exist.`);
show('DO NOT EXIST', missing);
show('Could not be reached', unreachable);
if (process.argv.includes('--all')) show('Turn away automated visitors', refused);

process.exit(missing.length > 0 ? 1 : 0);
