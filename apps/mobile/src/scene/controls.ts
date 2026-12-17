import type { Hit } from './picking';

/**
 * What passes between the fingers and the scene. Touches arrive outside the
 * canvas, many times a frame; the camera takes them up once a frame, inside
 * it. This object is where they wait in between.
 */
export interface SceneControls {
  /** Pixels dragged with one finger since the camera last looked. */
  rotate: { x: number; y: number };
  /** How much two fingers have spread (over 1) or closed (under 1) since then. */
  zoom: number;
  /** A finger is down: the camera should follow at once instead of gliding. */
  touching: boolean;
  /** Set by the scene: what lies under a point of the canvas. */
  pick: ((x: number, y: number) => Hit | null) | null;
}

export function createControls(): SceneControls {
  return { rotate: { x: 0, y: 0 }, zoom: 1, touching: false, pick: null };
}
