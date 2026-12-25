'use client';

import { Billboard, Sparkles } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { REALMS } from '@yggdrasil/shared';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  MathUtils,
  TubeGeometry,
  type Curve,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  type Sprite,
  type Vector3,
} from 'three';
import { entryHref, storylineHref, tagHref } from '@/lib/links';
import {
  createThreadMaterial,
  glowTexture,
  ROOT_REST_LEVEL,
  taperedTube,
  threadClock,
  type Focus,
  type Hover,
  type Lighting,
  type PlacedBranch,
  type PlacedNode,
  type TreeLayout,
} from '@yggdrasil/tree';

const GOLD = '#ffcf7a';
const ROOT_COLOR = '#d9a653';
const WHITE = new Color('#ffffff');

/** A drag that happens to end on something is an orbit, not a click. */
const CLICK_SLOP_PX = 4;

interface ThreadProps {
  curve: Curve<Vector3>;
  radius: number;
  tipScale: number;
  color: string;
  seed: number;
  direction: 1 | -1;
  tipFade: boolean;
  level: number;
  segments?: number;
  /** Makes the thread clickable along this stretch of curve. */
  hitCurve?: Curve<Vector3>;
  onHover?: (hovered: boolean) => void;
  onSelect?: () => void;
}

function Thread({
  curve,
  radius,
  tipScale,
  color,
  seed,
  direction,
  tipFade,
  level,
  segments = 96,
  hitCurve,
  onHover,
  onSelect,
}: ThreadProps) {
  const geometry = useMemo(
    () => taperedTube(curve, segments, radius, tipScale),
    [curve, segments, radius, tipScale],
  );
  const material = useMemo(
    () => createThreadMaterial({ color, seed, direction, tipFade }),
    [color, seed, direction, tipFade],
  );
  // Threads are a few pixels wide; a fat invisible tube makes them easy to hit.
  // Names appear only when a thread is pointed at, so it must not be fiddly.
  const hitGeometry = useMemo(
    () => (hitCurve ? new TubeGeometry(hitCurve, 40, 0.11, 5, false) : null),
    [hitCurve],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => hitGeometry?.dispose(), [hitGeometry]);

  useFrame((_, delta) => {
    const intensity = material.uniforms.uIntensity;
    intensity.value = MathUtils.damp(intensity.value, level, 4, delta);
  });

  return (
    <>
      <mesh geometry={geometry} material={material} />
      {hitGeometry && (
        <mesh
          geometry={hitGeometry}
          visible={false}
          onPointerOver={(event) => {
            event.stopPropagation();
            onHover?.(true);
          }}
          onPointerOut={() => onHover?.(false)}
          onClick={(event) => {
            event.stopPropagation();
            if (event.delta <= CLICK_SLOP_PX) onSelect?.();
          }}
        />
      )}
    </>
  );
}

interface OrbProps {
  placed: PlacedNode;
  level: number;
  emphasised: boolean;
  onHover: (hovered: boolean) => void;
  onSelect: () => void;
}

function Orb({ placed, level, emphasised, onHover, onSelect }: OrbProps) {
  const core = useRef<Mesh>(null);
  const halo = useRef<Sprite>(null);
  const ring = useRef<Mesh>(null);
  const crossing = useRef<Mesh>(null);
  const brightness = useRef(0);

  const isTwig = placed.branch.attachToNodeId !== null;
  const size = placed.isHead ? 0.06 : isTwig ? 0.034 : 0.044;
  const phase = useMemo(
    () =>
      [...placed.node.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6.28,
    [placed.node.id],
  );
  const colors = useMemo(() => {
    const base = new Color(placed.branch.color);
    return { halo: base, core: base.clone().lerp(WHITE, 0.55) };
  }, [placed.branch.color]);

  useFrame((state, delta) => {
    if (!core.current || !halo.current) return;
    // The head of a branch is its live edge, so it beats harder than the past.
    const pulse =
      1 +
      (placed.isHead ? 0.16 : 0.05) *
        Math.sin(state.clock.elapsedTime * (placed.isHead ? 2.2 : 1.3) + phase);
    brightness.current = MathUtils.damp(
      brightness.current,
      Math.min(level, 1.2) * (emphasised ? 1.5 : 1),
      5,
      delta,
    );
    const scale = MathUtils.damp(
      core.current.scale.x,
      (emphasised ? 1.45 : 1) * pulse,
      10,
      delta,
    );
    core.current.scale.setScalar(scale);
    (core.current.material as MeshBasicMaterial).color
      .copy(colors.core)
      .multiplyScalar(1.7 * brightness.current);
    halo.current.scale.setScalar(
      size * (placed.isHead ? 10 : 7.5) * pulse * (emphasised ? 1.3 : 1),
    );
    halo.current.material.opacity = Math.min(
      1,
      (placed.isHead ? 0.8 : 0.55) * brightness.current,
    );
    if (ring.current) {
      (ring.current.material as MeshBasicMaterial).opacity =
        0.75 * Math.min(brightness.current, 1);
    }
    if (crossing.current) {
      (crossing.current.material as MeshBasicMaterial).opacity =
        0.9 * Math.min(brightness.current, 1);
    }
  });

  return (
    <group position={placed.position}>
      <mesh
        visible={false}
        onPointerOver={(event) => {
          event.stopPropagation();
          onHover(true);
        }}
        onPointerOut={() => onHover(false)}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          if (event.delta <= CLICK_SLOP_PX) onSelect();
        }}
      >
        <sphereGeometry args={[isTwig ? 0.1 : 0.14, 10, 10]} />
      </mesh>
      <mesh ref={core}>
        <sphereGeometry args={[size, 20, 20]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      <sprite ref={halo}>
        <spriteMaterial
          map={glowTexture()}
          color={colors.halo}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          transparent
          opacity={0}
        />
      </sprite>
      {placed.isMerge && (
        // A ring marks a node that another branch flows into.
        <Billboard>
          <mesh ref={ring}>
            <ringGeometry args={[size * 2.1, size * 2.4, 48]} />
            <meshBasicMaterial
              color={colors.core}
              side={DoubleSide}
              toneMapped={false}
              transparent
              opacity={0}
            />
          </mesh>
        </Billboard>
      )}
      {placed.crossesTo && (
        // A wider ring in another realm's colour: this node links to a
        // storyline that lives there, which this tree has no thread for.
        <Billboard>
          <mesh ref={crossing}>
            <ringGeometry args={[size * 3.1, size * 3.45, 48]} />
            <meshBasicMaterial
              color={REALMS[placed.crossesTo].color}
              side={DoubleSide}
              toneMapped={false}
              transparent
              opacity={0}
            />
          </mesh>
        </Billboard>
      )}
    </group>
  );
}

