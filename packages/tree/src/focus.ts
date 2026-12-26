import { Box3, MathUtils, Vector3 } from 'three';
import type { TreeLayout } from './layout.js';

/** A personal tree as it is asked for: the tree itself, or the copy its owner published. */
export interface TreeRef {
  id: string;
  /** True for a published copy, which has an id of its own and anybody may read. */
  published?: boolean;
}

/** What the URL says the visitor is looking at. The scene follows it. */
export type Focus =
  | { kind: 'tree' }
  /**
   * `treeId` names the personal tree a written storyline is read through.
   * `published` says that it is a published copy of one.
   */
  | { kind: 'branch'; slug: string; treeId?: string; published?: boolean }
  /**
   * `slug` is the node's storyline, when it is known without the node being
   * drawn: a long storyline shows only its newest nodes, and an older one is
   * then looked at as a place on its thread.
   */
  | { kind: 'node'; id: string; slug?: string; treeId?: string; published?: boolean }
  | { kind: 'tag'; slug: string };

export function focusFromPath(pathname: string): Focus {
  const [section, value, ...rest] = pathname.split('/').filter(Boolean);
  if (section === 'y' || section === 'c') {
    // `/y/<tree>/b/<storyline>/n/<entry>`: what is written on a personal tree.
    // `/c/...` is the same of a published one.
    const [b, slug, n, id] = rest;
    if (b !== 'b' || !slug) return { kind: 'tree' };
    const on = { slug, treeId: value, ...(section === 'c' ? { published: true } : {}) };
    return n === 'n' && id ? { kind: 'node', id, ...on } : { kind: 'branch', ...on };
  }
  if (value) {
    if (section === 'b') return { kind: 'branch', slug: value };
    if (section === 'n') return { kind: 'node', id: value };
    if (section === 't') return { kind: 'tag', slug: value };
  }
  return { kind: 'tree' };
}

export const FOV = 42;
export const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);

/** Below this width the branch panel stacks under the scene instead of beside it. */
const WIDE = 900;
const BRANCH_PANEL_WIDTH = 340;
/** What a node's caption takes up beside it, in pixels; see `.node-label`. */
const CAPTION_ROOM = 260;

export interface CameraPose {
  position: Vector3;
  target: Vector3;
  /** How far right of centre the subject should sit, in pixels. */
  shiftPx: number;
}

function orbit(
  target: Vector3,
  distance: number,
  azimuth: number,
  elevation: number,
): Vector3 {
  return new Vector3(
    target.x + distance * Math.sin(azimuth) * Math.cos(elevation),
    target.y + distance * Math.sin(elevation),
    target.z + distance * Math.cos(azimuth) * Math.cos(elevation),
  );
}

/** World units kept clear around the neighbouring trees, across and up: room for their names. */
const NEIGHBOUR_ROOM = [0.9, 4.6] as const;

/** The widest angle a pose turns the camera around the trunk; the controls allow a little more. */
const MAX_TURN = 0.85;

/**
 * Distance from `target` at which every point is in view from `azimuth`, with
 * `padX` × `padY` of room around them. `aspect` is the shape of the part of
 * the view they must fit in. The threads have depth, so a point nearer the
 * camera needs the camera further back than one behind the target.
 */
function fit(
  points: Vector3[],
  target: Vector3,
  azimuth: number,
  padX: number,
  padY: number,
  aspect: number,
): number {
  const sin = Math.sin(azimuth);
  const cos = Math.cos(azimuth);
  let distance = 0;
  for (const point of points) {
    const x = point.x - target.x;
    const y = point.y - target.y;
    const z = point.z - target.z;
    const across = Math.abs(x * cos - z * sin) + padX / 2;
    const up = Math.abs(y) + padY / 2;
    const toward = x * sin + z * cos;
    distance = Math.max(distance, toward + Math.max(up, across / aspect) / TAN_HALF_FOV);
  }
  return distance;
}

/**
 * Each focus is viewed from its own angle, so moving between them swings the
 * camera around the tree instead of sliding along a straight line.
 */
