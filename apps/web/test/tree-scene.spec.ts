import type { BranchSummary, TreeSnapshot } from '@yggdrasil/shared';
import { layoutTree, lighting, TreeModel, type Focus, type TreeLayout } from '@yggdrasil/tree';
import { Group, Raycaster, Vector3, type InstancedBufferGeometry, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { TreeTargets } from '../src/components/universe/targets';

const NODES = 4;

const branch = (slug: string): BranchSummary => ({
  id: slug,
  slug,
  title: slug,
  color: '#5bd6a0',
  realm: null,
  written: false,
  status: 'active',
  tags: [],
  nodeCount: NODES,
  watcherCount: 0,
  updates7d: 0,
  lastActivityAt: '2026-12-01T12:00:00.000Z',
  headNodeId: `${slug}-${NODES}`,
  attachToNodeId: null,
  nodes: Array.from({ length: NODES }, (_, age) => ({
    id: `${slug}-${NODES - age}`,
    seq: NODES - age,
    headline: slug,
    occurredOn: `2026-12-0${NODES - age}`,
  })),
});

/** A tree of the storylines named, the first of them shaped by the others `links` times. */
function grow(slugs: string[], links = 0): TreeLayout {
  const tree: TreeSnapshot = {
    generatedAt: '2026-12-01T12:00:00.000Z',
    provenance: [],
    realm: null,
    personal: null,
    realms: [],
    branches: slugs.map(branch),
    influences: Array.from({ length: links }, (_, i) => ({
      id: `link-${i}`,
      fromNodeId: `${slugs[1 + (i % (slugs.length - 1))]}-1`,
      toNodeId: `${slugs[0]}-2`,
      weight: 0.5,
      summary: '',
    })),
    crossings: [],
    crossLinks: [],
    tags: [{ slug: 'europe', name: 'Europe', branchCount: 1 }],
  };
  return layoutTree(tree);
}

const DETAIL = {
  segments: { filament: 4, branch: 24, twig: 8, link: 4, root: 8 },
  ownLight: true,
};

const show = (model: TreeModel, layout: TreeLayout, focus: Focus = { kind: 'tree' }) =>
  model.show(layout, { focus, light: lighting(layout, focus), hover: null });

/** Everything the model would have the graphics chip draw. */
function drawn(model: TreeModel): Mesh[] {
  const meshes: Mesh[] = [];
  model.group.traverseVisible((object) => {
    if ('isMesh' in object) meshes.push(object as Mesh);
  });
  return meshes;
}

/** The brightness of each orb, by the node's place on the tree. */
function brightness(model: TreeModel): number[] {
  const orbs = drawn(model).find((mesh) => mesh.geometry.attributes.lit)!;
  const { lit } = orbs.geometry.attributes;
  return Array.from({ length: lit.count }, (_, i) => lit.getX(i));
}

describe('the tree as it is drawn', () => {
  it('takes as many draw calls for a full tree as for a small one', () => {
    const small = new TreeModel(DETAIL);
    show(small, grow(['a', 'b'], 1));
    const full = new TreeModel(DETAIL);
    show(full, grow('abcdefghijklmnop'.split(''), 20));

    // Threads, their light, orbs, halos, and the rings on nodes others flow into.
    expect(drawn(small)).toHaveLength(5);
    expect(drawn(full)).toHaveLength(5);
    const orbs = drawn(full).find((mesh) => mesh.geometry.attributes.lit)!;
    expect((orbs.geometry as InstancedBufferGeometry).instanceCount).toBe(16 * NODES);
  });

  it('draws a tree with nothing on it, which has only the trunk', () => {
    const model = new TreeModel(DETAIL);
    show(model, { ...grow([]), roots: [] });
    expect(drawn(model)).toHaveLength(1);
  });

  it('splits the threads when there are more than the shader has room for', () => {
    const model = new TreeModel(DETAIL);
    show(model, grow(['a', 'b', 'c'], 200));
    const threads = drawn(model).filter(
      (mesh) => mesh.geometry.attributes.thread && !mesh.geometry.attributes.normal,
    );
    expect(threads).toHaveLength(2);
    for (const { geometry } of threads) {
      const slots = Array.from(geometry.attributes.thread.array);
      expect(Math.max(...slots)).toBeLessThan(128);
    }
    // And puts them back together for a tree that needs no more than one.
    show(model, grow(['a']));
    expect(drawn(model).filter((mesh) => mesh.geometry.attributes.thread)).toHaveLength(2);
  });

  it('gives each tube a skin that faces outward, or it would not be seen', () => {
    const model = new TreeModel(DETAIL);
    show(model, grow(['a', 'b'], 1));
    // The light around the threads says which way out is at every point.
    const { geometry } = drawn(model).find((mesh) => mesh.geometry.attributes.normal)!;
    const { position, normal } = geometry.attributes;
    const index = geometry.index!;
    const [a, b, c, out] = Array.from({ length: 4 }, () => new Vector3());
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
      out.fromBufferAttribute(normal, index.getX(i));
      expect(b.cross(c).dot(out)).toBeGreaterThan(0);
    }
  });

  it('brightens from dark, and then has nothing more to send', () => {
    const model = new TreeModel(DETAIL);
    show(model, grow(['a']));
    model.update(0.1, 0.1);
    const early = brightness(model)[0];
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(1);

    for (let time = 0; time < 5; time += 0.1) model.update(time, 0.1);
    expect(brightness(model)[0]).toBe(1);
    const { lit } = drawn(model).find((mesh) => mesh.geometry.attributes.lit)!.geometry.attributes;
    const sent = (lit as unknown as { version: number }).version;
    model.update(6, 0.1);
    expect((lit as unknown as { version: number }).version).toBe(sent);
  });

  it('keeps what stays on the next tree lit, and fades in what is new', () => {
    const model = new TreeModel(DETAIL);
    show(model, grow(['a']));
    for (let time = 0; time < 5; time += 0.1) model.update(time, 0.1);
    show(model, grow(['b', 'a']));
    model.update(5, 0.01);
    const [fresh, , , , kept] = brightness(model);
    expect(kept).toBe(1);
    expect(fresh).toBeLessThan(0.2);
  });

  it('dims the storylines that are not being looked at', () => {
    const model = new TreeModel(DETAIL);
    const layout = grow(['a', 'b']);
    show(model, layout, { kind: 'branch', slug: 'a' });
    for (let time = 0; time < 5; time += 0.1) model.update(time, 0.1);
    const [a, , , , b] = brightness(model);
    expect(a).toBeCloseTo(1.15);
    expect(b).toBeCloseTo(0.16);
  });
});

