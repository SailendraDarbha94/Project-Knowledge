'use client';

import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { TreeSnapshot } from '@yggdrasil/shared';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Group } from 'three';
import { useNodeOrder, useSparkles } from '@/components/account/AccountProvider';
import { Backdrop } from './Backdrop';
import { CameraRig } from './CameraRig';
import { focusFromPath, FOV } from './focus';
import { LabelProjector, Labels, type LabelRegistry } from './Labels';
import { layoutTree } from './layout';
import { lighting, type Hover } from './lighting';
import { WorldTree } from './WorldTree';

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
  const layout = useMemo(() => layoutTree(tree, order), [tree, order]);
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

  const treeGroup = useRef<Group>(null);
  const labels = useMemo<LabelRegistry>(() => new Map(), []);

  return (
    <>
      <Canvas
        dpr={[1, 1.75]}
        // Starts far out; the first pose flies in from here.
        camera={{ fov: FOV, near: 0.1, far: 400, position: [0, 1.5, 26] }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
      >
        <Backdrop />
        <WorldTree
          layout={layout}
          focus={focus}
          light={light}
          hover={hover}
          sparkles={sparkles}
          onHover={onHover}
          onNavigate={navigate}
          groupRef={treeGroup}
        />
        <CameraRig layout={layout} focus={focus} />
        <LabelProjector registry={labels} tree={treeGroup} />
        <EffectComposer multisampling={4}>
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
