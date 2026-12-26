/**
 * Checks drafted content against the rules before it is loaded.
 *
 *   node apps/api/content/check.mjs              every storyline and the influences
 *   node apps/api/content/check.mjs world-war-i  one storyline
 *
 * Exits non-zero when anything is wrong. Warnings do not fail the check.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  draftNodeFingerprint,
  influenceDraftSchema,
  outletOf,
  storylineDraftSchema,
} from '@yggdrasil/shared';
import { z } from 'zod';

const ROOT = dirname(fileURLToPath(import.meta.url));
const STORYLINES = join(ROOT, 'storylines');
const INFLUENCES = join(ROOT, 'influences.json');

/** A storyline resting on one website is one website's account of events. */
const MIN_SOURCE_SITES = 4;
/** An encyclopedia anyone can edit is a starting point, not a foundation. */
const MAX_WIKIPEDIA_SHARE = 0.25;

const site = (url) => new URL(url).hostname.replace(/^www\./, '');

function readJson(path) {
  try {
    return { value: JSON.parse(readFileSync(path, 'utf8')) };
  } catch (error) {
    return { error: `not valid JSON: ${error.message}` };
  }
}

function checkStoryline(slug) {
  const errors = [];
  const warnings = [];
  const path = join(STORYLINES, `${slug}.json`);
  if (!existsSync(path)) return { errors: [`no file at ${path}`], warnings };

  const json = readJson(path);
  if (json.error) return { errors: [json.error], warnings };

  const parsed = storylineDraftSchema.safeParse(json.value);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join('.') || '(file)'}: ${issue.message}`);
    }
    return { errors, warnings };
  }
  const draft = parsed.data;
  if (draft.slug !== slug) errors.push(`slug "${draft.slug}" must match the file name "${slug}"`);

  const urls = [];
  let reviewed = 0;
  draft.nodes.forEach((node, n) => {
    const at = `nodes.${n}`;
    if (n > 0 && node.occurredOn < draft.nodes[n - 1].occurredOn) {
      errors.push(`${at}.occurredOn: nodes must run oldest to newest`);
    }
    if (node.occurredOn > draft.draftedOn) errors.push(`${at}.occurredOn: is after draftedOn`);
    if (node.occurredUntil && node.occurredUntil < node.occurredOn) {
      errors.push(`${at}.occurredUntil: is before occurredOn`);
    }
    if (new Set(node.tags).size !== node.tags.length) errors.push(`${at}.tags: repeats a tag`);
    if (node.review) {
      reviewed++;
      if (node.review.fingerprint !== draftNodeFingerprint(node)) {
        errors.push(
          `${at}.review: the node changed after ${node.review.by} reviewed it. Review it again ` +
            `(node apps/api/content/review.mjs ${slug} --node ${n + 1} --by <handle>) or remove the review ` +
            `(node apps/api/content/review.mjs ${slug} --unmark ${n + 1})`,
        );
      }
    }

    let previous = null;
    node.points.forEach((point, p) => {
      const where = `${at}.points.${p}`;
      urls.push(point.sourceUrl);
      if (point.date) {
        if (point.date > draft.draftedOn) errors.push(`${where}.date: is after draftedOn`);
        if (previous && point.date < previous) errors.push(`${where}.date: points must run oldest to newest`);
        previous = point.date;
      }
      if (/https?:\/\/|\[[^\]]*\]\(|\*\*|^#+\s/.test(point.text)) {
        errors.push(`${where}.text: plain sentences only, no links or markdown`);
      }
      // A second source is there to show that somebody else says the same.
      const voices = new Set([outletOf(point.sourceUrl)?.id]);
      (point.otherSourceUrls ?? []).forEach((url, o) => {
        const outlet = outletOf(url);
        if (outlet && voices.has(outlet.id)) {
          errors.push(
            `${where}.otherSourceUrls.${o}: ${outlet.name} is already cited for this point; ` +
              'another source has to be a different outlet',
          );
        }
        voices.add(outlet?.id);
      });
    });
  });

  draft.links.forEach((link, i) => {
    if (link.thisNode > draft.nodes.length) errors.push(`links.${i}.thisNode: no such node`);
    if (link.otherSlug === slug) errors.push(`links.${i}.otherSlug: must be a different storyline`);
  });

  const sites = new Map();
  for (const url of urls) sites.set(site(url), (sites.get(site(url)) ?? 0) + 1);
  if (sites.size < MIN_SOURCE_SITES) {
    errors.push(`sources: only ${sites.size} different websites; at least ${MIN_SOURCE_SITES} are required`);
  }
  const wikipedia = [...sites].filter(([host]) => host.endsWith('wikipedia.org')).reduce((sum, [, count]) => sum + count, 0);
  if (wikipedia / urls.length > MAX_WIKIPEDIA_SHARE) {
    errors.push(
      `sources: ${wikipedia} of ${urls.length} points cite Wikipedia; at most ${Math.floor(MAX_WIKIPEDIA_SHARE * 100)}% may`,
    );
  }

  const newest = draft.nodes.at(-1).points.map((point) => point.date).filter(Boolean).at(-1);
  if (draft.status === 'active' && newest) {
    const days = (Date.parse(draft.draftedOn) - Date.parse(newest)) / 86_400_000;
    if (days > 180) warnings.push(`the newest dated point is ${Math.round(days)} days before draftedOn: is the last node really where things stand?`);
  }

  return { errors, warnings, draft, sites: sites.size, points: urls.length, reviewed };
}

function checkInfluences(drafts) {
  const errors = [];
  if (!existsSync(INFLUENCES)) return { errors, count: 0, missing: true };
  const json = readJson(INFLUENCES);
  if (json.error) return { errors: [json.error], count: 0 };
  const parsed = z.array(influenceDraftSchema).safeParse(json.value);
  if (!parsed.success) {
    return {
      errors: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
      count: 0,
    };
  }

  const nodeAt = (ref) => {
    const [slug, position] = ref.split('#');
    return { slug, node: drafts.get(slug)?.nodes[Number(position) - 1] };
  };
  const seen = new Set();
  parsed.data.forEach((influence, i) => {
    const from = nodeAt(influence.from);
    const to = nodeAt(influence.to);
    if (!from.node) errors.push(`${i}.from: no node "${influence.from}"`);
    if (!to.node) errors.push(`${i}.to: no node "${influence.to}"`);
    if (!from.node || !to.node) return;
    if (from.slug === to.slug) errors.push(`${i}: an influence must join two different storylines`);
    // A cause cannot come after its effect; this is what keeps the graph free of loops.
    if (from.node.occurredOn > to.node.occurredOn) {
      errors.push(`${i}: "${influence.from}" (${from.node.occurredOn}) is later than "${influence.to}" (${to.node.occurredOn})`);
    }
    const pair = `${influence.from}>${influence.to}`;
    if (seen.has(pair)) errors.push(`${i}: repeats ${pair}`);
    seen.add(pair);
  });
  return { errors, count: parsed.data.length };
}

const only = process.argv[2];
const slugs = only
  ? [only]
  : existsSync(STORYLINES)
    ? readdirSync(STORYLINES).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)).sort()
    : [];

let failed = false;
const drafts = new Map();
for (const slug of slugs) {
  const result = checkStoryline(slug);
  if (result.draft) drafts.set(slug, result.draft);
  if (result.errors.length > 0) {
    failed = true;
    console.log(`FAIL ${slug}`);
    for (const error of result.errors) console.log(`  error   ${error}`);
  } else {
    console.log(
      `ok   ${slug}: ${result.draft.nodes.length} nodes, ${result.points} points, ${result.sites} source websites, ` +
        `${result.reviewed} reviewed by a person`,
    );
  }
  for (const warning of result.warnings) console.log(`  warning ${warning}`);
}

if (!only) {
  const result = checkInfluences(drafts);
  if (result.errors.length > 0) {
    failed = true;
    console.log('FAIL influences.json');
    for (const error of result.errors) console.log(`  error   ${error}`);
  } else if (!result.missing) {
    console.log(`ok   influences.json: ${result.count} influences`);
  }
  if (slugs.length === 0) console.log('No storylines found.');
}

process.exit(failed ? 1 : 0);