function BranchThread({
  placed,
  level,
  onHover,
  onSelect,
}: {
  placed: PlacedBranch;
  level: number;
  onHover: (hovered: boolean) => void;
  onSelect: () => void;
}) {
  // Only the part beyond the trunk is clickable: inside it the threads overlap.
  const hitCurve = useMemo(
    () =>
      new CatmullRomCurve3(
        Array.from({ length: 13 }, (_, i) =>
          placed.curve.getPointAt(MathUtils.lerp(placed.uStart, 1, i / 12)),
        ),
      ),
    [placed],
  );
  const seed = useMemo(
    () => [...placed.branch.slug].reduce((sum, char) => sum + char.charCodeAt(0), 0),
    [placed.branch.slug],
  );

  return (
    <Thread
      curve={placed.curve}
      radius={placed.radius}
      tipScale={placed.parentSlug ? 0.4 : 0.3}
      color={placed.branch.color}
      seed={seed}
      direction={-1}
      tipFade
      level={level}
      segments={placed.parentSlug ? 56 : 120}
      hitCurve={hitCurve}
      onHover={onHover}
      onSelect={onSelect}
    />
  );
}

interface WorldTreeProps {
  layout: TreeLayout;
  focus: Focus;
  light: Lighting;
  hover: Hover;
  /** Whether the decorative motes of light drift around the crown. */
  sparkles: boolean;
  onHover: (kind: NonNullable<Hover>['kind'], key: string, hovered: boolean) => void;
  onNavigate: (href: string) => void;
  /** Receives the group that sways, so labels can follow it. */
  groupRef: RefObject<Group | null>;
}

export function WorldTree({
  layout,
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

  useFrame((state, delta) => {
    threadClock.value = state.clock.elapsedTime;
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

  const isHovered = (kind: NonNullable<Hover>['kind'], key: string) =>
    hover?.kind === kind && hover.key === key;
  const branchLevel = (slug: string) => light.branch.get(slug) ?? 1;
  const ambient = focus.kind === 'tree' ? 1 : 0.4;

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
      {sparkles && (
        <Sparkles
          count={90}
          scale={[9, 5.5, 7]}
          position={[0, 3.1, 0]}
          size={2.4}
          speed={0.25}
          opacity={0.5 * ambient}
          color="#ffe6b0"
        />
      )}

      {layout.filaments.map((curve, i) => (
        <Thread
          key={i}
          curve={curve}
          radius={0.008}
          tipScale={0.2}
          color={GOLD}
          seed={i * 1.7}
          direction={-1}
          tipFade
          level={0.45 * ambient}
          segments={48}
        />
      ))}

      {layout.branches.map((placed) => {
        const slug = placed.branch.slug;
        return (
          <BranchThread
            key={slug}
            placed={placed}
            level={branchLevel(slug) * (isHovered('branch', slug) ? 1.5 : 1)}
            onHover={(hovered) => onHover('branch', slug, hovered)}
            onSelect={() => onNavigate(storylineHref(placed.branch, layout.personalId))}
          />
        );
      })}

      {layout.branches.flatMap((placed) =>
        placed.nodes.map((node) => (
          <Orb
            key={node.node.id}
            placed={node}
            level={branchLevel(placed.branch.slug)}
            emphasised={
              isHovered('node', node.node.id) ||
              (focus.kind === 'node' && focus.id === node.node.id)
            }
            onHover={(hovered) => onHover('node', node.node.id, hovered)}
            onSelect={() => onNavigate(entryHref(node.node.id, node.branch, layout.personalId))}
          />
        )),
      )}

      {layout.links.map((link, i) => (
        <Thread
          key={link.influence.id}
          curve={link.curve}
          radius={0.006}
          tipScale={1}
          color={link.color}
          seed={i * 2.3}
          direction={1}
          tipFade={false}
          level={
            Math.min(branchLevel(link.fromSlug), branchLevel(link.toSlug)) >= 0.5
              ? 0.85
              : 0.1
          }
          segments={56}
        />
      ))}

      {layout.roots.map((placed, i) => {
        const slug = placed.tag.slug;
        return (
          <Thread
            key={slug}
            curve={placed.curve}
            radius={0.018}
            tipScale={0.3}
            color={ROOT_COLOR}
            seed={i * 3.1}
            direction={1}
            tipFade={false}
            level={
              (light.root.get(slug) ?? ROOT_REST_LEVEL) *
              (isHovered('root', slug) ? 1.8 : 1)
            }
            segments={64}
            hitCurve={placed.curve}
            onHover={(hovered) => onHover('root', slug, hovered)}
            onSelect={() => onNavigate(tagHref(slug, layout.realm))}
          />
        );
      })}
    </group>
  );
}
