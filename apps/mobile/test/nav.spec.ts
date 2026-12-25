import type { BranchSummary } from '@yggdrasil/shared';
import { describe, expect, it } from 'vitest';
import { currentFocus, focusOn, navigate, type Trail } from '../src/nav';

const branch = (slug: string) => ({ kind: 'branch', slug }) as const;
const node = (id: string) => ({ kind: 'node', id }) as const;

describe('the trail of what the reader has opened', () => {
  it('starts on the tree', () => {
    expect(currentFocus([])).toEqual({ kind: 'tree' });
  });

  it('opens things one after another and steps back through them', () => {
    let trail: Trail = [];
    trail = navigate(trail, { type: 'open', focus: branch('apple') });
    trail = navigate(trail, { type: 'open', focus: node('n1') });
    expect(currentFocus(trail)).toEqual(node('n1'));
    trail = navigate(trail, { type: 'back' });
    expect(currentFocus(trail)).toEqual(branch('apple'));
    trail = navigate(trail, { type: 'back' });
    expect(currentFocus(trail)).toEqual({ kind: 'tree' });
    // Nothing further back: the phone's back button then leaves the app.
    expect(navigate(trail, { type: 'back' })).toEqual([]);
  });

  it('does not stack the same thing twice', () => {
    const trail = navigate([branch('apple')], { type: 'open', focus: branch('apple') });
    expect(trail).toHaveLength(1);
  });

  it('treats opening the thing just left as going back', () => {
    let trail: Trail = [branch('apple'), node('n1')];
    trail = navigate(trail, { type: 'open', focus: branch('apple') });
    expect(trail).toEqual([branch('apple')]);
  });

  it('lands on the storyline when an entry is closed, however it was reached', () => {
    const trail = navigate([{ kind: 'tag', slug: 'ai' }, node('n1'), node('n2')], {
      type: 'close-node',
      branchSlug: 'apple',
    });
    expect(trail).toEqual([branch('apple')]);
  });

  it('goes home from anywhere', () => {
    expect(navigate([branch('apple'), node('n1')], { type: 'home' })).toEqual([]);
    expect(navigate([branch('apple')], { type: 'open', focus: { kind: 'tree' } })).toEqual([]);
  });

  it('forgets the oldest steps of a very long wander', () => {
    let trail: Trail = [];
    for (let i = 0; i < 100; i++) {
      trail = navigate(trail, { type: 'open', focus: node(`n${i}`) });
    }
    expect(trail).toHaveLength(40);
    expect(currentFocus(trail)).toEqual(node('n99'));
  });

  it('closes a written entry onto its storyline, on the tree it is written on', () => {
    const trail = navigate([{ kind: 'node', id: 'e', slug: 's', treeId: 'mine' }], {
      type: 'close-node',
      branchSlug: 's',
      treeId: 'mine',
    });
    expect(trail).toEqual([{ kind: 'branch', slug: 's', treeId: 'mine' }]);
  });

  it('leaves nothing written to step back to once the reader signs out', () => {
    const trail: Trail = [
      { kind: 'branch', slug: 's', treeId: 'mine' },
      node('n1'),
      { kind: 'node', id: 'e', slug: 's', treeId: 'mine' },
    ];
    expect(navigate(trail, { type: 'signed-out' })).toEqual([node('n1')]);
  });
});

describe('what a tap on the scene opens', () => {
  const summary = (slug: string, written: boolean, nodes: string[]) =>
    ({
      slug,
      written,
      nodes: nodes.map((id) => ({ id, seq: 1, headline: id, occurredOn: '2026-12-01' })),
    }) as BranchSummary;
  const tree = {
    personal: { id: 'mine', title: 'Mine', updatedAt: '2026-12-01T12:00:00.000Z', sharedBy: null },
    branches: [summary('fusion', false, ['n1']), summary('s', true, ['e'])],
  };

  it('reads what is written on a personal tree through that tree', () => {
    expect(focusOn({ kind: 'branch', slug: 's' }, tree)).toEqual({
      kind: 'branch',
      slug: 's',
      treeId: 'mine',
    });
    expect(focusOn({ kind: 'node', id: 'e' }, tree)).toEqual({
      kind: 'node',
      id: 'e',
      slug: 's',
      treeId: 'mine',
    });
  });

  it('opens a public storyline as everywhere else', () => {
    expect(focusOn({ kind: 'branch', slug: 'fusion' }, tree)).toEqual(branch('fusion'));
    expect(focusOn({ kind: 'node', id: 'n1' }, tree)).toEqual(node('n1'));
    expect(focusOn({ kind: 'node', id: 'n1' }, undefined)).toEqual(node('n1'));
    expect(focusOn({ kind: 'root', slug: 'ai' }, tree)).toEqual({ kind: 'tag', slug: 'ai' });
  });
});
