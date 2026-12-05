import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { draftNodeFingerprint, isReviewCurrent, storylineDraftSchema } from '@yggdrasil/shared';
import { toContent } from '../src/db/content.js';
import { loadDrafts } from '../src/db/drafts.js';

const CONTENT = fileURLToPath(new URL('../content', import.meta.url));

/**
 * A copy of the drafted content with one node of one storyline reviewed, so
 * the tests never depend on which nodes people have reviewed for real.
 */
function withReview(edit?: (node: Record<string, unknown>) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'ygg-review-'));
  cpSync(CONTENT, dir, { recursive: true });
  const path = join(dir, 'storylines', 'ai-race.json');
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  for (const node of raw.nodes) delete node.review;
  const node = raw.nodes[0];
  node.review = {
    by: 'a_reviewer',
    on: '2026-12-05',
    fingerprint: draftNodeFingerprint(storylineDraftSchema.parse(raw).nodes[0]),
  };
  edit?.(node);
  writeFileSync(path, JSON.stringify(raw, null, 2));
  return dir;
}

describe('human review of drafted nodes', () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  const load = (edit?: (node: Record<string, unknown>) => void) => {
    const dir = withReview(edit);
    dirs.push(dir);
    const storyline = toContent(loadDrafts(dir)!).storylines.find((s) => s.slug === 'ai-race')!;
    return storyline.nodes.map((node) => node.provenance);
  };

  it('serves a reviewed node as reviewed and leaves the rest as AI drafts', () => {
    const [first, ...rest] = load();
    expect(first).toBe('reviewed');
    expect(rest.every((p) => p === 'ai_draft')).toBe(true);
  });

  it('voids a review when the node changes after it', () => {
    const [first] = load((node) => {
      node.headline = `${node.headline as string}, edited`;
    });
    expect(first).toBe('ai_draft');
  });

  it('fingerprints what readers see, and not the review itself', () => {
    const raw = JSON.parse(readFileSync(join(CONTENT, 'storylines', 'ai-race.json'), 'utf8'));
    const node = storylineDraftSchema.parse(raw).nodes[1];
    const fingerprint = draftNodeFingerprint(node);
    expect(fingerprint).toMatch(/^[0-9a-f]{16}$/);
    const reviewed = { ...node, review: { by: 'someone', on: '2026-12-05', fingerprint } };
    expect(draftNodeFingerprint(reviewed)).toBe(fingerprint);
    expect(isReviewCurrent(reviewed)).toBe(true);

    const point = { ...node.points[0], sourceUrl: 'https://example.org/other' };
    expect(draftNodeFingerprint({ ...node, points: [point, ...node.points.slice(1)] })).not.toBe(fingerprint);
  });

  it('refuses a review without a proper handle', () => {
    const raw = JSON.parse(readFileSync(join(CONTENT, 'storylines', 'ai-race.json'), 'utf8'));
    raw.nodes[0].review = { by: 'Not A Handle', on: '2026-12-05', fingerprint: '0123456789abcdef' };
    expect(storylineDraftSchema.safeParse(raw).success).toBe(false);
  });
});
