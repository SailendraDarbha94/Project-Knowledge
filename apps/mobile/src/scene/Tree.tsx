import { useFrame } from '@react-three/fiber';
import {
  ambientLevel,
  glowTexture,
  GOLD,
  TreeModel,
  type Focus,
  type Growth,
  type Lighting,
  type TreeDetail,
  type TreeLayout,
} from '@yggdrasil/tree';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { AdditiveBlending, Color, MathUtils, type Group } from 'three';

const DETAIL: TreeDetail = {
  segments: { filament: 40, branch: 96, twig: 48, link: 48, root: 56 },
  // On the website a bloom pass over the whole picture makes the threads
  // glow: every bright pixel bleeds into its neighbours. That pass redraws the
  // screen several times a frame, at a phone's full resolution, and leans on
  // parts of the graphics system that phones support unevenly. Here each
  // thread carries a wider, see-through tube of its own colour instead.
  ownLight: true,
};

/**
 * The tree, drawn as the website draws it (`WorldTree.tsx` there) from the
 * same model. What differs is what a phone lacks. Nothing can be pointed at
 * without touching it, so there is no hover, and touches are matched to
 * threads by `picking.ts`; and the glow is made per thread.
 */
export function Tree({
  layout,
  growth,
  focus,
  light,
  reducedMotion,
  groupRef,
}: {
  layout: TreeLayout;
  /** What of the tree there was on the day being replayed. Null while it is shown as it stands. */
  growth: Growth | null;
  focus: Focus;
  light: Lighting;
  reducedMotion: boolean;
  /** Receives the group that sways, so names and touches can follow it. */
  groupRef: RefObject<Group | null>;
}) {
  const sway = useRef(0);
  const baseColor = useMemo(() => new Color(3, 2.3, 1.3), []);

  const model = useMemo(() => new TreeModel(DETAIL), []);
  useLayoutEffect(
    () => model.show(layout, { focus, light, hover: null, growth }),
    [model, layout, focus, light, growth],
  );
  useEffect(() => () => model.dispose(), [model]);

  useFrame((state, delta) => {
    model.update(state.clock.elapsedTime, delta);
    // On the opening view the tree turns a few degrees back and forth, so its
    // depth reads at a glance. It holds still once the reader opens something.
    sway.current = MathUtils.damp(
      sway.current,
      focus.kind === 'tree' && !reducedMotion ? 1 : 0,
      2,
      delta,
    );
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.18) * 0.07 * sway.current;
    }
  });

  return (
    <group ref={groupRef}>
      {/* The point everything grows from. */}
      <sprite scale={2.6}>
        <spriteMaterial
          map={glowTexture()}
          color={GOLD}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          transparent
          opacity={0.5 * ambientLevel(focus)}
        />
      </sprite>
      <mesh>
        <sphereGeometry args={[0.07, 16, 16]} />
        <meshBasicMaterial color={baseColor} toneMapped={false} />
      </mesh>
      <primitive object={model.group} />
    </group>
  );
}
