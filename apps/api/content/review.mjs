/**
 * Lets a person review drafted storylines node by node and mark each one
 * reviewed. A reviewed node is shown on the site as checked by a person
 * instead of "AI-drafted, not yet reviewed".
 *
 *   node apps/api/content/review.mjs                                  how far review has got
 *   node apps/api/content/review.mjs <slug> --by <handle>             review the nodes still to do
 *   node apps/api/content/review.mjs <slug> --by <handle> --node 3    review (or re-review) one node
 *   node apps/api/content/review.mjs <slug> --unmark 3                take a review off
 *
 * Reviewing means opening every point's source and confirming it says what
 * the point says. The review is written into the storyline's file together
 * with a fingerprint of the node, so editing the node later voids it, and
 * `check.mjs` fails until someone reviews it again. Commit the file to
 * publish the review; `db:seed` carries it to Firestore.
 *
 * Needs the shared package built: `pnpm --filter @yggdrasil/shared build`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  draftNodeFingerprint,
  draftReviewSchema,
  handleSchema,
  storylineDraftSchema,
} from '@yggdrasil/shared';

const STORYLINES = join(dirname(fileURLToPath(import.meta.url)), 'storylines');

function fail(message) {
  console.error(message);
  process.exit(1);
}

/**
 * The storyline files are written in two styles: plain two-space JSON, and the
 * same with tags and media kept on one line. Writing a file back in the style
 * it already has keeps a review's diff down to the lines it adds.
 */
function compact(value, depth = 0, key = '') {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const isArray = Array.isArray(value);
  if (isArray && value.length === 0) return '[]';
  if (isArray && value.every((item) => item === null || typeof item !== 'object')) {
    return `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
  }
  if (!isArray && key === 'media') {
    return `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
  }
  const pad = '  '.repeat(depth + 1);
  const items = isArray
    ? value.map((item) => pad + compact(item, depth + 1, key))
    : Object.entries(value).map(([k, v]) => `${pad}${JSON.stringify(k)}: ${compact(v, depth + 1, k)}`);
  const [open, close] = isArray ? ['[', ']'] : ['{', '}'];
  return `${open}\n${items.join(',\n')}\n${'  '.repeat(depth)}${close}`;
}

function load(slug) {
  const path = join(STORYLINES, `${slug}.json`);
  if (!existsSync(path)) fail(`No storyline "${slug}" at ${path}`);
  const text = readFileSync(path, 'utf8');
  const raw = JSON.parse(text);
  const parsed = storylineDraftSchema.safeParse(raw);
  if (!parsed.success) fail(`${path} breaks the content rules. Run node apps/api/content/check.mjs ${slug} first.`);
  const style = text === compact(raw) + '\n' ? compact : (value) => JSON.stringify(value, null, 2);
  // Edit the file as written, not as parsed, so defaults the schema fills in are not added to it.
  return { path, raw, draft: parsed.data, save: () => writeFileSync(path, style(raw) + '\n') };
}

function state(node) {
  if (!node.review) return 'to do';
  return node.review.fingerprint === draftNodeFingerprint(node) ? 'reviewed' : 'changed since review';
}

function summary() {
  const slugs = readdirSync(STORYLINES)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5))
    .sort();
  let done = 0;
  let total = 0;
  for (const slug of slugs) {
    const { draft } = load(slug);
    const states = draft.nodes.map(state);
    const reviewed = states.filter((s) => s === 'reviewed').length;
    const stale = states.filter((s) => s === 'changed since review').length;
    done += reviewed;
    total += states.length;
    console.log(
      `${slug.padEnd(24)} ${reviewed}/${states.length} reviewed${stale ? `, ${stale} changed since review` : ''}`,
    );
  }
  console.log(`\n${done} of ${total} nodes reviewed by a person.`);
}

