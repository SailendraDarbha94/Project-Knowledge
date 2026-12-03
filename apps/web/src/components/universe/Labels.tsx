'use client';

import { useFrame } from '@react-three/fiber';
import Link from 'next/link';
import {
  useCallback,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { Vector3, type Group } from 'three';
import { formatDay } from '@/lib/format';
import type { Focus } from './focus';
import type { PlacedNode, TreeLayout } from './layout';
import {
  ROOT_REST_LEVEL,
  showsBranchLabel,
  showsNodeLabels,
  type Hover,
  type Lighting,
} from './lighting';

/**
 * Labels are ordinary DOM links laid over the canvas, so they are crisp,
 * selectable and reachable by keyboard. Each registers the 3D point it is
 * pinned to; the projector moves it there every frame.
 */
export type LabelRegistry = Map<string, { element: HTMLElement; position: Vector3 }>;

const projected = new Vector3();

/** How often the size of a storyline's name is measured again, in frames. */
const MEASURE_EVERY = 90;
/** Room kept between two names, in pixels. */
const NAME_GAP = 2;

interface NameBox {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

/**
 * Runs inside the canvas: pins every registered label to its point on screen.
 *
 * The names of storylines are also kept off each other. Where two would
 * overlap, the one placed later steps above or below the earlier one. This is
 * done here, on screen, because only here are the real sizes and positions
 * known, at any zoom and any window width.
 */
export function LabelProjector({
  registry,
  tree,
}: {
  registry: LabelRegistry;
  tree: RefObject<Group | null>;
}) {
  const sizes = useRef(new WeakMap<HTMLElement, { halfWidth: number; halfHeight: number }>());
  const frame = useRef(0);
  const names = useRef<NameBox[]>([]);

  useFrame(({ camera, size }) => {
    // Measure first, before any writes, so the browser lays the page out once.
    const remeasure = frame.current++ % MEASURE_EVERY === 0;
    for (const [id, { element }] of registry) {
      if (!id.startsWith('branch:')) continue;
      if (!remeasure && sizes.current.has(element)) continue;
      const name = element.firstElementChild as HTMLElement | null;
      if (name && name.offsetWidth > 0) {
        sizes.current.set(element, {
          halfWidth: name.offsetWidth / 2,
          halfHeight: name.offsetHeight / 2,
        });
      }
    }

    names.current.length = 0;
    for (const [id, { element, position }] of registry) {
      projected.copy(position);
      // The tree sways as a group, and its labels sway with it.
      if (tree.current) projected.applyMatrix4(tree.current.matrixWorld);
      projected.project(camera);
      const behindCamera = projected.z > 1;
      const x = (projected.x * 0.5 + 0.5) * size.width;
      let y = (-projected.y * 0.5 + 0.5) * size.height;

      const box = id.startsWith('branch:') ? sizes.current.get(element) : undefined;
      if (box && !behindCamera) {
        // A step can land on another name, so look again a few times.
        for (let pass = 0; pass < 4; pass++) {
          const hit = names.current.find(
            (other) =>
              Math.abs(other.x - x) < other.halfWidth + box.halfWidth &&
              Math.abs(other.y - y) < other.halfHeight + box.halfHeight,
          );
          if (!hit) break;
          const clear = hit.halfHeight + box.halfHeight + NAME_GAP;
          y = y <= hit.y ? hit.y - clear : hit.y + clear;
        }
        names.current.push({ x, y, ...box });
      }

      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      element.style.visibility = behindCamera ? 'hidden' : 'visible';
    }
  });
  return null;
}

function Anchor({
  id,
  position,
  registry,
  children,
}: {
  id: string;
  position: Vector3;
  registry: LabelRegistry;
  children: ReactNode;
}) {
  const register = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      registry.set(id, { element, position });
      return () => {
        registry.delete(id);
      };
    },
    [id, position, registry],
  );
  return (
    <div ref={register} className="scene-anchor">
      {children}
    </div>
  );
}

function NodeCaption({ placed }: { placed: PlacedNode }) {
  return (
    <div
      className={`node-label node-label--${placed.age % 2 === 0 ? 'right' : 'left'}`}
      style={{ '--branch': placed.branch.color } as CSSProperties}
    >
      <span className="node-label__date">
        {placed.isHead ? 'Now · ' : ''}
        {formatDay(placed.node.occurredOn)}
      </span>
      <span className="node-label__headline">{placed.node.headline}</span>
    </div>
  );
}

interface LabelsProps {
  layout: TreeLayout;
  focus: Focus;
  light: Lighting;
  hover: Hover;
  registry: LabelRegistry;
}

export function Labels({ layout, focus, light, hover, registry }: LabelsProps) {
  const hoveredNode =
    hover?.kind === 'node' ? layout.nodeById.get(hover.key) : undefined;
  const captioned = layout.branches.filter((placed) =>
    showsNodeLabels(placed, focus, light),
  );
  const hoveredIsCaptioned =
    hoveredNode !== undefined &&
    captioned.some((placed) => placed.branch.slug === hoveredNode.branch.slug);

  return (
    <div className="label-layer">
      {layout.branches
        .filter((placed) => showsBranchLabel(placed, focus, light, hover))
        .map((placed) => {
          const { slug, title, color, nodeCount } = placed.branch;
          const hovered = hover?.kind === 'branch' && hover.key === slug;
          return (
            <Anchor
              key={`branch:${slug}`}
              id={`branch:${slug}`}
              position={placed.labelAt}
              registry={registry}
            >
              <Link
                href={`/b/${slug}`}
                className="branch-label"
                data-faint={(focus.kind === 'branch' && !hovered) || undefined}
                style={{ '--branch': color } as CSSProperties}
              >
                {title}
                <span>
                  {nodeCount} {nodeCount === 1 ? 'entry' : 'entries'}
                </span>
              </Link>
            </Anchor>
          );
        })}

      {captioned
        .flatMap((placed) => placed.nodes)
        .map((node) => (
          <Anchor
            key={`node:${node.node.id}`}
            id={`node:${node.node.id}`}
            position={node.position}
            registry={registry}
          >
            <NodeCaption placed={node} />
          </Anchor>
        ))}
      {hoveredNode && !hoveredIsCaptioned && (
        <Anchor id="hovered-node" position={hoveredNode.position} registry={registry}>
          <NodeCaption placed={hoveredNode} />
        </Anchor>
      )}

      {focus.kind !== 'node' &&
        layout.roots.map((placed) => {
          const slug = placed.tag.slug;
          const level = light.root.get(slug) ?? ROOT_REST_LEVEL;
          // Roots that run straight down carry their label underneath; the rest, beside the tip.
          const side =
            Math.abs(placed.tip.x) < 0.6 ? 'below' : placed.side < 0 ? 'left' : 'right';
          return (
            <Anchor
              key={`tag:${slug}`}
              id={`tag:${slug}`}
              position={placed.labelAt}
              registry={registry}
            >
              <Link
                href={`/t/${slug}`}
                className={`tag-label tag-label--${side}`}
                data-state={
                  level > 1 || (hover?.kind === 'root' && hover.key === slug)
                    ? 'active'
                    : level < 0.5
                      ? 'faint'
                      : 'normal'
                }
              >
                #{slug}
              </Link>
            </Anchor>
          );
        })}
    </div>
  );
}
