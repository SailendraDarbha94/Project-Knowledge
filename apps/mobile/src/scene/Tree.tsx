import { useFrame } from '@react-three/fiber';
import { REALMS } from '@yggdrasil/shared';
import {
  createThreadMaterial,
  glowTexture,
  ROOT_REST_LEVEL,
  taperedTube,
  threadClock,
  type Focus,
  type Lighting,
  type PlacedBranch,
  type PlacedNode,
  type TreeLayout,
} from '@yggdrasil/tree';
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  MathUtils,
  type Curve,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  type Sprite,
  type Vector3,
} from 'three';
import { createGlowMaterial } from './glow';

/**
 * The tree, drawn the way the website draws it (`WorldTree.tsx` there): the
 * same curves, the same thread material, the same pulse on the newest node.
 * What differs is what a phone lacks. Nothing can be pointed at without
 * touching it, so there is no hover; touches are matched to threads by
 * `picking.ts` instead of by invisible shapes in the scene; and the glow is
 * made per thread (`glow.ts`) instead of by a pass over the whole picture.
 */

const GOLD = '#ffcf7a';
const ROOT_COLOR = '#d9a653';
const WHITE = new Color('#ffffff');

interface ThreadProps {
  curve: Curve<Vector3>;
  radius: number;
  tipScale: number;
  color: string;
  seed: number;
  direction: 1 | -1;
  tipFade: boolean;
  level: number;
  segments: number;
  /** How wide the light around the thread is, in thread widths. 0 for none. */
  glow?: number;
  /**
   * Where along the curve the light starts, as arc length 0–1. The threads
   * leave the trunk as one bundle; a dozen lights laid over each other there
   * would burn the trunk out to white.
   */
  glowFrom?: number;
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
  segments,
  glow = 0,
  glowFrom = 0,
}: ThreadProps) {
  const geometry = useMemo(
    () => taperedTube(curve, segments, radius, tipScale),
    [curve, segments, radius, tipScale],
  );
  const material = useMemo(
    () => createThreadMaterial({ color, seed, direction, tipFade }),
    [color, seed, direction, tipFade],
  );
  // The light needs fewer sides than the thread: it has no edge to keep sharp.
  const glowGeometry = useMemo(() => {
    if (glow <= 0) return null;
    const lit = new CatmullRomCurve3(
      Array.from({ length: 17 }, (_, i) => curve.getPointAt(MathUtils.lerp(glowFrom, 1, i / 16))),
    );
    return taperedTube(lit, Math.ceil(segments / 2), radius * glow, Math.max(tipScale, 0.5), 8);
  }, [curve, segments, radius, tipScale, glow, glowFrom]);
  const glowMaterial = useMemo(
    () => (glow > 0 ? createGlowMaterial({ color, tipFade }) : null),
    [color, tipFade, glow],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => glowGeometry?.dispose(), [glowGeometry]);
  useEffect(() => () => glowMaterial?.dispose(), [glowMaterial]);

  useFrame((_, delta) => {
    const intensity = material.uniforms.uIntensity;
    intensity.value = MathUtils.damp(intensity.value, level, 4, delta);
    // A dimmed thread gives off next to no light: its glow falls away faster than it does.
    if (glowMaterial) {
      glowMaterial.uniforms.uIntensity.value = 0.3 * intensity.value * Math.min(intensity.value, 1);
    }
  });

  return (
    <>
      <mesh geometry={geometry} material={material} />
      {glowGeometry && glowMaterial && (
        <mesh geometry={glowGeometry} material={glowMaterial} renderOrder={1} />
      )}
    </>
  );
}

