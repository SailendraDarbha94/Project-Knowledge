import { useFrame, useThree } from '@react-three/fiber';
import {
  byHandBetween,
  movedByHand,
  poseFor,
  type ByHand,
  type Focus,
  type TreeLayout,
} from '@yggdrasil/tree';
import { useEffect, useRef } from 'react';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { camera as shareCamera } from '../share/camera';
import type { SceneControls } from './controls';

/** Parts of the canvas covered by the header and by a panel, in pixels. */
export interface Covered {
  top: number;
  bottom: number;
}

interface Orbit {
  target: Vector3;
  /** Angle around the trunk; 0 looks at the tree from the front. */
  azimuth: number;
  /** Angle above the horizon. */
  elevation: number;
  distance: number;
  /** How far up the picture is slid, in pixels, to clear a panel below. */
  lift: number;
}

// The same limits the website's controls keep, so the tree stays in front of
// the reader. A phone held upright needs to stand further back to fit the
// whole tree across the screen, hence the longer leash.
const MIN_DISTANCE = 1.4;
const MAX_DISTANCE = 44;
const MAX_TURN = 1;
const MIN_ELEVATION = Math.PI / 2 - 1.9;
const MAX_ELEVATION = Math.PI / 2 - 0.95;

/** Room left around the tree and around a storyline; see `poseFor`. */
const ROOM = { tree: [1.5, 1.6], branch: [0.9, 0.9], neighbours: [0.9, 2.2] } as const;

/**
 * How far the camera stands from an entry being read. Further than on the
 * website: the panel leaves a strip of the tree in view, and from here the
 * strip holds the entry together with its neighbours along the thread.
 */
const NODE_DISTANCE = 5.2;

/** How quickly the camera closes on where it is going; higher is quicker. */
const EASE = { arrive: 1.5, move: 3.2, node: 4.2, touch: 16 };

/**
 * Flies the camera to whatever the reader has opened, and lets them turn the
 * tree with one finger and zoom with two. The website does this with a
 * library that listens to the browser's pointer events; a phone has none, so
 * the orbit is worked out here.
 */