export function poseFor(
  focus: Focus,
  layout: TreeLayout,
  viewport: {
    width: number;
    height: number;
    /**
     * Whether a storyline's panel stands beside the scene and takes room from
     * it. Left out, that is so on a wide view, as on the website. The mobile
     * app says no: its panels slide up from below at any width.
     */
    sidePanel?: boolean;
    /**
     * World units kept clear around the whole tree and around a storyline,
     * across and up. Left out, it is what the website's names and captions
     * need. The mobile app draws fewer of those and has less width to give.
     */
    room?: {
      tree?: readonly [number, number];
      branch?: readonly [number, number];
      /**
       * Around the small trees of the neighbouring realms. Left out, it is
       * what keeps their names clear of the website's header on an upright
       * screen; the app's view starts below its header.
       */
      neighbours?: readonly [number, number];
    };
  },
): CameraPose {
  const aspect = viewport.width / viewport.height;

  if (focus.kind === 'node') {
    const placed = layout.nodeById.get(focus.id);
    if (placed) {
      // Successive nodes are approached from alternating sides of the angle
      // that looks across their thread.
      const swing = placed.age % 2 === 0 ? 0.3 : -0.3;
      const sideOn = layout.branchBySlug.get(placed.branch.slug)?.sideOn ?? 0;
      const azimuth = MathUtils.clamp(sideOn * 0.7 + swing, -MAX_TURN, MAX_TURN);
      return {
        target: placed.position.clone(),
        position: orbit(placed.position, aspect < 1 ? 2.9 : 2.2, azimuth, 0.14),
        shiftPx: 0,
      };
    }
  }

  if ((focus.kind === 'branch' || focus.kind === 'node') && focus.slug) {
    const placed = layout.branchBySlug.get(focus.slug);
    if (placed) {
      const center = placed.bounds.getCenter(new Vector3());
      // An entry's overlay covers the middle, with no panel beside it.
      const wide = focus.kind === 'branch' && (viewport.sidePanel ?? viewport.width >= WIDE);
      // A thread that runs toward or away from the viewer is looked at from
      // the side, so its nodes do not bunch up behind one another.
      const azimuth = MathUtils.clamp(placed.sideOn, -MAX_TURN, MAX_TURN);
      // The captions beside the nodes need room. Beside the panel there is
      // enough to keep them whole, so the thread is fitted into what is left
      // between them; a narrow screen only gets some padding.
      const distance = wide
        ? fit(
            placed.outline,
            center,
            azimuth,
            0.3,
            1.2,
            (viewport.width - BRANCH_PANEL_WIDTH - 2 * CAPTION_ROOM) / viewport.height,
          )
        : fit(
            placed.outline,
            center,
            azimuth,
            viewport.room?.branch?.[0] ?? 2.4,
            viewport.room?.branch?.[1] ?? 1.2,
            aspect,
          );
      return {
        target: center,
        position: orbit(center, Math.max(distance, 3.4), azimuth, 0.1),
        shiftPx: wide ? BRANCH_PANEL_WIDTH / 2 : 0,
      };
    }
  }

  if (focus.kind === 'tag') {
    const root = layout.rootBySlug.get(focus.slug);
    if (root) {
      // Aim below the root tip so it sits in the upper part of the view, above the strip of cards.
      const target = root.tip.clone().add(new Vector3(0, -0.9, 0));
      const azimuth = MathUtils.clamp(root.tip.x * 0.16, -0.5, 0.5);
      return {
        target,
        position: orbit(target, aspect < 1 ? 5.5 : 4.4, azimuth, 0.2),
        shiftPx: 0,
      };
    }
  }

  const center = layout.bounds.getCenter(new Vector3());
  // Aiming at the trunk keeps the tree turning about it when a visitor drags.
  center.z = 0;
  // The trees of the neighbouring realms stand where the view has room to
  // spare: beside the tree on a wide screen, above it on an upright one.
  // There the view is fitted across, so it has height to give, and looks at
  // the middle of the tree and its neighbours together.
  const beyond = layout.neighbours.flatMap((neighbour) => neighbour.outline);
  if (beyond.length > 0) {
    center.y = new Box3().setFromPoints(beyond).union(layout.bounds).getCenter(new Vector3()).y;
  }
  // Looking a little above the middle sets the tree lower, clear of the header.
  center.y += 0.15;
  // The padding leaves room for the names beyond the tips and the header above.
  return {
    target: center,
    position: orbit(
      center,
      Math.max(
        fit(
          layout.outline,
          center,
          0,
          viewport.room?.tree?.[0] ?? 3.6,
          viewport.room?.tree?.[1] ?? 2.3,
          aspect,
        ),
        fit(
          beyond,
          center,
          0,
          viewport.room?.neighbours?.[0] ?? NEIGHBOUR_ROOM[0],
          viewport.room?.neighbours?.[1] ?? NEIGHBOUR_ROOM[1],
          aspect,
        ),
      ),
      0,
      0.05,
    ),
    shiftPx: 0,
  };
}
