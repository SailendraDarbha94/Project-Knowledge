'use client';

import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { AdditiveBlending, Color, MathUtils, type Group } from 'three';
import type { RealmSlug } from '@yggdrasil/shared';
import { entryHref, storylineHref, tagHref, treeHref } from '@/lib/links';
import {
  ambientLevel,
  glowTexture,
  GOLD,
  TreeModel,
  type Focus,
  type Growth,
  type Hover,
  type Lighting,
  type TreeDetail,
  type TreeLayout,
} from '@yggdrasil/tree';
import { Sparkles } from './Sparkles';
import { TreeTargets, type Target } from './targets';

const DETAIL: TreeDetail = {
  segments: { filament: 48, branch: 120, twig: 56, link: 56, root: 64 },
  // The bloom pass makes everything glow.
  ownLight: false,
};

/** A drag that happens to end on something is an orbit, not a click. */
const CLICK_SLOP_PX = 4;

function hrefOf({ kind, key }: Target, layout: TreeLayout): string {
  if (kind === 'root') return tagHref(key, layout.realm);
  // A neighbouring tree leads to its realm, and an event on it to that event,
  // which its own realm's tree then takes over to show.
  if (kind === 'realm') return treeHref(key as RealmSlug);
  if (kind === 'far') return entryHref(key, layout.farById.get(key)!.branch);
  if (kind === 'branch') {
    return storylineHref(layout.branchBySlug.get(key)!.branch, layout.personal);
  }
  return entryHref(key, layout.nodeById.get(key)!.branch, layout.personal);
}

interface WorldTreeProps {
  layout: TreeLayout;
  /** What of the tree can be pointed at: all of it, or what there was on the day being replayed. */
  shown: TreeLayout;
  /** What there was on that day. Null while the tree is shown as it stands. */
  growth: Growth | null;
  focus: Focus;
  light: Lighting;
  hover: Hover;
  /** Whether the decorative motes of light drift around the crown. */
  sparkles: boolean;
  onHover: (kind: Target['kind'], key: string, hovered: boolean) => void;
  onNavigate: (href: string) => void;
  /** Receives the group that sways, so labels can follow it. */
  groupRef: RefObject<Group | null>;
}

export function WorldTree({
  layout,
  shown,
  growth,
  focus,
  light,
  hover,
  sparkles,
  onHover,
  onNavigate,
  groupRef,
}: WorldTreeProps) {
  const sway = useRef(0);
  const reducedMotion = useMemo(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const baseColor = useMemo(() => new Color(3, 2.3, 1.3), []);

  const model = useMemo(() => new TreeModel(DETAIL), []);
  useLayoutEffect(
    () => model.show(layout, { focus, light, hover, growth }),
    [model, layout, focus, light, hover, growth],
  );
  useEffect(() => () => model.dispose(), [model]);
  const targets = useMemo(() => new TreeTargets(layout), [layout]);
  useLayoutEffect(() => targets.show(shown), [targets, shown]);

  useFrame((state, delta) => {
    model.update(state.clock.elapsedTime, delta);
    // On the landing view the tree turns a few degrees back and forth, so its
    // depth reads at a glance. It holds still once the visitor focuses on something.
    sway.current = MathUtils.damp(
      sway.current,
      focus.kind === 'tree' && !reducedMotion ? 1 : 0,
      2,
      delta,
    );
    if (groupRef.current) {
      groupRef.current.rotation.y =
        Math.sin(state.clock.elapsedTime * 0.18) * 0.07 * sway.current;
    }
  });

  const hovered = (event: ThreeEvent<PointerEvent>, over: boolean) => {
    const { kind, key } = targets.at(event);
    onHover(kind, key, over);
  };
  const ambient = ambientLevel(focus);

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
          opacity={0.5 * ambient}
        />
      </sprite>
      <mesh>
        <sphereGeometry args={[0.07, 20, 20]} />
        <meshBasicMaterial color={baseColor} toneMapped={false} />
      </mesh>
      {sparkles && <Sparkles opacity={0.5 * ambient} />}

      <primitive object={model.group} />
      <primitive
        object={targets}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          hovered(event, true);
        }}
        onPointerOut={(event: ThreeEvent<PointerEvent>) => hovered(event, false)}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          if (event.delta <= CLICK_SLOP_PX) onNavigate(hrefOf(targets.at(event), layout));
        }}
      />
    </group>
  );
}
