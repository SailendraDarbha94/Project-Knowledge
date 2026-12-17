import { describe, expect, it } from 'vitest';
import { currentFocus, navigate, type Trail } from '../src/nav';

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
});
