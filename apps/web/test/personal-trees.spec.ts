import type { BranchSummary, TreeSnapshot } from '@yggdrasil/shared';
import { focusFromPath, layoutTree, lighting, poseFor } from '@yggdrasil/tree';
import { describe, expect, it } from 'vitest';
import { entryHref, storylineHref } from '../src/lib/links';

const written = (id: string, nodes: string[]): BranchSummary => ({
  id,
  slug: id,
  title: id,
  color: '#5bd6a0',
  realm: null,
  written: true,
  status: 'active',
  tags: [],
  nodeCount: nodes.length + 1,
  watcherCount: 0,
  updates7d: 0,
  lastActivityAt: '2026-12-01T12:00:00.000Z',
  headNodeId: nodes[0],
  attachToNodeId: null,
  nodes: nodes.map((node, index) => ({
    id: node,
    seq: nodes.length + 1 - index,
    headline: node,
    occurredOn: `2026-12-0${nodes.length - index}`,
  })),
});

const tree: TreeSnapshot = {
  generatedAt: '2026-12-01T12:00:00.000Z',
  provenance: ['personal'],
  realm: null,
  personal: { id: 'tree', title: 'Mine', updatedAt: '2026-12-01T12:00:00.000Z', sharedBy: null },
  realms: [],
  branches: [written('one', ['b', 'a']), written('two', ['c'])],
  influences: [],
  crossings: [],
  tags: [],
};

describe('addresses on a personal tree', () => {
  it('lead to a written storyline through its tree, and to a public one as ever', () => {
    const own = { slug: 's', written: true };
    const open = { slug: 'fusion', written: false };
    expect(storylineHref(own, 'tree')).toBe('/y/tree/b/s');
    expect(entryHref('e', own, 'tree')).toBe('/y/tree/b/s/n/e');
    expect(storylineHref(open, 'tree')).toBe('/b/fusion');
    expect(entryHref('e', open, 'tree')).toBe('/n/e');
  });

  it('say what the camera looks at', () => {
    expect(focusFromPath('/y/tree')).toEqual({ kind: 'tree' });
    expect(focusFromPath('/y/tree/b/one')).toEqual({ kind: 'branch', slug: 'one', treeId: 'tree' });
    expect(focusFromPath('/y/tree/b/one/n/a')).toEqual({
      kind: 'node',
      id: 'a',
      slug: 'one',
      treeId: 'tree',
    });
    expect(focusFromPath('/b/fusion')).toEqual({ kind: 'branch', slug: 'fusion' });
    expect(focusFromPath('/n/a')).toEqual({ kind: 'node', id: 'a' });
  });
});

describe('an entry too old to be drawn', () => {
  const layout = layoutTree(tree);
  const view = { width: 1280, height: 800 };
  const old = focusFromPath('/y/tree/b/one/n/older');

  it('is looked at as a place on its storyline', () => {
    const branch = poseFor(focusFromPath('/y/tree/b/one'), layout, { ...view, sidePanel: false });
    expect(poseFor(old, layout, view)).toEqual(branch);
    expect(lighting(layout, old).focusSlug).toBe('one');
  });

  it('leaves the whole tree in view when its storyline is not known', () => {
    const whole = poseFor({ kind: 'tree' }, layout, view);
    expect(poseFor({ kind: 'node', id: 'older' }, layout, view)).toEqual(whole);
    expect(lighting(layout, { kind: 'node', id: 'older' }).focusSlug).toBeUndefined();
  });
});