/** Keeps its children turned to face the camera. */
function Facing({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  // The tree it stands on only ever turns a few degrees, so matching the
  // camera's own turn is close enough.
  useFrame(({ camera }) => group.current?.quaternion.copy(camera.quaternion));
  return <group ref={group}>{children}</group>;
}

function Orb({
  placed,
  level,
  emphasised,
}: {
  placed: PlacedNode;
  level: number;
  emphasised: boolean;
}) {
  const core = useRef<Mesh>(null);
  const halo = useRef<Sprite>(null);
  const ring = useRef<Mesh>(null);
  const crossing = useRef<Mesh>(null);
  const brightness = useRef(0);

  const isTwig = placed.branch.attachToNodeId !== null;
  const size = placed.isHead ? 0.06 : isTwig ? 0.034 : 0.044;
  const phase = useMemo(
    () => [...placed.node.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6.28,
    [placed.node.id],
  );
  const tint = useMemo(() => {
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
    const scale = MathUtils.damp(core.current.scale.x, (emphasised ? 1.45 : 1) * pulse, 10, delta);
    core.current.scale.setScalar(scale);
    (core.current.material as MeshBasicMaterial).color
      .copy(tint.core)
      .multiplyScalar(1.7 * brightness.current);
    halo.current.scale.setScalar(size * (placed.isHead ? 10 : 7.5) * pulse * (emphasised ? 1.3 : 1));
    halo.current.material.opacity = Math.min(1, (placed.isHead ? 0.8 : 0.55) * brightness.current);
    if (ring.current) {
      (ring.current.material as MeshBasicMaterial).opacity = 0.75 * Math.min(brightness.current, 1);
    }
    if (crossing.current) {
      (crossing.current.material as MeshBasicMaterial).opacity =
        0.9 * Math.min(brightness.current, 1);
    }
  });

  return (
    <group position={placed.position}>
      <mesh ref={core}>
        <sphereGeometry args={[size, 14, 14]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      <sprite ref={halo}>
        <spriteMaterial
          map={glowTexture()}
          color={tint.halo}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          transparent
          opacity={0}
        />
      </sprite>
      {placed.isMerge && (
        // A ring marks a node that another branch flows into.
        <Facing>
          <mesh ref={ring}>
            <ringGeometry args={[size * 2.1, size * 2.4, 40]} />
            <meshBasicMaterial
              color={tint.core}
              side={DoubleSide}
              toneMapped={false}
              transparent
              opacity={0}
            />
          </mesh>
        </Facing>
      )}
      {placed.crossesTo && (
        // A wider ring in another realm's colour: this node links to a
        // storyline that lives there, which this tree has no thread for.
        <Facing>
          <mesh ref={crossing}>
            <ringGeometry args={[size * 3.1, size * 3.45, 40]} />
            <meshBasicMaterial
              color={REALMS[placed.crossesTo].color}
              side={DoubleSide}
              toneMapped={false}
              transparent
              opacity={0}
            />
          </mesh>
        </Facing>
      )}
    </group>
  );
}

function BranchThread({ placed, level }: { placed: PlacedBranch; level: number }) {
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
      segments={placed.parentSlug ? 48 : 96}
      glow={3.8}
      glowFrom={placed.uStart}
    />
  );
}

export function Tree({
  layout,
  focus,
  light,
  reducedMotion,
  groupRef,
}: {
  layout: TreeLayout;
  focus: Focus;
  light: Lighting;
  reducedMotion: boolean;
  /** Receives the group that sways, so names and touches can follow it. */
  groupRef: RefObject<Group | null>;
}) {
  const sway = useRef(0);
  const baseColor = useMemo(() => new Color(3, 2.3, 1.3), []);

  useFrame((state, delta) => {
    threadClock.value = state.clock.elapsedTime;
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
        <sphereGeometry args={[0.07, 16, 16]} />
        <meshBasicMaterial color={baseColor} toneMapped={false} />
      </mesh>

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
          segments={40}
        />
      ))}

      {layout.branches.map((placed) => (
        <BranchThread
          key={placed.branch.slug}
          placed={placed}
          level={branchLevel(placed.branch.slug)}
        />
      ))}

      {layout.branches.flatMap((placed) =>
        placed.nodes.map((node) => (
          <Orb
            key={node.node.id}
            placed={node}
            level={branchLevel(placed.branch.slug)}
            emphasised={focus.kind === 'node' && focus.id === node.node.id}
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
            Math.min(branchLevel(link.fromSlug), branchLevel(link.toSlug)) >= 0.5 ? 0.85 : 0.1
          }
          segments={48}
        />
      ))}

      {layout.roots.map((placed, i) => (
        <Thread
          key={placed.tag.slug}
          curve={placed.curve}
          radius={0.018}
          tipScale={0.3}
          color={ROOT_COLOR}
          seed={i * 3.1}
          direction={1}
          tipFade={false}
          level={light.root.get(placed.tag.slug) ?? ROOT_REST_LEVEL}
          segments={56}
          glow={3.5}
          glowFrom={0.2}
        />
      ))}
    </group>
  );
}
