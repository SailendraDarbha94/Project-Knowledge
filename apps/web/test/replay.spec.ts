import type { BranchSummary, NodeOrder, TreeSnapshot } from '@yggdrasil/shared';
import {
  growthOn,
  grownTree,
  layoutTree,
  lighting,
  replayDays,
  replayPace,
  replayStep,
  startOf,
  TreeModel,
  wasThere,
  type Growth,
  type Replay,
  type TreeLayout,
} from '@yggdrasil/tree';
import { Group, Raycaster, Vector3, type Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { TreeTargets } from '../src/components/universe/targets';

/** A storyline with an entry on each of `days`, the oldest first. */
function storyline(slug: string, days: string[], more: Partial<BranchSummary> = {}): BranchSummary {
  return {
    id: slug,
    slug,
    title: slug,
    color: '#5bd6a0',
    realm: null,
    written: false,
    status: 'active',
    tags: [],
    nodeCount: days.length,
    watcherCount: 0,
    updates7d: 0,
    lastActivityAt: '2026-12-01T12:00:00.000Z',
    headNodeId: `${slug}-${days.length}`,
    attachToNodeId: null,
    // A tree lists them newest first.
    nodes: days
      .map((day, i) => ({ id: `${slug}-${i + 1}`, seq: i + 1, headline: `${slug} ${i + 1}`, occurredOn: day }))
      .reverse(),
    ...more,
  };
}

const snapshot = (branches: BranchSummary[], more: Partial<TreeSnapshot> = {}): TreeSnapshot => ({
  generatedAt: '2026-12-01T12:00:00.000Z',
  provenance: [],
  realm: null,
  personal: null,
  realms: [],
  branches,
  influences: [],
  crossings: [],
  tags: [],
  ...more,
});

/**
 * Two storylines, a link from the first entry of the second to the second
 * entry of the first, and a root for each plus one that neither carries.
 */
const tree = snapshot(
  [
    storyline('a', ['2001-01-01', '2003-01-01', '2005-01-01'], { tags: ['europe'] }),
    storyline('b', ['2002-01-01', '2004-01-01'], { tags: ['asia'] }),
  ],
  {
    influences: [{ id: 'link', fromNodeId: 'b-1', toNodeId: 'a-2', weight: 0.5, summary: '' }],
    tags: ['europe', 'asia', 'trade'].map((slug) => ({ slug, name: slug, branchCount: 1 })),
  },
);

const grow = (order: NodeOrder = 'newest_at_trunk') => layoutTree(tree, order);
const sorted = (values: Iterable<string>) => [...values].sort();

describe('the days of a replay', () => {
  it('are the days on which something happened, oldest first', () => {
    expect(replayDays(tree).map(({ day }) => day)).toEqual([
      '2001-01-01',
      '2002-01-01',
      '2003-01-01',
      '2004-01-01',
      '2005-01-01',
    ]);
  });

  it('put what happened on one day together, storyline by storyline', () => {
    const days = replayDays(
      snapshot([
        storyline('a', ['2001-01-01', '2001-01-01', '2002-01-01']),
        storyline('b', ['2001-01-01']),
      ]),
    );
    expect(days).toHaveLength(2);
    expect(days[0].entries.map(({ node }) => node.id)).toEqual(['a-1', 'a-2', 'b-1']);
    expect(days[0].entries[2].branch.slug).toBe('b');
  });

  it('are none on a tree with nothing on it', () => {
    expect(replayDays(snapshot([]))).toEqual([]);
  });
});

describe('when a storyline began', () => {
  it('is its oldest entry on the tree, unless it says it is older', () => {
    expect(startOf(storyline('a', ['2003-01-01', '2001-01-01']))).toBe('2001-01-01');
    expect(startOf(storyline('a', ['2003-01-01'], { startedOn: '1999-05-05' }))).toBe('1999-05-05');
    // A start after an entry it shows is no start.
    expect(startOf(storyline('a', ['2003-01-01'], { startedOn: '2004-01-01' }))).toBe('2003-01-01');
  });
});

describe('what there was of a tree on a day', () => {
  it('is the entries that had happened, and names the ones of that day', () => {
    const layout = grow();
    const between = growthOn(layout, '2002-06-01');
    expect(sorted(between.nodes)).toEqual(['a-1', 'b-1']);
    expect(sorted(between.arrived)).toEqual([]);
    expect(sorted(growthOn(layout, '2003-01-01').arrived)).toEqual(['a-2']);
  });

  it('is the threads of the storylines that had begun', () => {
    const layout = grow();
    expect(sorted(growthOn(layout, '2000-01-01').branches.keys())).toEqual([]);
    expect(sorted(growthOn(layout, '2001-06-01').branches.keys())).toEqual(['a']);
    expect(sorted(growthOn(layout, '2002-01-01').branches.keys())).toEqual(['a', 'b']);
  });

  it('is a link once both its ends are there', () => {
    const layout = grow();
    expect(growthOn(layout, '2002-06-01').links.size).toBe(0);
    expect(sorted(growthOn(layout, '2003-01-01').links)).toEqual(['link']);
  });

  it('is the roots of the tags a storyline carries, and those no storyline does', () => {
    const layout = grow();
    expect(sorted(growthOn(layout, '2000-01-01').roots)).toEqual(['trade']);
    expect(sorted(growthOn(layout, '2001-01-01').roots)).toEqual(['europe', 'trade']);
    expect(sorted(growthOn(layout, '2002-01-01').roots)).toEqual(['asia', 'europe', 'trade']);
  });

  it('has a thread whole from its first day where the newest entry sits at the trunk', () => {
    const layout = grow('newest_at_trunk');
    expect(growthOn(layout, '2001-01-01').branches.get('a')).toBe(1);
  });

  it('has a thread end just past its newest entry where threads grow outward', () => {
    const layout = grow('newest_at_tip');
    const [oldest, middle] = [layout.nodeById.get('a-1')!, layout.nodeById.get('a-2')!];
    const first = growthOn(layout, '2001-01-01').branches.get('a')!;
    const second = growthOn(layout, '2003-01-01').branches.get('a')!;
    expect(first).toBeGreaterThan(oldest.u);
    expect(first).toBeLessThan(middle.u);
    expect(second).toBeGreaterThan(middle.u);
    expect(second).toBeLessThan(1);
    expect(growthOn(layout, '2005-01-01').branches.get('a')).toBe(1);
  });

  it('shows the bare thread of a storyline older than the entries the tree carries', () => {
    const long = snapshot([storyline('a', ['2004-01-01', '2005-01-01'], { startedOn: '2001-01-01' })]);
    const inward = growthOn(layoutTree(long, 'newest_at_trunk'), '2002-01-01');
    expect(inward.nodes.size).toBe(0);
    expect(inward.branches.get('a')).toBe(1);
    // Growing outward it has only just left the trunk.
    const layout = layoutTree(long, 'newest_at_tip');
    const stub = growthOn(layout, '2002-01-01').branches.get('a')!;
    expect(stub).toBeGreaterThan(layout.branches[0].uStart);
    expect(stub).toBeLessThan(layout.nodeById.get('a-1')!.u);
  });

  it('has a thread there to carry an older one that merged into it', () => {
    const merged = snapshot([
      storyline('a', ['2003-01-01', '2005-01-01']),
      storyline('old', ['2000-01-01', '2002-01-01'], { status: 'merged', attachToNodeId: 'a-2' }),
    ]);
    const layout = layoutTree(merged, 'newest_at_tip');
    const growth = growthOn(layout, '2000-06-01');
    expect(sorted(growth.nodes)).toEqual(['old-1']);
    expect(growth.branches.get('old')).toBe(1);
    // As far as the entry the older one hangs from, which is not there yet itself.
    expect(growth.branches.get('a')).toBeGreaterThan(layout.nodeById.get('a-2')!.u);
    expect(growthOn(layout, '1999-01-01').branches.size).toBe(0);
  });
});

describe('the tree as names and touches see it on a day', () => {
  it('leaves out what had not happened, and keeps everything else where it was', () => {
    const layout = grow();
    const shown = grownTree(layout, growthOn(layout, '2001-06-01'));
    expect(shown.branches.map((placed) => placed.branch.slug)).toEqual(['a']);
    expect(shown.branches[0].nodes.map((node) => node.node.id)).toEqual(['a-1']);
    expect(sorted(shown.nodeById.keys())).toEqual(['a-1']);
    expect(sorted(shown.branchBySlug.keys())).toEqual(['a']);
    expect(sorted(shown.rootBySlug.keys())).toEqual(['europe', 'trade']);
    expect(shown.links).toEqual([]);
    expect(shown.nodeById.get('a-1')!.position).toBe(layout.nodeById.get('a-1')!.position);
    expect(shown.bounds).toBe(layout.bounds);
  });

  it('names a growing thread at the end of what there is of it', () => {
    const layout = grow('newest_at_tip');
    const whole = layout.branchBySlug.get('a')!;
    const growing = grownTree(layout, growthOn(layout, '2001-01-01')).branchBySlug.get('a')!;
    expect(growing.reach).toBeLessThan(1);
    const end = whole.curve.getPointAt(growing.reach);
    expect(growing.labelAt.distanceTo(end)).toBeCloseTo(whole.labelAt.distanceTo(whole.tip));
    expect(growing.labelAt.distanceTo(whole.labelAt)).toBeGreaterThan(0.5);
    // Once it is whole, the name is where it always is.
    const grown = grownTree(layout, growthOn(layout, '2005-01-01')).branchBySlug.get('a')!;
    expect(grown.labelAt).toBe(whole.labelAt);
  });
});

describe('whether what a reader has open was there on a day', () => {
  it('is so for an entry from its day on, and a storyline from its first', () => {
    expect(wasThere(tree, { kind: 'node', id: 'a-2' }, '2002-12-31')).toBe(false);
    expect(wasThere(tree, { kind: 'node', id: 'a-2' }, '2003-01-01')).toBe(true);
    expect(wasThere(tree, { kind: 'branch', slug: 'b' }, '2001-06-01')).toBe(false);
    expect(wasThere(tree, { kind: 'branch', slug: 'b' }, '2002-01-01')).toBe(true);
    expect(wasThere(tree, { kind: 'tag', slug: 'asia' }, '2001-06-01')).toBe(false);
    expect(wasThere(tree, { kind: 'tag', slug: 'trade' }, '2001-06-01')).toBe(true);
    expect(wasThere(tree, { kind: 'tree' }, '1900-01-01')).toBe(true);
  });

  it('is so for anything the tree does not draw, which it cannot speak for', () => {
    expect(wasThere(tree, { kind: 'node', id: 'elsewhere' }, '1900-01-01')).toBe(true);
    expect(wasThere(tree, { kind: 'branch', slug: 'elsewhere' }, '1900-01-01')).toBe(true);
    // An entry too old for the tree to carry, of a storyline that is on it.
    expect(wasThere(tree, { kind: 'node', id: 'older', slug: 'b' }, '2001-06-01')).toBe(false);
  });
});

describe('stepping through a replay', () => {
  const at = (index: number, playing = false): Replay => ({ index, playing });

  it('opens on the first day, playing unless told not to', () => {
    expect(replayStep(null, { type: 'open', play: true }, 5)).toEqual(at(0, true));
    expect(replayStep(null, { type: 'open', play: false }, 5)).toEqual(at(0));
  });

  it('has nothing to step through on a tree of one day or none', () => {
    expect(replayStep(null, { type: 'open', play: true }, 1)).toBeNull();
    expect(replayStep(null, { type: 'open', play: true }, 0)).toBeNull();
  });

  it('moves on a day at a time and stops on the last', () => {
    expect(replayStep(at(2, true), { type: 'tick' }, 5)).toEqual(at(3, true));
    expect(replayStep(at(3, true), { type: 'tick' }, 5)).toEqual(at(4));
    expect(replayStep(at(4), { type: 'tick' }, 5)).toEqual(at(4));
  });

  it('stays where the reader put it', () => {
    expect(replayStep(at(1, true), { type: 'seek', index: 3 }, 5)).toEqual(at(3));
    expect(replayStep(at(1), { type: 'seek', index: 99 }, 5)).toEqual(at(4));
    expect(replayStep(at(1), { type: 'seek', index: -1 }, 5)).toEqual(at(0));
    expect(replayStep(at(1, true), { type: 'pause' }, 5)).toEqual(at(1));
  });

  it('plays on from where it is, and from the start once it has reached the end', () => {
    expect(replayStep(at(2), { type: 'play' }, 5)).toEqual(at(2, true));
    expect(replayStep(at(4), { type: 'play' }, 5)).toEqual(at(0, true));
  });

  it('closes, and then ignores what is left of it', () => {
    expect(replayStep(at(2, true), { type: 'close' }, 5)).toBeNull();
    expect(replayStep(null, { type: 'tick' }, 5)).toBeNull();
  });

  it('takes its time over a small tree and under half a minute over a full one', () => {
    expect(replayPace(5)).toBe(800);
    expect(replayPace(94) * 94).toBeLessThan(30_000);
    expect(replayPace(1000)).toBeGreaterThanOrEqual(250);
  });
});

const DETAIL = {
  segments: { filament: 4, branch: 24, twig: 8, link: 4, root: 8 },
  ownLight: true,
};

function shownOn(model: TreeModel, layout: TreeLayout, growth: Growth | null) {
  const focus = { kind: 'tree' } as const;
  model.show(layout, { focus, light: lighting(layout, focus), hover: null, growth });
  for (let time = 0; time < 6; time += 0.1) model.update(time, 0.1);
}

function meshes(model: TreeModel): Mesh[] {
  const found: Mesh[] = [];
  model.group.traverse((object) => {
    if ('isMesh' in object) found.push(object as Mesh);
  });
  return found;
}

/** How brightly each orb burns, by the entry's id. */
function brightness(model: TreeModel, layout: TreeLayout): Record<string, number> {
  const { lit } = meshes(model).find((mesh) => mesh.geometry.attributes.lit)!.geometry.attributes;
  const ids = layout.branches.flatMap((placed) => placed.nodes.map((node) => node.node.id));
  return Object.fromEntries(ids.map((id, i) => [id, lit.getX(i)]));
}

/** How far each storyline's thread reaches, as the shader is told, by slug. */
function reaches(model: TreeModel, layout: TreeLayout): Record<string, number> {
  const threads = meshes(model).find((mesh) => mesh.geometry.attributes.thread)!;
  const state = (threads.material as ShaderMaterial).uniforms.uThreads.value as Float32Array;
  // The trunk's own strands come first, then the storylines in the tree's order.
  return Object.fromEntries(
    layout.branches.map((placed, i) => [
      placed.branch.slug,
      state[(layout.filaments.length + i) * 2 + 1],
    ]),
  );
}

describe('the tree as it is drawn on a day', () => {
  it('puts out the entries that had not happened and draws back their threads', () => {
    const layout = grow();
    const model = new TreeModel(DETAIL);
    shownOn(model, layout, growthOn(layout, '2001-06-01'));
    expect(brightness(model, layout)).toMatchObject({ 'a-1': 1, 'a-2': 0, 'b-1': 0 });
    const reach = reaches(model, layout);
    expect(reach.a).toBeGreaterThan(1);
    expect(reach.b).toBe(0);
  });

  it('builds nothing again from one day to the next', () => {
    const layout = grow();
    const model = new TreeModel(DETAIL);
    shownOn(model, layout, growthOn(layout, '2001-06-01'));
    const before = meshes(model).map((mesh) => mesh.geometry);
    shownOn(model, layout, growthOn(layout, '2004-06-01'));
    expect(meshes(model).map((mesh) => mesh.geometry)).toEqual(before);
    expect(brightness(model, layout)).toMatchObject({ 'a-2': 1, 'b-2': 1, 'a-3': 0 });
  });

  it('makes what happened on the day itself stand out', () => {
    const layout = grow();
    const model = new TreeModel(DETAIL);
    shownOn(model, layout, growthOn(layout, '2004-01-01'));
    const lit = brightness(model, layout);
    expect(lit['b-2']).toBeGreaterThan(lit['b-1']);
  });

  it('grows a thread toward its newest entry, and only so far', () => {
    const layout = grow('newest_at_tip');
    const model = new TreeModel(DETAIL);
    const growth = growthOn(layout, '2003-01-01');
    model.show(layout, { focus: { kind: 'tree' }, light: lighting(layout, { kind: 'tree' }), hover: null });
    model.update(0, 0.1);
    model.show(layout, { focus: { kind: 'tree' }, light: lighting(layout, { kind: 'tree' }), hover: null, growth });
    model.update(0.1, 0.1);
    // On its way back from its full length.
    const early = reaches(model, layout).a;
    expect(early).toBeLessThan(1.05);
    expect(early).toBeGreaterThan(growth.branches.get('a')!);
    for (let time = 0; time < 6; time += 0.1) model.update(time, 0.1);
    expect(reaches(model, layout).a).toBeCloseTo(growth.branches.get('a')! * 1.05);
  });

  it('is whole again when the replay is over', () => {
    const layout = grow();
    const model = new TreeModel(DETAIL);
    shownOn(model, layout, growthOn(layout, '2001-06-01'));
    shownOn(model, layout, null);
    expect(Object.values(brightness(model, layout))).toEqual([1, 1, 1, 1, 1]);
    expect(reaches(model, layout).b).toBeGreaterThan(1);
  });

  it('comes on screen at its full length, not growing', () => {
    const layout = grow();
    const model = new TreeModel(DETAIL);
    model.show(layout, { focus: { kind: 'tree' }, light: lighting(layout, { kind: 'tree' }), hover: null });
    model.update(0, 0.01);
    expect(reaches(model, layout).a).toBeGreaterThan(1);
  });
});

describe('what the pointer is over on a day', () => {
  const layout = grow('newest_at_tip');
  const targets = new TreeTargets(layout);
  const sway = new Group().add(targets);
  sway.updateMatrixWorld();

  function over(point: Vector3) {
    const eye = point.clone().add(new Vector3(0, 0, 20));
    const hits = new Raycaster(eye, new Vector3(0, 0, -1)).intersectObject(sway);
    return hits.map((hit) => targets.at(hit));
  }

  it('is nothing where an entry has not happened or a thread has not grown', () => {
    const a = layout.branchBySlug.get('a')!;
    const newest = layout.nodeById.get('a-3')!;
    targets.show(grownTree(layout, growthOn(layout, '2001-01-01')));
    expect(over(newest.position)).toEqual([]);
    expect(over(a.curve.getPointAt(0.9))).toEqual([]);
    expect(over(layout.nodeById.get('a-1')!.position)).toEqual([{ kind: 'node', key: 'a-1' }]);
    // Nor anything of a storyline that had not begun.
    const other = layout.nodeById.get('b-2')!;
    expect(over(other.position)).toEqual([]);

    targets.show(layout);
    expect(over(newest.position)).toEqual([{ kind: 'node', key: 'a-3' }]);
    expect(over(other.position)).toEqual([{ kind: 'node', key: 'b-2' }]);
  });
});
