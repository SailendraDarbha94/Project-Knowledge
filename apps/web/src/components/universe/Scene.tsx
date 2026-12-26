'use client';

import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { TreeSnapshot } from '@yggdrasil/shared';
import {
  focusFromPath,
  FOV,
  layoutTree,
  lighting,
  shapeOf,
  type Hover,
  type TreeShape,
} from '@yggdrasil/tree';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Group } from 'three';
import { useNodeOrder, useSparkles } from '@/components/account/AccountProvider';
import { Snapshot } from '@/components/share/Snapshot';
import { Backdrop } from './Backdrop';
import { CameraRig } from './CameraRig';
import { FramePacer } from './FramePacer';
import { LabelProjector, Labels, type LabelRegistry } from './Labels';
import { useLowPower } from './power';
import { WorldTree } from './WorldTree';

function onResize(changed: () => void) {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
}

/** Whether the window is wider than it is high, which decides where neighbouring trees stand. */
function useTreeShape(): TreeShape {
  return useSyncExternalStore(
    onResize,
    () => shapeOf(window.innerWidth, window.innerHeight),
    () => 'wide',
  );
}

/**
 * The persistent 3D world. It lives in the root layout, so it stays mounted
 * across navigations and simply follows the URL: each route is a camera pose.
 */
export default function Scene({ tree }: { tree: TreeSnapshot }) {
  const pathname = usePathname();
  const router = useRouter();
  const focus = useMemo(() => focusFromPath(pathname), [pathname]);
  const order = useNodeOrder();
  const sparkles = useSparkles();
  const power = useLowPower();
  const shape = useTreeShape();
  const layout = useMemo(() => layoutTree(tree, order, shape), [tree, order, shape]);
  const light = useMemo(() => lighting(layout, focus), [layout, focus]);
  const navigate = useCallback((href: string) => router.push(href), [router]);

  const [hover, setHover] = useState<Hover>(null);
  const onHover = useCallback(
    (kind: NonNullable<Hover>['kind'], key: string, hovered: boolean) =>
      setHover((current) =>
        hovered
          ? { kind, key }
          : current?.kind === kind && current.key === key
            ? null
            : current,
      ),
    [],
  );

  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  // The stylesheet eases off too: see "Low power" in globals.css.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-low-power', power.low);
    return () => document.documentElement.removeAttribute('data-low-power');
  }, [power.low]);

  const treeGroup = useRef<Group>(null);
  const labels = useMemo<LabelRegistry>(() => new Map(), []);

  return (
    <>
      <Canvas
        // Most of the cost of a frame is the number of pixels in it. Low power
        // draws one per CSS pixel, a third as many as a high-density screen gets.
        dpr={power.low ? 1 : [1, 1.75]}
        // `FramePacer` draws the frames.
        frameloop="never"
        // Starts far out; the first pose flies in from here.
        camera={{ fov: FOV, near: 0.1, far: 400, position: [0, 1.5, 26] }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
      >
        <FramePacer low={power.low} setting={power.setting} />
        <Snapshot />
        <Backdrop />
        <WorldTree
          layout={layout}
          focus={focus}
          light={light}
          hover={hover}
          sparkles={sparkles && !power.low}
          onHover={onHover}
          onNavigate={navigate}
          groupRef={treeGroup}
        />
        <CameraRig layout={layout} focus={focus} />
        <LabelProjector registry={labels} tree={treeGroup} />
        {/* The glow stays in low power, since the tree is made of it. Some edge
            smoothing stays too: without any, the thinnest threads break into dots. */}
        <EffectComposer multisampling={power.low ? 2 : 4}>
          <Bloom
            mipmapBlur
            intensity={1.1}
            luminanceThreshold={0.22}
            luminanceSmoothing={0.3}
            radius={0.75}
          />
          <Vignette offset={0.25} darkness={0.7} />
        </EffectComposer>
      </Canvas>
      <Labels
        layout={layout}
        focus={focus}
        light={light}
        hover={hover}
        registry={labels}
      />
    </>
  );
}
