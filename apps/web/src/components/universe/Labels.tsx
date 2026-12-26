'use client';

import { useFrame } from '@react-three/fiber';
import { REALMS } from '@yggdrasil/shared';
import Link from 'next/link';
import {
  useCallback,
  useMemo,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { Vector3, type Group } from 'three';
import { formatDay } from '@/lib/format';
import { entryHref, storylineHref, tagHref, treeHref } from '@/lib/links';
import {
  ROOT_REST_LEVEL,
  showsBranchLabel,
  showsNodeLabels,
  type Focus,
  type Hover,
  type Lighting,
  type PlacedCrossLink,
  type PlacedFarNode,
  type PlacedNode,
  type TreeLayout,
} from '@yggdrasil/tree';

/**
 * Labels are ordinary DOM links laid over the canvas, so they are crisp,
 * selectable and reachable by keyboard. Each registers the 3D point it is
 * pinned to; the projector moves it there every frame.
 */
export type LabelRegistry = Map<string, { element: HTMLElement; position: Vector3 }>;

const projected = new Vector3();

/** Runs inside the canvas: pins every registered label to its point on screen. */
export function LabelProjector({
  registry,
  tree,
}: {
  registry: LabelRegistry;
  tree: RefObject<Group | null>;
}) {
  // What each label was last given, so that one which has not moved costs
  // nothing: no string built for it, and no style for the browser to parse.
  const written = useMemo(() => new WeakMap<HTMLElement, string>(), []);

  useFrame(({ camera, size }) => {
    for (const { element, position } of registry.values()) {
      projected.copy(position);
      // The tree sways as a group, and its labels sway with it.
      if (tree.current) projected.applyMatrix4(tree.current.matrixWorld);
      projected.project(camera);
      const behindCamera = projected.z > 1;
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (-projected.y * 0.5 + 0.5) * size.height;
      const place = behindCamera ? 'hidden' : `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      if (written.get(element) === place) continue;
      written.set(element, place);
      if (behindCamera) {
        element.style.visibility = 'hidden';
      } else {
        element.style.transform = place;
        element.style.visibility = 'visible';
      }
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

/** How many links that leave the tree one caption spells out. */
const CAPTION_LINKS = 2;

function NodeCaption({ placed, links }: { placed: PlacedNode; links: PlacedCrossLink[] }) {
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
      {/* Says where each thread that leaves the tree from here leads. */}
      {links.slice(0, CAPTION_LINKS).map(({ link, far }) => (
        <span
          key={link.id}
          className="node-label__crossing node-label__crossing--thread"
          style={{ '--realm': REALMS[far.realm].color } as CSSProperties}
        >
          {link.direction === 'out' ? 'Went on to shape' : 'Shaped by'} “{far.node.headline}” ·{' '}
          {REALMS[far.realm].name}
        </span>
      ))}
      {placed.crossesTo && links.length === 0 && (
        // Says what the ring around the node means, where no thread does.
        <span
          className="node-label__crossing"
          style={{ '--realm': REALMS[placed.crossesTo].color } as CSSProperties}
        >
          Linked to {REALMS[placed.crossesTo].name}
        </span>
      )}
    </div>
  );
}

/**
 * An event on a neighbouring realm's tree. It is a link, so the keyboard can
 * reach it, and it waits out of sight until the event is pointed at or it
 * takes the focus. The pointer opens the event by its orb, not by this.
 */
function FarCaption({ far, shown }: { far: PlacedFarNode; shown: boolean }) {
  const why = far.links.find((link) => link.summary)?.summary;
  return (
    <Link
      href={entryHref(far.node.id, far.branch)}
      // Toward the middle of the view, since the neighbours stand at its edges.
      className={`node-label node-label--${far.position.x > 0 ? 'left' : 'right'} far-label`}
      data-hidden={!shown || undefined}
      style={
        { '--branch': far.branch.color, '--realm': REALMS[far.realm].color } as CSSProperties
      }
    >
      <span className="node-label__date">{formatDay(far.node.occurredOn)}</span>
      <span className="node-label__headline">{far.node.headline}</span>
      <span className="far-label__where">
        {far.branch.title} · {REALMS[far.realm].name}
      </span>
      {why && <span className="far-label__why">{why}</span>}
    </Link>
  );
}

interface LabelsProps {
  layout: TreeLayout;
  focus: Focus;
  light: Lighting;
  hover: Hover;
  /** While the tree is replayed: the entries that happened on the day in view. */
  arrived?: ReadonlySet<string>;
  registry: LabelRegistry;
}

export function Labels({ layout, focus, light, hover, arrived, registry }: LabelsProps) {
  const hoveredNode =
    hover?.kind === 'node' ? layout.nodeById.get(hover.key) : undefined;
  // Pointing at a storyline's thread or at one of its nodes names the storyline.
  const hoveredSlug = hover?.kind === 'branch' ? hover.key : hoveredNode?.branch.slug;
  const captioned = layout.branches.filter((placed) =>
    showsNodeLabels(placed, focus, light),
  );
  const hoveredIsCaptioned =
    hoveredNode !== undefined &&
    captioned.some((placed) => placed.branch.slug === hoveredNode.branch.slug);
  // A replay names the storylines something has just happened in, as pointing
  // at them would: the bar says what happened, this says where.
  const stirring = new Set(
    arrived && focus.kind === 'tree'
      ? [...arrived].flatMap((id) => layout.nodeById.get(id)?.branch.slug ?? [])
      : [],
  );
  const linksOf = (placed: PlacedNode) =>
    layout.crossLinks.filter((cross) => cross.near === placed);
  const hoveredFar = hover?.kind === 'far' ? layout.farById.get(hover.key) : undefined;

  return (
    <div className="label-layer">
      {layout.branches
        .filter(
          (placed) =>
            showsBranchLabel(placed, focus, light, hoveredSlug) ||
            stirring.has(placed.branch.slug),
        )
        .map((placed) => {
          const { slug, title, color, nodeCount } = placed.branch;
          const hovered = hoveredSlug === slug || stirring.has(slug);
          return (
            <Anchor
              key={`branch:${slug}`}
              id={`branch:${slug}`}
              position={placed.labelAt}
              registry={registry}
            >
              <Link
                href={storylineHref(placed.branch, layout.personal)}
                className="branch-label"
                // A name waits until its thread is pointed at. It stays in the page
                // so the keyboard can reach it; focus reveals it.
                data-hidden={!hovered || undefined}
                data-faint={(focus.kind === 'branch' && !hovered) || undefined}
                style={{ '--branch': color } as CSSProperties}
              >
                {title}
                {/* How many it has today, which is not how many it had on a day being replayed. */}
                {!arrived && (
                  <span>
                    {nodeCount} {nodeCount === 1 ? 'entry' : 'entries'}
                  </span>
                )}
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
            <NodeCaption placed={node} links={linksOf(node)} />
          </Anchor>
        ))}
      {hoveredNode && !hoveredIsCaptioned && (
        <Anchor id="hovered-node" position={hoveredNode.position} registry={registry}>
          <NodeCaption placed={hoveredNode} links={linksOf(hoveredNode)} />
        </Anchor>
      )}

      {layout.neighbours.map((neighbour) => {
        const hovered =
          (hover?.kind === 'realm' && hover.key === neighbour.realm) ||
          hoveredFar?.realm === neighbour.realm;
        const { linkCount } = neighbour;
        return (
          <Anchor
            key={`realm:${neighbour.realm}`}
            id={`realm:${neighbour.realm}`}
            position={neighbour.labelAt}
            registry={registry}
          >
            <Link
              href={treeHref(neighbour.realm)}
              className={`realm-label realm-label--${neighbour.labelSide}`}
              // Unlike a storyline's name it does not wait to be pointed at:
              // nothing else says what the small tree is. Once something is
              // open it steps back like the rest.
              data-hidden={(focus.kind !== 'tree' && !hovered) || undefined}
              data-active={hovered || undefined}
              style={{ '--realm': neighbour.color } as CSSProperties}
            >
              {REALMS[neighbour.realm].name}
              <span>
                {linkCount} {linkCount === 1 ? 'link' : 'links'} from here
              </span>
            </Link>
          </Anchor>
        );
      })}
      {[...layout.farById.values()].map((far) => (
        <Anchor
          key={`far:${far.node.id}`}
          id={`far:${far.node.id}`}
          position={far.position}
          registry={registry}
        >
          <FarCaption far={far} shown={far === hoveredFar} />
        </Anchor>
      ))}

      {focus.kind !== 'node' &&
        layout.roots.map((placed) => {
          const slug = placed.tag.slug;
          const level = light.root.get(slug) ?? ROOT_REST_LEVEL;
          const hovered = hover?.kind === 'root' && hover.key === slug;
          // The tag being viewed keeps its name; the others wait to be pointed at.
          const lit = level > 1;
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
                href={tagHref(slug, layout.realm)}
                className={`tag-label tag-label--${side}`}
                data-hidden={(!hovered && !lit) || undefined}
                data-state={
                  lit || hovered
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
