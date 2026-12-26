'use client';

import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { answer } from './scene';

/**
 * Runs inside the canvas: draws a frame when asked, for a picture of the
 * view. The canvas does not keep what was drawn on it once the browser has
 * painted, so a picture cannot be copied from it at any odd moment; it is
 * drawn afresh and copied before anything else happens.
 */
export function Snapshot() {
  const gl = useThree((state) => state.gl);
  const advance = useThree((state) => state.advance);
  const clock = useThree((state) => state.clock);

  useEffect(
    () =>
      answer('frame', () => {
        // The same moment again: nothing sways or pulses on between the last frame and this one.
        advance(clock.elapsedTime);
        return gl.domElement;
      }),
    [gl, advance, clock],
  );

  return null;
}
