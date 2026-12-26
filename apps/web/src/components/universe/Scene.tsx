'use client';

import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { TreeSnapshot } from '@yggdrasil/shared';
import {
  focusFromPath,
  FOV,
  growthOn,
  grownTree,
  layoutTree,
  lighting,
  replayDays,
  replayPace,
  replayStep,
  shapeOf,
  wasThere,
  type Hover,
  type Replay,
  type ReplayAction,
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
import { createPortal } from 'react-dom';
import type { Group } from 'three';
import { useNodeOrder, useSparkles } from '@/components/account/AccountProvider';
import { Snapshot } from '@/components/share/Snapshot';
import { Backdrop } from './Backdrop';
import { CameraRig } from './CameraRig';
import { FramePacer } from './FramePacer';
import { LabelProjector, Labels, type LabelRegistry } from './Labels';
import { useLowPower } from './power';
import { ReplayBar } from './Replay';
import { useListing, useStorylineOf } from './TreeProvider';
import { WorldTree } from './WorldTree';

/** The pages that show a tree and nothing over it: the Now tree, a realm's, a reader's own, a published one. */
const TREE_PAGE = /^\/((r|y|c)\/[^/]+\/?)?$/;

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
  const shape = useTreeShape();
  const layout = useMemo(() => layoutTree(tree, order, shape), [tree, order, shape]);
  const light = useMemo(() => lighting(layout, focus), [layout, focus]);
  const navigate = useCallback((href: string) => router.push(href), [router]);

  // The time slider. A replay belongs to the tree it was started on: any
  // other tree is shown as it stands. It outlives a new layout of the same
  // tree, as when the window turns from wide to upright.
  const days = useMemo(() => replayDays(tree), [tree]);
  const [started, setStarted] = useState<{ on: TreeSnapshot; replay: Replay } | null>(null);
  const replay = started?.on === tree ? started.replay : null;
  const replaying = useCallback(
    (action: ReplayAction) =>
      setStarted((current) => {
        const next = replayStep(current?.on === tree ? current.replay : null, action, days.length);
        return next && { on: tree, replay: next };
      }),
    [tree, days.length],
  );
  const day = replay ? days[replay.index].day : null;
  const growth = useMemo(() => (day ? growthOn(layout, day) : null), [layout, day]);
  /** What names things and answers the pointer: only what there was on the day in view. */
  const shown = useMemo(() => (growth ? grownTree(layout, growth) : layout), [layout, growth]);
  // The slider is on the pages that show a whole tree. A day stays in view
  // while the reader opens something from it, and waits there.
  const listing = useListing();
  const onTree = TREE_PAGE.test(pathname) && !listing;
  const playing = replay?.playing ?? false;
  useEffect(() => {
    if (!playing) return;
    if (!onTree) return replaying({ type: 'pause' });
    const timer = setInterval(() => replaying({ type: 'tick' }), replayPace(days.length));
    return () => clearInterval(timer);
  }, [playing, onTree, replaying, days.length]);
  // Opening what had not happened yet on that day ends the replay: it could not be shown.
  useEffect(() => {
    if (day && !wasThere(tree, focus, day)) replaying({ type: 'close' });
  }, [tree, focus, day, replaying]);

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
          shown={shown}
          growth={growth}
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
        layout={shown}
        focus={focus}
        light={light}
        hover={hover}
        arrived={growth?.arrived}
        registry={labels}
      />
      {/* Put beside the pages, not under them with the scene: a personal tree's
          own bar runs along the whole foot of its page, and would lie over it. */}
      {onTree &&
        days.length > 1 &&
        createPortal(
          <ReplayBar days={days} replay={replay} personal={layout.personal} dispatch={replaying} />,
          document.body,
        )}
    </>
  );
}
