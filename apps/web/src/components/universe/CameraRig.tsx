'use client';

import { CameraControls, CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { poseFor, TAN_HALF_FOV, type Focus } from './focus';
import type { TreeLayout } from './layout';

const { ACTION } = CameraControlsImpl;

/**
 * Flies the camera to whatever the URL focuses on. The controls ease the
 * orbit angles and the distance separately, so a move between two poses arcs
 * around the tree while it zooms. Visitors can also orbit and zoom by hand,
 * within limits that keep the tree in front of them.
 */
export function CameraRig({ layout, focus }: { layout: TreeLayout; focus: Focus }) {
  const controls = useRef<CameraControlsImpl>(null);
  const size = useThree((state) => state.size);
  const arrived = useRef(false);

  useEffect(() => {
    const rig = controls.current;
    if (!rig || size.width === 0 || size.height === 0) return;

    const pose = poseFor(focus, layout, size);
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

    const distance = pose.position.distanceTo(pose.target);
    const worldPerPixel = (2 * distance * TAN_HALF_FOV) / size.height;
    void rig.setLookAt(
      pose.position.x,
      pose.position.y,
      pose.position.z,
      pose.target.x,
      pose.target.y,
      pose.target.z,
      true,
    );
    // Moving the camera left slides the subject right, clear of the side panel.
    void rig.setFocalOffset(-pose.shiftPx * worldPerPixel, 0, 0, true);
  }, [focus, layout, size]);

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
