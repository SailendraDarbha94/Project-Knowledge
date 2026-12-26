import type { TreeLayout } from '@yggdrasil/tree';
import { CatmullRomCurve3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { NODE_REACH, pick, THREAD_REACH, type Project } from '../src/scene/picking';

/** The scene seen flat from the front: one unit is 100 pixels, and up is up. */
const project: Project = (point) => (point.z > 5 ? null : { x: point.x * 100, y: -point.y * 100 });

const line = (...points: [number, number][]) =>
  new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y, 0)));

/**
 * Just enough of a laid-out tree to touch: one thread going up with nodes on
 * it at the given heights, and one root going right.
 */
function layout(heights: number[] = [2]): TreeLayout {
  const branch = { slug: 'apple' };
  const nodes = heights.map((y, i) => ({
    node: { id: `n${i + 1}` },
    branch,
    position: new Vector3(0, y, 0),
  }));
  const placed = {
    branch,
    curve: line([0, 0], [0, 1], [0, 2], [0, 3]),
    uStart: 0.2,
    reach: 1,
    labelAt: new Vector3(0, 3.3, 0),
    nodes,
  };
  return {
    nodeById: new Map(nodes.map((node) => [node.node.id, node])),
    branchBySlug: new Map([['apple', placed]]),
    branches: [placed],
    neighbours: [],
    farById: new Map(),
    roots: [
      {
        tag: { slug: 'ai' },
        curve: line([0, 0], [1, 0], [2, 0], [3, 0]),
        labelAt: new Vector3(3.2, 0, 0),
      },
    ],
  } as unknown as TreeLayout;
}

describe('what a finger lands on', () => {
  it('finds the node under it', () => {
    expect(pick(layout(), 0, -200, project)).toEqual({ kind: 'node', id: 'n1' });
  });

  it('gives a node on a thread the touch, when both are within reach', () => {
    expect(pick(layout(), 12, -200 + NODE_REACH - 8, project)).toEqual({ kind: 'node', id: 'n1' });
  });

  it('finds the thread when the touch is beside it, away from any node', () => {
    expect(pick(layout(), THREAD_REACH - 4, -120, project)).toEqual({ kind: 'branch', slug: 'apple' });
  });

  it('counts a touch on the name just past the tip', () => {
    expect(pick(layout(), 5, -325, project)).toEqual({ kind: 'branch', slug: 'apple' });
  });

  it('leaves the trunk alone, where every thread runs together', () => {
    // Below `uStart` the thread is part of the trunk; the root has not left it yet either.
    expect(pick(layout(), -15, -5, project)).toBeNull();
  });

  it('finds a root', () => {
    expect(pick(layout(), 200, 10, project)).toEqual({ kind: 'root', slug: 'ai' });
  });

  it('opens the storyline when its nodes are too close together to tell apart', () => {
    // 20 pixels between nodes: a fingertip covers two of them.
    const crowded = layout([1.8, 2, 2.2]);
    expect(pick(crowded, 3, -200, project)).toEqual({ kind: 'branch', slug: 'apple' });
    // The same nodes, seen from close enough to stand 60 pixels apart.
    const near: Project = (point) => ({ x: point.x * 300, y: -point.y * 300 });
    expect(pick(crowded, 3, -600, near)).toEqual({ kind: 'node', id: 'n2' });
  });

  it('still finds a crowded node when no thread is within reach', () => {
    const crowded = layout([1.8, 2, 2.2]);
    // Beside the thread: too far for it, near enough for the node.
    expect(pick(crowded, THREAD_REACH + 2, -200, project)).toEqual({ kind: 'node', id: 'n2' });
  });

  it('finds a thread only as far as it has grown, on a tree being replayed', () => {
    const tree = layout([]);
    const [placed] = tree.branches;
    // The thread runs from 0 to 3 units up; half of it is there, and it is named at that end.
    placed.reach = 0.5;
    placed.labelAt = new Vector3(0, 1.8, 0);
    expect(pick(tree, 5, -120, project)).toEqual({ kind: 'branch', slug: 'apple' });
    expect(pick(tree, 5, -175, project)).toEqual({ kind: 'branch', slug: 'apple' });
    expect(pick(tree, 5, -260, project)).toBeNull();
  });

  it('finds nothing in empty sky', () => {
    expect(pick(layout(), 250, -250, project)).toBeNull();
  });

  it('ignores what is behind the camera', () => {
    const tree = layout();
    tree.nodeById.get('n1')!.position.z = 10;
    // The node is gone, but the thread it sat on is still there to be touched.
    expect(pick(tree, 0, -200, project)).toEqual({ kind: 'branch', slug: 'apple' });
  });
});

describe('what a finger lands on beside the tree', () => {
  /** The tree above, with Economy's small tree to its right: one strand, two events, its name underneath. */
  function withNeighbour(): TreeLayout {
    const far = [3.2, 2.6].map((y, i) => ({
      node: { id: `far${i + 1}` },
      position: new Vector3(5, y, 0),
    }));
    return {
      ...layout(),
      farById: new Map(far.map((placed) => [placed.node.id, placed])),
      neighbours: [
        {
          realm: 'economy',
          base: new Vector3(5, 1.5, 0),
          labelAt: new Vector3(5, 0.8, 0),
          labelSide: 'below',
          branches: [{ curve: line([5, 1.5], [5, 2], [5, 3], [5, 3.6]), nodes: far }],
        },
      ],
    } as unknown as TreeLayout;
  }

  it('finds an event on a neighbouring tree', () => {
    expect(pick(withNeighbour(), 504, -322, project)).toEqual({ kind: 'far', id: 'far1' });
    expect(pick(withNeighbour(), 498, -255, project)).toEqual({ kind: 'far', id: 'far2' });
  });

  it('finds the neighbouring realm on a strand of its tree, away from any event', () => {
    expect(pick(withNeighbour(), 500 + THREAD_REACH - 4, -200, project)).toEqual({
      kind: 'realm',
      slug: 'economy',
    });
  });

  it('counts a touch on the realm’s name, which is written past the point it hangs from', () => {
    expect(pick(withNeighbour(), 505, -40, project)).toEqual({ kind: 'realm', slug: 'economy' });
  });

  it('still finds the tree’s own nodes and threads', () => {
    expect(pick(withNeighbour(), 0, -200, project)).toEqual({ kind: 'node', id: 'n1' });
    expect(pick(withNeighbour(), 250, -250, project)).toBeNull();
  });
});
