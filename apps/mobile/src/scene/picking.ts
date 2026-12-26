/**
 * Works out what a finger landed on. A thread is a few pixels wide and a
 * fingertip is not, so this does not ask which object lies exactly under the
 * touch: it finds the node or thread nearest to it on screen, within reach.
 */
import type { RealmSlug } from '@yggdrasil/shared';
import type { PlacedNode, TreeLayout } from '@yggdrasil/tree';
import { MathUtils, Vector3 } from 'three';

export type Hit =
  | { kind: 'node'; id: string }
  | { kind: 'branch'; slug: string }
  | { kind: 'root'; slug: string }
  /** An event on a neighbouring realm's tree, at the far end of a link that leaves this one. */
  | { kind: 'far'; id: string }
  /** A neighbouring realm's tree itself. */
  | { kind: 'realm'; slug: RealmSlug };

/** Where a point of the tree falls on screen, in the same units as the touch. Null when it is behind the camera. */
export type Project = (point: Vector3) => { x: number; y: number } | null;

/** How far from a node's centre a touch still counts as on it. */
export const NODE_REACH = 26;
/** How far from a thread or root. Less than a node's, so a node on a thread is easy to hit. */
export const THREAD_REACH = 22;
/** About how tall a neighbouring realm's name stands on the tree, in the tree's own units. */
const NAME_HEIGHT = 0.7;
/** Nodes nearer each other than this on screen cannot be told apart by a fingertip. */
export const NODE_GAP = 34;

interface PickLines {
  branches: { slug: string; points: Vector3[] }[];
  roots: { slug: string; points: Vector3[] }[];
  /** The strands of each neighbouring tree, one after another, and its name. */
  realms: { slug: RealmSlug; points: Vector3[] }[];
}

const sampled = new WeakMap<TreeLayout, PickLines>();

/** Points along every thread and root, worked out once per tree. */
function linesOf(layout: TreeLayout): PickLines {
  let lines = sampled.get(layout);
  if (!lines) {
    lines = {
      branches: layout.branches.map((placed) => ({
        slug: placed.branch.slug,
        points: [
          // Only the part beyond the trunk: inside it the threads overlap. And
          // only as far as the thread runs, which on a tree being replayed
          // may not be to its end yet.
          ...Array.from({ length: 21 }, (_, i) =>
            placed.curve.getPointAt(
              MathUtils.lerp(placed.uStart, Math.max(placed.reach, placed.uStart), i / 20),
            ),
          ),
          // The name sits just past the tip, and a touch on it counts.
          placed.labelAt,
        ],
      })),
      roots: layout.roots.map((placed) => ({
        slug: placed.tag.slug,
        points: [
          // The roots leave the trunk as one bundle too.
          ...Array.from({ length: 13 }, (_, i) =>
            placed.curve.getPointAt(MathUtils.lerp(0.25, 1, i / 12)),
          ),
          placed.labelAt,
        ],
      })),
      realms: layout.neighbours.flatMap((neighbour) => [
        ...neighbour.branches.map((placed) => ({
          slug: neighbour.realm,
          points: Array.from({ length: 9 }, (_, i) => placed.curve.getPointAt(i / 8)),
        })),
        // From the foot of the small tree to the far side of its name, which
        // is written beyond the point it is pinned to: a touch on either counts.
        {
          slug: neighbour.realm,
          points: [
            neighbour.base,
            neighbour.labelAt,
            neighbour.labelAt
              .clone()
              .add(new Vector3(0, neighbour.labelSide === 'above' ? NAME_HEIGHT : -NAME_HEIGHT, 0)),
          ],
        },
      ]),
    };
    sampled.set(layout, lines);
  }
  return lines;
}

/** Distance from a point to the stretch between two others, all on screen. */
function distanceToSegment(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : MathUtils.clamp(((px - a.x) * dx + (py - a.y) * dy) / lengthSq, 0, 1);
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function distanceToLine(x: number, y: number, points: Vector3[], project: Project): number {
  let nearest = Infinity;
  let previous = project(points[0]);
  for (let i = 1; i < points.length; i++) {
    const next = project(points[i]);
    if (previous && next) nearest = Math.min(nearest, distanceToSegment(x, y, previous, next));
    previous = next;
  }
  return nearest;
}

/** Whether a node's neighbours along its thread are far enough away on screen to tell it from them. */
function standsApart(layout: TreeLayout, placed: PlacedNode, project: Project): boolean {
  const at = project(placed.position);
  const siblings = layout.branchBySlug.get(placed.branch.slug)?.nodes ?? [];
  if (!at) return false;
  for (const other of siblings) {
    if (other === placed) continue;
    const there = project(other.position);
    if (there && Math.hypot(there.x - at.x, there.y - at.y) < NODE_GAP) return false;
  }
  return true;
}

/**
 * What a touch at (`x`, `y`) lands on, if anything.
 *
 * A node wins over the thread it sits on, as long as it can be told from its
 * neighbours. Seen from far off, a thread's nodes are closer together than a
 * fingertip is wide; a touch there would open whichever entry it happened to
 * fall nearest. It opens the storyline instead, whose panel lists them all.
 */
export function pick(layout: TreeLayout, x: number, y: number, project: Project): Hit | null {
  let node: PlacedNode | null = null;
  let nearest = NODE_REACH;
  for (const placed of layout.nodeById.values()) {
    const at = project(placed.position);
    if (!at) continue;
    const distance = Math.hypot(x - at.x, y - at.y);
    if (distance < nearest) {
      nearest = distance;
      node = placed;
    }
  }
  // An event on a neighbouring tree is the only thing where it is: it carries
  // nothing but the events that are linked, so the nearest one is the one meant.
  let far: string | null = null;
  for (const placed of layout.farById.values()) {
    const at = project(placed.position);
    if (!at) continue;
    const distance = Math.hypot(x - at.x, y - at.y);
    if (distance < nearest) {
      nearest = distance;
      far = placed.node.id;
    }
  }
  if (far) return { kind: 'far', id: far };
  if (node && standsApart(layout, node, project)) return { kind: 'node', id: node.node.id };

  let hit: Hit | null = null;
  const lines = linesOf(layout);
  nearest = THREAD_REACH;
  for (const line of lines.branches) {
    const distance = distanceToLine(x, y, line.points, project);
    if (distance < nearest) {
      nearest = distance;
      hit = { kind: 'branch', slug: line.slug };
    }
  }
  for (const line of lines.roots) {
    const distance = distanceToLine(x, y, line.points, project);
    if (distance < nearest) {
      nearest = distance;
      hit = { kind: 'root', slug: line.slug };
    }
  }
  for (const line of lines.realms) {
    const distance = distanceToLine(x, y, line.points, project);
    if (distance < nearest) {
      nearest = distance;
      hit = { kind: 'realm', slug: line.slug };
    }
  }
  // Nothing else is near: a crowded node is still better than a miss.
  return hit ?? (node ? { kind: 'node', id: node.node.id } : null);
}
