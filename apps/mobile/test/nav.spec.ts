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

  it('opens an entry that search found with its storyline, as the same entry it is without', () => {
    // Search knows the storyline, so the camera has a thread to look at when the tree does not draw the entry.
    const found = { kind: 'node', id: 'n1', slug: 'apple' } as const;
    let trail = navigate([branch('google')], { type: 'open', focus: found });
    expect(currentFocus(trail)).toEqual(found);
    // Reached again from the storyline's own list, it is not stacked a second time.
    trail = navigate(trail, { type: 'open', focus: node('n1') });
    expect(trail).toEqual([branch('google'), found]);
    expect(navigate(trail, { type: 'close-node', branchSlug: 'apple' })).toEqual([branch('apple')]);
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
      on: { id: 'mine' },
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

  it('keeps what somebody published to step back to, which needs no sign-in', () => {
    const trail: Trail = [
      { kind: 'branch', slug: 's', treeId: 'copy', published: true },
      { kind: 'branch', slug: 't', treeId: 'mine' },
    ];
    expect(navigate(trail, { type: 'signed-out' })).toEqual([trail[0]]);
  });

  it('tells a storyline from the same one in a published copy', () => {
    const own: Trail = [{ kind: 'branch', slug: 's', treeId: 'mine' }];
    const copy = { kind: 'branch', slug: 's', treeId: 'copy', published: true } as const;
    expect(navigate(own, { type: 'open', focus: copy })).toEqual([...own, copy]);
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
    personal: { id: 'mine', title: 'Mine', updatedAt: '2026-12-01T12:00:00.000Z', sharedBy: null, published: false },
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

  it('reads what is written on a published tree through the published copy', () => {
    const copy = { ...tree, personal: { ...tree.personal, id: 'copy', published: true } };
    expect(focusOn({ kind: 'branch', slug: 's' }, copy)).toEqual({
      kind: 'branch',
      slug: 's',
      treeId: 'copy',
      published: true,
    });
    expect(focusOn({ kind: 'node', id: 'e' }, copy)).toEqual({
      kind: 'node',
      id: 'e',
      slug: 's',
      treeId: 'copy',
      published: true,
    });
    expect(focusOn({ kind: 'branch', slug: 'fusion' }, copy)).toEqual(branch('fusion'));
  });

  it('opens a public storyline as everywhere else', () => {
    expect(focusOn({ kind: 'branch', slug: 'fusion' }, tree)).toEqual(branch('fusion'));
    expect(focusOn({ kind: 'node', id: 'n1' }, tree)).toEqual(node('n1'));
    expect(focusOn({ kind: 'node', id: 'n1' }, undefined)).toEqual(node('n1'));
    expect(focusOn({ kind: 'root', slug: 'ai' }, tree)).toEqual({ kind: 'tag', slug: 'ai' });
  });

  it('opens an event on a neighbouring realm’s tree as the public entry it is', () => {
    expect(focusOn({ kind: 'far', id: 'n9' }, undefined)).toEqual(node('n9'));
    // Also from a personal tree: the event is not written on it.
    expect(focusOn({ kind: 'far', id: 'n9' }, tree)).toEqual(node('n9'));
  });
});