export function CameraRig({
  layout,
  focus,
  covered,
  controls,
  reducedMotion,
  byHand,
}: {
  layout: TreeLayout;
  focus: Focus;
  covered: Covered;
  controls: SceneControls;
  reducedMotion: boolean;
  /** How the sender of a shared link had moved the tree from where the camera stands by itself. */
  byHand: ByHand | null;
}) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const goal = useRef<Orbit | null>(null);
  const now = useRef<Orbit | null>(null);
  /** Where the camera stands by itself for what is open, before a hand or a link moves it. */
  const own = useRef<Pick<Orbit, 'azimuth' | 'elevation' | 'distance'> | null>(null);
  const ease = useRef(EASE.arrive);
  /** What the camera's view was last set from, so it is only set again when that changes. */
  const framed = useRef({ width: 0, height: 0, lift: NaN });

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    // The tree is fitted into what the header and the panel leave free.
    const free = Math.max(size.height - covered.top - covered.bottom, size.height * 0.2);
    // The website looks at a tag from down among the roots, with its cards
    // along the foot of a wide screen. Here the panel takes half the screen,
    // and what a tag has to show is which storylines it lights up: the whole
    // tree is kept in view.
    const subject: Focus = focus.kind === 'tag' ? { kind: 'tree' } : focus;
    const pose = poseFor(subject, layout, {
      width: size.width,
      height: free,
      sidePanel: false,
      room: ROOM,
    });
    const offset = pose.position.clone().sub(pose.target);
    const distance = offset.length();
    const next: Orbit = {
      target: pose.target,
      azimuth: Math.atan2(offset.x, offset.z),
      elevation: Math.asin(offset.y / distance),
      // The pose was worked out for a view only as tall as the free part, but
      // the lens covers the whole canvas: stand back by the difference. A node
      // is looked at from a set distance instead.
      distance: MathUtils.clamp(
        focus.kind === 'node' && layout.nodeById.has(focus.id)
          ? NODE_DISTANCE
          : (distance * size.height) / free,
        MIN_DISTANCE,
        MAX_DISTANCE,
      ),
      lift: (covered.bottom - covered.top) / 2,
    };
    own.current = { azimuth: next.azimuth, elevation: next.elevation, distance: next.distance };
    if (byHand) {
      // As far as the link says, and no further than a hand could have gone here.
      const moved = movedByHand(own.current, byHand);
      next.azimuth = MathUtils.clamp(moved.azimuth, -MAX_TURN, MAX_TURN);
      next.elevation = MathUtils.clamp(moved.elevation, MIN_ELEVATION, MAX_ELEVATION);
      next.distance = MathUtils.clamp(moved.distance, MIN_DISTANCE, MAX_DISTANCE);
    }
    if (!now.current) {
      // Starts far out; the first pose flies in from here.
      now.current = { ...next, target: next.target.clone(), distance: next.distance * 1.7 };
      ease.current = EASE.arrive;
    } else {
      ease.current = focus.kind === 'node' ? EASE.node : EASE.move;
    }
    goal.current = next;
  }, [focus, layout, size, covered.top, covered.bottom, byHand]);

  // The Share button asks how far the reader has moved the tree by hand.
  useEffect(() => {
    const answer = () =>
      own.current && goal.current ? byHandBetween(own.current, goal.current) : null;
    shareCamera.byHand = answer;
    return () => {
      if (shareCamera.byHand === answer) shareCamera.byHand = null;
    };
  }, []);

  useFrame((_, delta) => {
    const to = goal.current;
    const at = now.current;
    if (!to || !at) return;

    if (controls.rotate.x !== 0 || controls.rotate.y !== 0) {
      // A drag the height of the screen is one full turn, as on the website.
      const perPixel = (2 * Math.PI) / size.height;
      to.azimuth = MathUtils.clamp(to.azimuth - controls.rotate.x * perPixel, -MAX_TURN, MAX_TURN);
      to.elevation = MathUtils.clamp(
        to.elevation + controls.rotate.y * perPixel,
        MIN_ELEVATION,
        MAX_ELEVATION,
      );
      controls.rotate.x = controls.rotate.y = 0;
    }
    if (controls.zoom !== 1) {
      to.distance = MathUtils.clamp(to.distance / controls.zoom, MIN_DISTANCE, MAX_DISTANCE);
      controls.zoom = 1;
    }

    // Under a finger the camera keeps up with it; otherwise it glides.
    const speed = reducedMotion ? 1000 : controls.touching ? EASE.touch : ease.current;
    at.azimuth = MathUtils.damp(at.azimuth, to.azimuth, speed, delta);
    at.elevation = MathUtils.damp(at.elevation, to.elevation, speed, delta);
    at.distance = MathUtils.damp(at.distance, to.distance, speed, delta);
    at.lift = MathUtils.damp(at.lift, to.lift, speed, delta);
    at.target.set(
      MathUtils.damp(at.target.x, to.target.x, speed, delta),
      MathUtils.damp(at.target.y, to.target.y, speed, delta),
      MathUtils.damp(at.target.z, to.target.z, speed, delta),
    );

    const flat = at.distance * Math.cos(at.elevation);
    camera.position.set(
      at.target.x + flat * Math.sin(at.azimuth),
      at.target.y + at.distance * Math.sin(at.elevation),
      at.target.z + flat * Math.cos(at.azimuth),
    );
    camera.lookAt(at.target);
    // Names and touches are matched to the tree with these numbers, before the frame is drawn.
    camera.updateMatrixWorld();

    // Sliding the picture up puts its middle in the middle of the free part.
    const last = framed.current;
    if (
      last.width !== size.width ||
      last.height !== size.height ||
      !(Math.abs(last.lift - at.lift) < 0.25)
    ) {
      framed.current = { width: size.width, height: size.height, lift: at.lift };
      camera.setViewOffset(size.width, size.height, 0, at.lift, size.width, size.height);
    }
  });

  return null;
}
