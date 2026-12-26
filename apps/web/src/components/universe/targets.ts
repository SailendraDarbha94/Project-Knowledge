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
}

function along(curve: Curve<Vector3>, from: number): Vector3[] {
  return Array.from({ length: PIECES + 1 }, (_, i) =>
    curve.getPointAt(MathUtils.lerp(from, 1, i / PIECES)),
  );
}

function areasOf(layout: TreeLayout): Area[] {
  return [
    ...layout.branches.flatMap((placed) => [
      ...placed.nodes.map((node) => ({
        target: { kind: 'node' as const, key: node.node.id },
        points: [node.position],
        reach: placed.parentSlug ? TWIG_NODE_REACH : NODE_REACH,
      })),
      {
        target: { kind: 'branch' as const, key: placed.branch.slug },
        // Only the part beyond the trunk: inside it the threads overlap.
        points: along(placed.curve, placed.uStart),
        reach: THREAD_REACH,
      },
    ]),
    ...layout.roots.map((placed) => ({
      target: { kind: 'root' as const, key: placed.tag.slug },
      points: along(placed.curve, 0),
      reach: THREAD_REACH,
    })),
    // A neighbouring realm's tree: its events open themselves, its strands the realm.
    ...layout.neighbours.flatMap((neighbour) =>
      neighbour.branches.flatMap((placed) => [
        ...placed.nodes.map((far) => ({
          target: { kind: 'far' as const, key: far.node.id },
          points: [far.position],
          reach: FAR_NODE_REACH,
        })),
        {
          target: { kind: 'realm' as const, key: neighbour.realm },
          points: along(placed.curve, 0),
          reach: THREAD_REACH,
        },
      ]),
    ),
  ];
}

const onRay = new Vector3();

/** How far along `ray` it enters an area, or null when it passes by. */
function entry(ray: Ray, { points, reach }: Area): number | null {
  let nearest: number | null = null;
  // A node is a thread of one point.
  for (let i = 0; i < Math.max(points.length - 1, 1); i++) {
    const gapSq = ray.distanceSqToSegment(points[i], points[i + 1] ?? points[i], onRay);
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
 */
export class TreeTargets extends Object3D {
  private readonly areas: Area[];

  constructor(layout: TreeLayout) {
    super();
    this.areas = areasOf(layout);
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
