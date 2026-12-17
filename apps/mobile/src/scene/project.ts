import type { RootState } from '@react-three/fiber';
import type { RefObject } from 'react';
import { Vector3, type Group } from 'three';
import type { Project } from './picking';

const scratch = new Vector3();

/**
 * Says where a point of the tree is on screen right now, in the canvas's own
 * points from its top left corner. The tree sways as a group, so the point is
 * carried along with it first.
 */
export function projector(get: () => RootState, tree: RefObject<Group | null>): Project {
  return (point) => {
    const { camera, size } = get();
    scratch.copy(point);
    if (tree.current) scratch.applyMatrix4(tree.current.matrixWorld);
    scratch.project(camera);
    if (scratch.z > 1) return null;
    return {
      x: (scratch.x * 0.5 + 0.5) * size.width,
      y: (-scratch.y * 0.5 + 0.5) * size.height,
    };
  };
}
