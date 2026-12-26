'use client';

import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { TreeSnapshot } from '@yggdrasil/shared';
import { focusFromPath, FOV, layoutTree, lighting, type Hover } from '@yggdrasil/tree';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Group } from 'three';
import { useNodeOrder, useSparkles } from '@/components/account/AccountProvider';
import { Backdrop } from './Backdrop';
import { CameraRig } from './CameraRig';
import { FramePacer } from './FramePacer';
import { LabelProjector, Labels, type LabelRegistry } from './Labels';
import { useLowPower } from './power';
import { useStorylineOf } from './TreeProvider';
import { WorldTree } from './WorldTree';

/**
 * The persistent 3D world. It lives in the root layout, so it stays mounted
 * across navigations and simply follows the URL: each route is a camera pose.
 */
export default function Scene({ tree }: { tree: TreeSnapshot }) {
  const pathname = usePathname();
  const router = useRouter();
  const named = useMemo(() => focusFromPath(pathname), [pathname]);
  // The address of a public entry does not say which storyline it is in. A
  // tree draws only each storyline's newest entries, so an older one is looked
  // at as its thread, as soon as a page or a search result has said which that is.
  const thread = useStorylineOf(named.kind === 'node' && !named.slug ? named.id : null);
  const focus = useMemo(
    () => (named.kind === 'node' && thread ? { ...named, slug: thread } : named),
    [named, thread],
  );
  const order = useNodeOrder();
  const sparkles = useSparkles();
  const power = useLowPower();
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
