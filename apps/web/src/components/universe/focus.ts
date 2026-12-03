import { MathUtils, Vector3 } from 'three';
import type { TreeLayout } from './layout';

/** What the URL says the visitor is looking at. The scene follows it. */
export type Focus =
  | { kind: 'tree' }
  | { kind: 'branch'; slug: string }
  | { kind: 'node'; id: string }
  | { kind: 'tag'; slug: string };

export function focusFromPath(pathname: string): Focus {
  const [section, value] = pathname.split('/').filter(Boolean);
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

/** Distance at which a `width` × `height` rectangle fills the view. */
function fit(width: number, height: number, aspect: number): number {
  return Math.max(height, width / aspect) / 2 / TAN_HALF_FOV;
}

/**
 * Each focus is viewed from its own angle, so moving between them swings the
 * camera around the tree instead of sliding along a straight line.
 */
export function poseFor(
  focus: Focus,
  layout: TreeLayout,
  viewport: { width: number; height: number },
): CameraPose {
  const aspect = viewport.width / viewport.height;

  if (focus.kind === 'node') {
    const placed = layout.nodeById.get(focus.id);
    if (placed) {
      // Successive nodes are approached from alternating sides.
      const swing = placed.age % 2 === 0 ? 0.34 : -0.34;
      const azimuth = MathUtils.clamp(placed.position.x * 0.08, -0.3, 0.3) + swing;
      return {
        target: placed.position.clone(),
        position: orbit(placed.position, aspect < 1 ? 2.9 : 2.2, azimuth, 0.14),
        shiftPx: 0,
      };
    }
  }

  if (focus.kind === 'branch') {
    const placed = layout.branchBySlug.get(focus.slug);
    if (placed) {
      const center = placed.bounds.getCenter(new Vector3());
      const size = placed.bounds.getSize(new Vector3());
      const wide = viewport.width >= WIDE;
      const usableAspect = wide
        ? (viewport.width - BRANCH_PANEL_WIDTH) / viewport.height
        : aspect;
      // Padding leaves room for the labels beside each node.
      const distance = Math.max(fit(size.x + 2.4, size.y + 1.2, usableAspect), 3.4);
      const azimuth = MathUtils.clamp(center.x * 0.13, -0.5, 0.5);
      return {
        target: center,
        position: orbit(center, distance, azimuth, 0.1),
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
  const size = layout.bounds.getSize(new Vector3());
  center.z = 0;
  // Looking a little above the middle sets the tree lower, clear of the header.
  center.y += 0.15;
  // The padding leaves room for the names beyond the tips and the header above.
  return {
    target: center,
    position: orbit(center, fit(size.x + 3.6, size.y + 2.3, aspect), 0, 0.05),
    shiftPx: 0,
  };
}
