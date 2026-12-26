'use client';

import { CameraControls, CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Spherical } from 'three';
import {
  byHandBetween,
  movedByHand,
  orbitOf,
  poseFor,
  readByHand,
  standAt,
  TAN_HALF_FOV,
  type Focus,
  type Orbit,
  type TreeLayout,
} from '@yggdrasil/tree';
import { answer } from '@/components/share/scene';

const { ACTION } = CameraControlsImpl;

/**
 * Flies the camera to whatever the URL focuses on. The controls ease the
 * orbit angles and the distance separately, so a move between two poses arcs
 * around the tree while it zooms. Visitors can also orbit and zoom by hand,
 * within limits that keep the tree in front of them.
 *
 * A link somebody shared may say how they had turned and zoomed the tree
 * (`share.ts` in `packages/tree`); the camera then goes there instead.
 */
export function CameraRig({ layout, focus }: { layout: TreeLayout; focus: Focus }) {
  const controls = useRef<CameraControlsImpl>(null);
  const size = useThree((state) => state.size);
  const arrived = useRef(false);
  /** Where the camera stands by itself for what is open: what a move by hand is measured from. */
  const own = useRef<Orbit | null>(null);
  const shared = readByHand(useSearchParams());
  const turn = shared?.turn ?? 0;
  const tilt = shared?.tilt ?? 0;
  const zoom = shared?.zoom ?? 100;

  useEffect(() => {
    const rig = controls.current;
    if (!rig || size.width === 0 || size.height === 0) return;

    const pose = poseFor(focus, layout, size);
    own.current = orbitOf(pose);
    // The controls keep the camera within their limits, whatever a link asks for.
    const stand = movedByHand(own.current, { turn, tilt, zoom });
    const position = standAt(pose.target, stand);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The opening fly-in is slower than the moves that follow it.
    rig.smoothTime = reducedMotion
      ? 0.01
      : !arrived.current
        ? 1.4
        : focus.kind === 'node'
          ? 0.7
          : 0.9;
    arrived.current = true;

    // Measured where the camera stands by itself, also when a link moves it:
    // whoever made the link zoomed from there, and the shift grew with it.
    const worldPerPixel = (2 * own.current.distance * TAN_HALF_FOV) / size.height;
    void rig.setLookAt(
      position.x,
      position.y,
      position.z,
      pose.target.x,
      pose.target.y,
      pose.target.z,
      true,
    );
    // Moving the camera left slides the subject right, clear of the side panel.
    void rig.setFocalOffset(-pose.shiftPx * worldPerPixel, 0, 0, true);
  }, [focus, layout, size, turn, tilt, zoom]);

  // For a link to this view: where the camera is going, or has come to rest,
  // against where it stands by itself.
  useEffect(
    () =>
      answer('byHand', () => {
        const rig = controls.current;
        if (!rig || !own.current) return null;
        const { theta, phi, radius } = rig.getSpherical(new Spherical(), true);
        return byHandBetween(own.current, {
          azimuth: theta,
          elevation: Math.PI / 2 - phi,
          distance: radius,
        });
      }),
    [],
  );

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={1.4}
      maxDistance={30}
      minPolarAngle={0.95}
      maxPolarAngle={1.9}
      minAzimuthAngle={-1}
      maxAzimuthAngle={1}
      dollySpeed={0.5}
      mouseButtons={{
        left: ACTION.ROTATE,
        middle: ACTION.DOLLY,
        right: ACTION.NONE,
        wheel: ACTION.DOLLY,
      }}
      touches={{
        one: ACTION.TOUCH_ROTATE,
        two: ACTION.TOUCH_DOLLY,
        three: ACTION.NONE,
      }}
    />
  );
}