describe('what the pointer is over', () => {
  const layout = grow(['a', 'b', 'c']);

  /** Looks from far in front of the tree straight at a point of it. */
  function over(point: Vector3, turn = 0) {
    const sway = new Group();
    const targets = new TreeTargets(layout);
    sway.add(targets);
    sway.rotation.y = turn;
    sway.updateMatrixWorld();
    const at = point.clone().applyMatrix4(sway.matrixWorld);
    const eye = at.clone().add(new Vector3(0, 0, 20));
    const hits = new Raycaster(eye, new Vector3(0, 0, -1)).intersectObject(sway);
    return hits.map((hit) => targets.at(hit));
  }

  it('is a node rather than the thread it sits on', () => {
    const [placed] = layout.branches;
    expect(over(placed.nodes[3].position)).toEqual([{ kind: 'node', key: placed.nodes[3].node.id }]);
  });

  it('is the thread between two nodes, also a little beside it', () => {
    const [placed] = layout.branches;
    const between = placed.curve.getPointAt((placed.nodes[2].u + placed.nodes[3].u) / 2);
    const thread = [{ kind: 'branch', key: placed.branch.slug }];
    expect(over(between)).toEqual(thread);
    expect(over(between.clone().add(new Vector3(0.06, 0, 0)))).toEqual(thread);
  });

  it('is a root', () => {
    expect(over(layout.roots[0].tip)).toEqual([{ kind: 'root', key: 'europe' }]);
  });

  it('follows the tree as it sways', () => {
    const [placed] = layout.branches;
    expect(over(placed.nodes[3].position, 0.07)).toEqual([
      { kind: 'node', key: placed.nodes[3].node.id },
    ]);
  });

  it('is nothing in the open sky', () => {
    expect(over(new Vector3(8, 6, 0))).toEqual([]);
  });
});
