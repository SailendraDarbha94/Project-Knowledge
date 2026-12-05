import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DRAFT_TAGS,
  influenceDraftSchema,
  isReviewCurrent,
  storylineDraftSchema,
  type StorylineDraft,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Graph } from './content.js';

/** `content/` sits two levels above this file in both `src/db` and `dist/db`. */
const CONTENT_DIR = fileURLToPath(new URL('../../content', import.meta.url));

const DAY_MS = 86_400_000;

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${(error as Error).message}`);
  }
}

function parse<T>(schema: z.ZodType<T>, path: string): T {
  const result = schema.safeParse(readJson(path));
  if (!result.success) {
    const [issue] = result.error.issues;
    throw new Error(
      `${path} breaks the content rules at "${issue.path.join('.')}": ${issue.message}. ` +
        'Run `node apps/api/content/check.mjs` for the full list.',
    );
  }
  return result.data;
}

/** Dated points from the week before the draft was written: an honest "updates this week". */
function recentPoints(draft: StorylineDraft): number {
  const drafted = Date.parse(draft.draftedOn);
  return draft.nodes
    .flatMap((node) => node.points)
    .filter((point) => point.date && drafted - Date.parse(point.date) <= 7 * DAY_MS)
    .length;
}

/**
 * The AI-drafted storylines under `apps/api/content`, as a graph ready to
 * load. Nodes a person has reviewed, and not changed since, load as
 * `reviewed`; the rest as `ai_draft`. Returns null when there are none, so a checkout without content
 * still starts. Throws on a file that breaks the rules: wrong content must
 * not load quietly.
 */
export function loadDrafts(directory = CONTENT_DIR): Graph | null {
  const storylines = join(directory, 'storylines');
  const files = existsSync(storylines)
    ? readdirSync(storylines)
        .filter((name) => name.endsWith('.json'))
        .sort()
    : [];
  if (files.length === 0) return null;

  const drafts = files.map((name) => parse(storylineDraftSchema, join(storylines, name)));
  const bySlug = new Map(drafts.map((draft) => [draft.slug, draft]));

  const influencesPath = join(directory, 'influences.json');
  const influences = existsSync(influencesPath)
    ? parse(z.array(influenceDraftSchema), influencesPath)
    : [];
  for (const influence of influences) {
    const [from, to] = [influence.from, influence.to].map((ref) => {
      const [slug, position] = ref.split('#');
      const node = bySlug.get(slug)?.nodes[Number(position) - 1];
      if (!node) throw new Error(`${influencesPath}: no node "${ref}"`);
      return { slug, node };
    });
    if (from.slug === to.slug) {
      throw new Error(`${influencesPath}: "${influence.from}" and "${influence.to}" are in the same storyline`);
    }
    // A cause never comes after its effect; that keeps the graph free of loops.
    if (from.node.occurredOn > to.node.occurredOn) {
      throw new Error(`${influencesPath}: "${influence.from}" is later than "${influence.to}"`);
    }
  }

  return {
    provenance: 'ai_draft',
    // Nobody has asked, voted or watched yet, and none of that is invented.
    users: [],
    tags: Object.entries(DRAFT_TAGS).map(([slug, name]) => ({ slug, name })),
    branches: drafts.map((draft) => {
      const head = draft.nodes.at(-1)!;
      const newestPoint = head.points.findLast((point) => point.date)?.date;
      return {
        slug: draft.slug,
        title: draft.title,
        realm: draft.realm,
        color: draft.color,
        status: draft.status,
        watchers: 0,
        updates7d: recentPoints(draft),
        lastActivityOn: newestPoint ?? head.occurredUntil ?? head.occurredOn,
        nodes: draft.nodes.map((node) => ({
          headline: node.headline,
          on: node.occurredOn,
          until: node.occurredUntil,
          tags: node.tags,
          points: node.points,
          media: node.media,
          // A review counts only while the node is as the reviewer read it.
          updatedOn: draft.draftedOn,
          // A review counts only while the node is as the reviewer read it.
          ...(isReviewCurrent(node) && { provenance: 'reviewed' as const }),
        })),
      };
    }),
    influences,
  };
}
