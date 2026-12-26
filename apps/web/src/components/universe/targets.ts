import type { Hover, TreeLayout } from '@yggdrasil/tree';
import {
  MathUtils,
  Matrix4,
  Object3D,
  Ray,
  Vector3,
  type Curve,
  type Intersection,
  type Raycaster,
} from 'three';

/** Something on the tree the pointer can be over. */
export type Target = NonNullable<Hover>;

// Threads are a few pixels wide and nodes not much more, so the pointer only
// has to come near. Names appear only when a thread is pointed at, so it must
// not be fiddly. In world units.
const THREAD_REACH = 0.1;
const NODE_REACH = 0.14;
const TWIG_NODE_REACH = 0.1;
/** An event on a neighbouring tree. More than a thread's reach, so it wins over the strand it sits on. */
const FAR_NODE_REACH = 0.13;

/** How many straight pieces a thread is measured against. */
const PIECES = 24;

/** A ball around a node, or a row of points along a thread with room around it. */
interface Area {
  target: Target;
  points: Vector3[];
  reach: number;
  /** For a thread: where along its curve the row of points starts, as arc length 0–1. */
  from: number;
  /** How many of the points count. None for what is not on the tree for now. */
  live: number;
  /** For a strand of a neighbouring realm's tree, which leads to the realm: the storyline it is. */
  strand?: string;
}

function along(curve: Curve<Vector3>, from: number): Vector3[] {
  return Array.from({ length: PIECES + 1 }, (_, i) =>
    curve.getPointAt(MathUtils.lerp(from, 1, i / PIECES)),
  );
}

const area = (target: Target, points: Vector3[], reach: number, from = 0): Area => ({
  target,
  points,
  reach,
  from,
  live: points.length,
});

function areasOf(layout: TreeLayout): Area[] {
  return [
    ...layout.branches.flatMap((placed) => [
      ...placed.nodes.map((node) =>
        area(
          { kind: 'node', key: node.node.id },
          [node.position],
          placed.parentSlug ? TWIG_NODE_REACH : NODE_REACH,
        ),
      ),
      area(
        { kind: 'branch', key: placed.branch.slug },
        // Only the part beyond the trunk: inside it the threads overlap.
        along(placed.curve, placed.uStart),
        THREAD_REACH,
        placed.uStart,
      ),
    ]),
    ...layout.roots.map((placed) =>
      area({ kind: 'root', key: placed.tag.slug }, along(placed.curve, 0), THREAD_REACH),
    ),
    // A neighbouring realm's tree: its events open themselves, its strands the realm.
    ...layout.neighbours.flatMap((neighbour) =>
      neighbour.branches.flatMap((placed) => [
        ...placed.nodes.map((far) =>
          area({ kind: 'far', key: far.node.id }, [far.position], FAR_NODE_REACH),
        ),
        {
          ...area({ kind: 'realm', key: neighbour.realm }, along(placed.curve, 0), THREAD_REACH),
          strand: placed.branch.slug,
        },
      ]),
    ),
  ];
}

const onRay = new Vector3();

/** How far along `ray` it enters an area, or null when it passes by. */
function entry(ray: Ray, { points, reach, live }: Area): number | null {
  if (live === 0) return null;
  let nearest: number | null = null;
  // A node is a thread of one point.
  for (let i = 0; i < Math.max(live - 1, 1); i++) {
    const gapSq = ray.distanceSqToSegment(points[i], points[Math.min(i + 1, live - 1)], onRay);
    if (gapSq > reach * reach) continue;
    const distance = ray.origin.distanceTo(onRay) - Math.sqrt(reach * reach - gapSq);
    if (nearest === null || distance < nearest) nearest = distance;
  }
  return nearest;
}

const toTree = new Matrix4();
const ray = new Ray();

/**
 * Everything on the tree that can be pointed at, as one thing in the scene.
 * It draws nothing. Asked what a ray hits, it works out how close the ray
 * passes to each node and thread and answers with the first one within reach,
 * which takes far less than testing the triangles of a shape around each.
 *
 * It is made once for a tree. While the tree is replayed, `show` says what of
 * it is there to be pointed at; each thing keeps its number either way, so
 * the pointer can still be told to have left what has just gone.
 */
export class TreeTargets extends Object3D {
  private readonly areas: Area[];

  constructor(layout: TreeLayout) {
    super();
    this.areas = areasOf(layout);
  }

  /**
   * Narrows what can be pointed at to what is on `shown`: the tree this was
   * made for, or what there was of it on a day of its replay (`grownTree`).
   */
  show(shown: TreeLayout): void {
    for (const each of this.areas) {
      const { kind, key } = each.target;
      if (kind === 'node') {
        each.live = shown.nodeById.has(key) ? 1 : 0;
      } else if (kind === 'root') {
        each.live = shown.rootBySlug.has(key) ? each.points.length : 0;
      } else if (kind === 'far') {
        each.live = shown.farById.has(key) ? 1 : 0;
      } else if (kind === 'realm') {
        const there = shown.neighbours.some(
          (neighbour) =>
            neighbour.realm === key &&
            neighbour.branches.some((placed) => placed.branch.slug === each.strand),
        );
        each.live = there ? each.points.length : 0;
      } else {
        const placed = shown.branchBySlug.get(key);
        // A thread that is still growing is there as far as it has grown.
        const grown = placed ? (placed.reach - each.from) / (1 - each.from) : 0;
        each.live = placed
          ? MathUtils.clamp(Math.floor(grown * PIECES) + 1, 2, each.points.length)
          : 0;
      }
    }
  }

  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    // The tree sways, so the ray is brought to it.
    ray.copy(raycaster.ray).applyMatrix4(toTree.copy(this.matrixWorld).invert());
    let first = -1;
    let nearest = Infinity;
    this.areas.forEach((area, i) => {
      const distance = entry(ray, area);
      if (distance === null || distance >= nearest) return;
      nearest = distance;
      first = i;
    });
    if (first < 0) return;
    hits.push({
      distance: nearest,
      point: ray.at(nearest, new Vector3()).applyMatrix4(this.matrixWorld),
      object: this,
      // Tells one target from another when the pointer moves between them.
      instanceId: first,
    });
  }

  /** What a hit was on. */
  at(hit: { instanceId?: number }): Target {
    return this.areas[hit.instanceId!].target;
  }
}
