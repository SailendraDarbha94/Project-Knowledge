import type { BranchSummary, CrossLink, RealmSlug, TreeSnapshot } from '@yggdrasil/shared';
import {
  FOV,
  layoutTree,
  lighting,
  poseFor,
  shapeOf,
  TreeModel,
  type Focus,
  type Hover,
  type TreeLayout,
  type TreeShape,
} from '@yggdrasil/tree';
import {
  Group,
  PerspectiveCamera,
  Raycaster,
  Vector3,
  type InstancedBufferGeometry,
  type Mesh,
} from 'three';
import { describe, expect, it } from 'vitest';
import { TreeTargets } from '../src/components/universe/targets';

const NODES = 4;

const branch = (slug: string, realm: RealmSlug): BranchSummary => ({
  id: slug,
  slug,
  title: slug,
  color: '#ff6b5e',
  realm,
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

/** A link from a node of this tree to the `seq`th event of a storyline that lives in `realm`. */
const link = (
  nodeId: string,
  direction: CrossLink['direction'],
  realm: RealmSlug,
  far: string,
  seq: number,
): CrossLink => ({
  id: `${nodeId}>${far}-${seq}`,
  nodeId,
  direction,
  weight: 0.5,
  summary: 'Why the two are related',
  realm,
  branch: { id: far, slug: far, title: far, color: '#5bd6a0', realm, written: false },
  node: { id: `${far}-${seq}`, seq, headline: `${far} ${seq}`, occurredOn: '2026-11-01' },
});

/** The War realm's tree: two wars, with links out to Economy and in from Technology. */
function grow(crossLinks: CrossLink[], shape: TreeShape = 'wide'): TreeLayout {
  const tree: TreeSnapshot = {
    generatedAt: '2026-12-01T12:00:00.000Z',
    provenance: [],
    realm: 'war',
    personal: null,
    realms: [],
    branches: [branch('iran', 'war'), branch('ukraine', 'war'), branch('sudan', 'war')],
    influences: [],
    crossings: [],
    crossLinks,
    tags: [{ slug: 'europe', name: 'Europe', branchCount: 1 }],
  };
  return layoutTree(tree, 'newest_at_trunk', shape);
}

const LINKS = [
  link('iran-2', 'out', 'economy', 'energy', 3),
  link('ukraine-3', 'out', 'economy', 'energy', 3),
  link('ukraine-1', 'out', 'economy', 'energy', 1),
  link('iran-4', 'out', 'economy', 'shipping', 2),
  link('sudan-2', 'in', 'technology', 'drones', 5),
];

const DETAIL = {
  segments: { filament: 4, branch: 24, twig: 8, link: 4, root: 8 },
  ownLight: true,
};

function show(model: TreeModel, layout: TreeLayout, focus: Focus = { kind: 'tree' }, hover: Hover = null) {
  model.show(layout, { focus, light: lighting(layout, focus), hover });
  for (let time = 0; time < 5; time += 0.1) model.update(time, 0.1);
}

function drawn(model: TreeModel): Mesh[] {
  const meshes: Mesh[] = [];
  model.group.traverseVisible((object) => {
    if ('isMesh' in object) meshes.push(object as Mesh);
  });
  return meshes;
}

/** The brightness and swell of each orb: the tree's own nodes first, then the far events. */
function orbs(model: TreeModel): { brightness: number; swell: number }[] {
  const { lit } = drawn(model).find((mesh) => mesh.geometry.attributes.lit)!.geometry.attributes;
  return Array.from({ length: lit.count }, (_, i) => ({
    brightness: lit.getX(i),
    swell: lit.getY(i),
  }));
}

describe('the trees of neighbouring realms', () => {
  it('stand one per realm, carrying only the storylines and events that are linked', () => {
    const layout = grow(LINKS);
    expect(layout.neighbours.map((neighbour) => neighbour.realm)).toEqual(['technology', 'economy']);
    const economy = layout.neighbours.find((neighbour) => neighbour.realm === 'economy')!;
    // The storyline with the most links comes first.
    expect(economy.branches.map((placed) => placed.branch.slug)).toEqual(['energy', 'shipping']);
    expect(economy.linkCount).toBe(4);
    // Two links end on the same event, which is drawn once.
    expect(economy.branches[0].nodes.map((far) => far.node.id)).toEqual(['energy-3', 'energy-1']);
    expect(layout.farById.get('energy-3')!.links).toHaveLength(2);
    expect(layout.farById.get('energy-3')!.nearSlugs.sort()).toEqual(['iran', 'ukraine']);
    expect(layout.farById.size).toBe(4);
  });

  it('leave the tree itself exactly where it was', () => {
    const bare = grow([]);
    const linked = grow(LINKS);
    const upright = grow(LINKS, 'tall');
    expect(bare.neighbours).toEqual([]);
    for (const [id, placed] of bare.nodeById) {
      expect(linked.nodeById.get(id)!.position).toEqual(placed.position);
      expect(upright.nodeById.get(id)!.position).toEqual(placed.position);
    }
    expect(linked.bounds).toEqual(bare.bounds);
  });

  it('stand beside the crown on a wide view and above it on an upright one', () => {
    expect(shapeOf(1440, 900)).toBe('wide');
    expect(shapeOf(390, 844)).toBe('tall');

    const crown = { minX: 0, maxX: 0, maxY: 0 };
    const wide = grow(LINKS);
    for (const placed of wide.branches) {
      crown.minX = Math.min(crown.minX, placed.bounds.min.x);
      crown.maxX = Math.max(crown.maxX, placed.bounds.max.x);
      crown.maxY = Math.max(crown.maxY, placed.bounds.max.y);
    }
    for (const neighbour of wide.neighbours) {
      const xs = neighbour.outline.map((point) => point.x);
      expect(Math.min(...xs) > crown.maxX || Math.max(...xs) < crown.minX).toBe(true);
      expect(neighbour.labelSide).toBe('below');
    }
    // One to each side, so their threads do not all cross the crown the same way.
    expect(wide.neighbours.map((neighbour) => Math.sign(neighbour.base.x)).sort()).toEqual([-1, 1]);

    for (const neighbour of grow(LINKS, 'tall').neighbours) {
      expect(Math.min(...neighbour.outline.map((point) => point.y))).toBeGreaterThan(crown.maxY);
      expect(neighbour.labelSide).toBe('above');
    }
  });

  it('are the same every time', () => {
    const [a, b] = [grow(LINKS), grow(LINKS)];
    expect(a.crossLinks.map((cross) => cross.curve.getPoints(4))).toEqual(
      b.crossLinks.map((cross) => cross.curve.getPoints(4)),
    );
  });
});

describe('a thread that leaves the tree', () => {
  const layout = grow(LINKS);

  it('runs from the cause to what it shaped, whichever tree each is on', () => {
    expect(layout.crossLinks).toHaveLength(LINKS.length);
    for (const { link: { direction }, curve, near, far } of layout.crossLinks) {
      const [from, to] = direction === 'out' ? [near, far] : [far, near];
      expect(curve.getPoint(0).distanceTo(from.position)).toBeCloseTo(0);
      expect(curve.getPoint(1).distanceTo(to.position)).toBeCloseTo(0);
    }
  });

  it('takes no more draw calls than the tree did without it', () => {
    const without = new TreeModel(DETAIL);
    show(without, grow([]));
    const model = new TreeModel(DETAIL);
    show(model, layout);
    // Threads and their light, orbs and halos. Rings are for marked nodes, and none is here.
    expect(drawn(without)).toHaveLength(4);
    expect(drawn(model)).toHaveLength(4);
    // The events at the far ends are orbs among the tree's own.
    const { geometry } = drawn(model).find((mesh) => mesh.geometry.attributes.lit)!;
    expect((geometry as InstancedBufferGeometry).instanceCount).toBe(3 * NODES + layout.farById.size);
  });

  it('turns from the colour of one storyline to the colour of the other', () => {
    const model = new TreeModel({ ...DETAIL, ownLight: false });
    show(model, grow([LINKS[0]]));
    const { tint, thread } = drawn(model).find((mesh) => mesh.geometry.attributes.thread)!.geometry
      .attributes;
    // The thread is the last one made, so the last points drawn are its far end.
    const last = thread.count - 1;
    const slot = thread.getX(last);
    const first = Array.from({ length: thread.count }, (_, i) => i).find(
      (i) => thread.getX(i) === slot,
    )!;
    const colour = (i: number) => [tint.getX(i), tint.getY(i), tint.getZ(i)];
    expect(colour(first)).not.toEqual(colour(last));
  });

  it('dims with the storyline it leaves from, and so does the event at its far end', () => {
    const model = new TreeModel(DETAIL);
    show(model, layout, { kind: 'branch', slug: 'sudan' });
    const far = [...layout.farById.keys()];
    const lit = orbs(model).slice(3 * NODES);
    // Only the drone storyline is linked to the one being looked at.
    expect(lit[far.indexOf('drones-5')].brightness).toBeCloseTo(1);
    expect(lit[far.indexOf('energy-3')].brightness).toBeCloseTo(0.16);
  });

  it('singles out both of its ends when either is pointed at', () => {
    const model = new TreeModel(DETAIL);
    const nodes = layout.branches.flatMap((placed) => placed.nodes.map((node) => node.node.id));
    const far = [...layout.farById.keys()];

    show(model, layout, { kind: 'tree' }, { kind: 'far', key: 'energy-3' });
    let lit = orbs(model);
    expect(lit[3 * NODES + far.indexOf('energy-3')].swell).toBeCloseTo(1);
    expect(lit[nodes.indexOf('iran-2')].swell).toBeCloseTo(1);
    expect(lit[nodes.indexOf('ukraine-3')].swell).toBeCloseTo(1);
    expect(lit[nodes.indexOf('iran-4')].swell).toBeCloseTo(0);

    show(model, layout, { kind: 'tree' }, { kind: 'node', key: 'sudan-2' });
    lit = orbs(model);
    expect(lit[3 * NODES + far.indexOf('drones-5')].swell).toBeCloseTo(1);
    expect(lit[3 * NODES + far.indexOf('energy-3')].swell).toBeCloseTo(0);
  });
});

describe('the view of a tree with neighbours', () => {
  /** Where the points of a layout fall in the opening view of a screen, from -1 to 1 each way. */
  function inView(layout: TreeLayout, width: number, height: number): Vector3[] {
    const pose = poseFor({ kind: 'tree' }, layout, { width, height });
    const camera = new PerspectiveCamera(FOV, width / height, 0.1, 400);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    return [...layout.outline, ...layout.neighbours.flatMap((neighbour) => neighbour.outline)].map(
      (point) => point.clone().project(camera),
    );
  }

  it.each([
    ['a wide screen', 1440, 900],
    ['a square window', 900, 900],
    ['a phone held upright', 390, 844],
  ])('holds the tree and its neighbours on %s', (_, width, height) => {
    for (const point of inView(grow(LINKS, shapeOf(width, height)), width, height)) {
      expect(Math.abs(point.x)).toBeLessThan(1);
      expect(Math.abs(point.y)).toBeLessThan(1);
    }
  });

  it('stands no further back for them on a wide screen', () => {
    const size = { width: 1440, height: 900 };
    const distance = (layout: TreeLayout) => {
      const pose = poseFor({ kind: 'tree' }, layout, size);
      return pose.position.distanceTo(pose.target);
    };
    expect(distance(grow(LINKS))).toBeCloseTo(distance(grow([])));
  });
});

describe('what the pointer is over, beside the tree', () => {
  const layout = grow(LINKS);
  const economy = layout.neighbours.find((neighbour) => neighbour.realm === 'economy')!;

  function over(point: Vector3) {
    const sway = new Group();
    const targets = new TreeTargets(layout);
    sway.add(targets);
    sway.updateMatrixWorld();
    const eye = point.clone().add(new Vector3(0, 0, 20));
    return new Raycaster(eye, new Vector3(0, 0, -1))
      .intersectObject(sway)
      .map((hit) => targets.at(hit));
  }

  it('is an event on a neighbouring tree rather than the strand it sits on', () => {
    const far = layout.farById.get('energy-3')!;
    expect(over(far.position)).toEqual([{ kind: 'far', key: 'energy-3' }]);
  });

  it('is the neighbouring realm, on a strand of its tree away from any event', () => {
    const [strand] = economy.branches;
    expect(over(strand.curve.getPointAt(0.12))).toEqual([{ kind: 'realm', key: 'economy' }]);
  });
});