function show(draft, index) {
  const node = draft.nodes[index];
  const period = node.occurredUntil ? `${node.occurredOn} to ${node.occurredUntil}` : node.occurredOn;
  console.log(`\n${'='.repeat(72)}`);
  console.log(`${draft.title}, node ${index + 1} of ${draft.nodes.length} (${state(node)})`);
  console.log(`${node.headline}`);
  console.log(`${period} · tags: ${node.tags.join(', ')}`);
  node.points.forEach((point, p) => {
    console.log(`\n  ${p + 1}. [${point.date ?? 'no exact day'}] ${point.text}`);
    console.log(`     source: ${point.sourceUrl}`);
    for (const url of point.otherSourceUrls ?? []) console.log(`     also:   ${url}`);
  });
  for (const media of node.media) console.log(`\n  media (${media.kind}): ${media.title}\n     ${media.url}`);
  if (node.review) console.log(`\n  Last reviewed by ${node.review.by} on ${node.review.on}${node.review.note ? `: ${node.review.note}` : ''}`);
}

async function review(slug, by, only) {
  const file = load(slug);
  const indexes = only
    ? [only - 1]
    : file.draft.nodes.map((node, i) => (state(node) === 'reviewed' ? -1 : i)).filter((i) => i >= 0);
  if (indexes.length === 0) {
    console.log(`Every node of ${slug} is reviewed. Use --node <n> to review one again.`);
    return;
  }

  const prompt = createInterface({ input: process.stdin });
  // Reading lines in order, rather than one question at a time, also works with answers piped in.
  const lines = prompt[Symbol.asyncIterator]();
  const ask = async (question) => {
    process.stdout.write(question);
    const { value, done } = await lines.next();
    if (done) return 'q';
    return value;
  };
  let marked = 0;
  try {
    for (const index of indexes) {
      show(file.draft, index);
      let answer = '';
      while (!['y', 'n', 'q'].includes(answer)) {
        answer = (
          await ask('\nOpen every source. Does every point hold up as written? [y] mark reviewed, [n] skip, [q] quit: ')
        )
          .trim()
          .toLowerCase();
      }
      if (answer === 'q') break;
      if (answer === 'n') {
        console.log('Skipped. Fix the points that do not hold, then review this node again.');
        continue;
      }
      const note = (await ask('Note to keep with the review (Enter for none): ')).trim();
      const record = draftReviewSchema.parse({
        by,
        on: new Date().toISOString().slice(0, 10),
        fingerprint: draftNodeFingerprint(file.draft.nodes[index]),
        ...(note && { note: note.slice(0, 500) }),
      });
      file.raw.nodes[index].review = record;
      file.draft.nodes[index].review = record;
      // Saved after each node, so quitting part way loses nothing.
      file.save();
      marked++;
      console.log(`Marked node ${index + 1} reviewed.`);
    }
  } finally {
    prompt.close();
  }
  console.log(`\n${marked} node${marked === 1 ? '' : 's'} marked reviewed in ${file.path}. Commit the file to publish.`);
}

function unmark(slug, position) {
  const file = load(slug);
  if (!file.raw.nodes[position - 1].review) fail(`Node ${position} of ${slug} has no review.`);
  delete file.raw.nodes[position - 1].review;
  file.save();
  console.log(`Removed the review of node ${position} of ${slug}.`);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { by: { type: 'string' }, node: { type: 'string' }, unmark: { type: 'string' } },
});
const [slug] = positionals;

const position = (value, flag) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  const { draft } = load(slug);
  if (!Number.isInteger(n) || n < 1 || n > draft.nodes.length) fail(`${flag} must be between 1 and ${draft.nodes.length}`);
  return n;
};

if (!slug) {
  summary();
} else if (values.unmark !== undefined) {
  unmark(slug, position(values.unmark, '--unmark'));
} else {
  if (!values.by) fail('Say who is reviewing: --by <your handle on the site>');
  if (!handleSchema.safeParse(values.by).success) fail('--by takes a handle: 3 to 24 lower-case letters, digits or underscores');
  await review(slug, values.by, position(values.node, '--node'));
}
