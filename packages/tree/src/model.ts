import { Group, type IUniform } from 'three';
import type { Focus } from './focus.js';
import type { PlacedNode, TreeLayout } from './layout.js';
import { ROOT_REST_LEVEL, type Hover, type Lighting } from './lighting.js';
import type { PlacedCrossLink, PlacedFarNode } from './neighbours.js';
import { farOrbOf, orbOf, Orbs } from './orbs.js';
import type { Growth } from './replay.js';
import { Threads, type ThreadSpec } from './threads.js';

export const GOLD = '#ffcf7a';
const ROOT_COLOR = '#d9a653';
/** How thick a thread between two realms is, and how wide its own light, in thread widths. */
const CROSS_RADIUS = 0.011;
const CROSS_LIGHT = 3.2;

/** How finely a tree is drawn. */
export interface TreeDetail {
  /** How many straight pieces each kind of curve is drawn with. */
  segments: { filament: number; branch: number; twig: number; link: number; root: number };
  /** Whether threads carry their own light, for a scene with no bloom pass to make them glow. */
  ownLight: boolean;
}

/** What the reader is looking at, and what that lights up. */
export interface TreeView {
  focus: Focus;
  light: Lighting;
  hover: Hover;
  /** What of the tree there was on the day being replayed. Left out, all of it shows. */
  growth?: Growth | null;
}

/** A thread, how brightly it should burn in a given view, and how much of it a replay shows. */
interface LitThread extends ThreadSpec {
  level: (view: TreeView) => number;
  /** As arc length 0–1; none of it before the day it has a reason to be there. */
  reach: (growth: Growth) => number;
}

/** How brightly the parts that carry no data burn: they step back once something is open. */
export function ambientLevel(focus: Focus): number {
  return focus.kind === 'tree' ? 1 : 0.4;
}

const hovers = ({ hover }: TreeView, kind: NonNullable<Hover>['kind'], key: string) =>
  hover?.kind === kind && hover.key === key;

const branchLevel = ({ light }: TreeView, slug: string) => light.branch.get(slug) ?? 1;

/** Whether a link that leaves the tree is lit: it is while the storyline it leaves from is. */
const crossLit = (view: TreeView, cross: PlacedCrossLink) =>
  branchLevel(view, cross.near.branch.slug) >= 0.5;

/** Whether the pointer is on either end of a link that leaves the tree, or on the tree it leads to. */
const crossHovered = (view: TreeView, { near, far }: PlacedCrossLink) =>
  hovers(view, 'node', near.node.id) ||
  hovers(view, 'far', far.node.id) ||
  hovers(view, 'realm', far.realm);

/** Whether any storyline that an event on a neighbouring tree is linked to is lit. */
const farLit = (view: TreeView, far: PlacedFarNode) =>
  far.nearSlugs.some((slug) => branchLevel(view, slug) >= 0.5);

/**
 * The threads of the neighbouring trees and the links that run out to them.
 * They are part of the same shape as the tree's own threads, so they cost no
 * draw call of their own.
 */
function threadsBeyond(layout: TreeLayout, { segments, ownLight }: TreeDetail): LitThread[] {
  return [
    ...layout.neighbours.flatMap((neighbour) => [
      ...neighbour.filaments.map((curve, i): LitThread => ({
        key: `far-filament:${neighbour.realm}:${i}`,
        curve,
        radius: 0.0075,
        tipScale: 0.3,
        color: neighbour.color,
        seed: i * 1.9,
        direction: -1,
        tipFade: true,
        segments: Math.ceil(segments.filament / 2),
        // Without it a small tree is a few hairlines where nothing makes them glow.
        light: ownLight ? { width: 3.4, from: 0.25 } : undefined,
        level: (view) =>
          0.85 *
          ambientLevel(view.focus) *
          (neighbour.branches.some((placed) => placed.nodes.some((far) => farLit(view, far)))
            ? 1
            : 0.3) *
          (hovers(view, 'realm', neighbour.realm) ? 1.6 : 1),
        reach: (growth) => (growth.realms.has(neighbour.realm) ? 1 : 0),
      })),
      ...neighbour.branches.map((placed): LitThread => ({
        key: `far-branch:${placed.branch.slug}`,
        curve: placed.curve,
        radius: 0.015,
        tipScale: 0.35,
        color: placed.branch.color,
        seed: [...placed.branch.slug].reduce((sum, char) => sum + char.charCodeAt(0), 0),
        direction: -1,
        tipFade: true,
        segments: segments.twig,
        light: ownLight ? { width: 3.6, from: placed.uStart } : undefined,
        level: (view) =>
          (placed.nodes.some((far) => farLit(view, far)) ? 0.95 : 0.14) *
          (hovers(view, 'realm', neighbour.realm) ||
          placed.nodes.some((far) => hovers(view, 'far', far.node.id))
            ? 1.5
            : 1),
        reach: (growth) => (growth.strands.has(placed.branch.slug) ? 1 : 0),
      })),
    ]),
    ...layout.crossLinks.map((cross, i): LitThread => ({
      key: `cross:${cross.link.id}`,
      curve: cross.curve,
      radius: CROSS_RADIUS,
      tipScale: 1,
      color: cross.colors[0],
      colorEnd: cross.colors[1],
      seed: i * 2.9,
      direction: 1,
      tipFade: false,
      segments: Math.round(segments.link * 1.5),
      light: ownLight ? { width: CROSS_LIGHT, from: 0 } : undefined,
      level: (view) => (crossLit(view, cross) ? 1 : 0.1) * (crossHovered(view, cross) ? 1.6 : 1),
      reach: (growth) => (growth.crossLinks.has(cross.link.id) ? 1 : 0),
    })),
  ];
}

function threadsOf(layout: TreeLayout, { segments, ownLight }: TreeDetail): LitThread[] {
  return [
    ...layout.filaments.map((curve, i): LitThread => ({
      key: `filament:${i}`,
      curve,
      radius: 0.008,
      tipScale: 0.2,
      color: GOLD,
      seed: i * 1.7,
      direction: -1,
      tipFade: true,
      segments: segments.filament,
      level: ({ focus }) => 0.45 * ambientLevel(focus),
      // The trunk was always there.
      reach: () => 1,
    })),
    ...layout.branches.map((placed): LitThread => {
      const { slug, color } = placed.branch;
      return {
        key: `branch:${slug}`,
        curve: placed.curve,
        radius: placed.radius,
        tipScale: placed.parentSlug ? 0.4 : 0.3,
        color,
        seed: [...slug].reduce((sum, char) => sum + char.charCodeAt(0), 0),
        direction: -1,
        tipFade: true,
        segments: placed.parentSlug ? segments.twig : segments.branch,
        light: ownLight ? { width: 3.8, from: placed.uStart } : undefined,
        level: (view) => branchLevel(view, slug) * (hovers(view, 'branch', slug) ? 1.5 : 1),
        reach: (growth) => growth.branches.get(slug) ?? 0,
      };
    }),
    ...layout.links.map((link, i): LitThread => {
      // A link between storylines of two realms, both on this tree, is drawn
      // like one that leaves it: wider, and turning from the colour of the
      // cause to the colour of what it shaped.
      const to = layout.branchBySlug.get(link.toSlug)?.branch;
      const from = layout.branchBySlug.get(link.fromSlug)?.branch;
      const betweenRealms = Boolean(from?.realm && to?.realm && from.realm !== to.realm);
      return {
        key: `link:${link.influence.id}`,
        curve: link.curve,
        radius: betweenRealms ? CROSS_RADIUS : 0.006,
        tipScale: 1,
        color: link.color,
        colorEnd: betweenRealms ? to?.color : undefined,
        seed: i * 2.3,
        direction: 1,
        tipFade: false,
        segments: segments.link,
        light: betweenRealms && ownLight ? { width: CROSS_LIGHT, from: 0 } : undefined,
        level: (view) =>
          Math.min(branchLevel(view, link.fromSlug), branchLevel(view, link.toSlug)) >= 0.5
            ? betweenRealms
              ? 1
              : 0.85
            : 0.1,
        reach: (growth) => (growth.links.has(link.influence.id) ? 1 : 0),
      };
    }),
    ...layout.roots.map(({ tag: { slug }, curve }, i): LitThread => ({
      key: `root:${slug}`,
      curve,
      radius: 0.018,
      tipScale: 0.3,
      color: ROOT_COLOR,
      seed: i * 3.1,
      direction: 1,
      tipFade: false,
      segments: segments.root,
      light: ownLight ? { width: 3.5, from: 0.2 } : undefined,
      level: (view) =>
        (view.light.root.get(slug) ?? ROOT_REST_LEVEL) * (hovers(view, 'root', slug) ? 1.8 : 1),
      reach: (growth) => (growth.roots.has(slug) ? 1 : 0),
    })),
  ];
}

/**
 * The threads and nodes of a tree, as things three.js can draw. However many
 * there are, they take a handful of draw calls: see `threads.ts` and
 * `orbs.ts`. The website and the app each put `group` in their scene, tell it
 * what the reader is looking at with `show`, and call `update` every frame.
 */
export class TreeModel {
  readonly group = new Group();
  private readonly clock: IUniform<number> = { value: 0 };
  private readonly threads = new Threads(this.clock);
  private readonly orbs = new Orbs(this.clock);
  private layout: TreeLayout | null = null;
  private lit: LitThread[] = [];
  private nodes: PlacedNode[] = [];
  /** The events on the neighbouring trees. Their orbs follow the tree's own. */
  private far: PlacedFarNode[] = [];
  /** The far events each node of the tree is linked to, by its id. */
  private linkedFar = new Map<string, string[]>();

  constructor(private readonly detail: TreeDetail) {
    this.group.add(this.threads.group, this.orbs.group);
  }

  /**
   * Brightens and dims everything toward how `view` lights it, on a new tree
   * if `layout` is one. While the tree is replayed, threads grow and draw
   * back and entries come and go, toward what there was on the day in view.
   */
  show(layout: TreeLayout, view: TreeView): void {
    if (layout !== this.layout) {
      this.layout = layout;
      this.lit = [...threadsOf(layout, this.detail), ...threadsBeyond(layout, this.detail)];
      this.nodes = layout.branches.flatMap((placed) => placed.nodes);
      this.far = [...layout.farById.values()];
      this.linkedFar = new Map();
      for (const { near, far } of layout.crossLinks) {
        this.linkedFar.set(near.node.id, [...(this.linkedFar.get(near.node.id) ?? []), far.node.id]);
      }
      this.threads.set(this.lit);
      this.orbs.set([...this.nodes.map(orbOf), ...this.far.map(farOrbOf)]);
    }
    const { focus, growth } = view;
    this.lit.forEach((thread, i) =>
      this.threads.aim(i, thread.level(view), growth ? thread.reach(growth) : 1),
    );
    this.nodes.forEach(({ node, branch }, i) => {
      if (growth && !growth.nodes.has(node.id)) return this.orbs.aim(i, 0, false);
      this.orbs.aim(
        i,
        branchLevel(view, branch.slug),
        hovers(view, 'node', node.id) ||
          (focus.kind === 'node' && focus.id === node.id) ||
          // What happened on the day in view stands out from what was there before.
          growth?.arrived.has(node.id) === true ||
          // Pointing at an event on a neighbouring tree singles out what it is linked to here.
          (this.linkedFar.get(node.id)?.some((id) => hovers(view, 'far', id)) ?? false),
      );
    });
    this.far.forEach((far, i) => {
      const index = this.nodes.length + i;
      if (growth && !growth.far.has(far.node.id)) return this.orbs.aim(index, 0, false);
      this.orbs.aim(
        index,
        farLit(view, far) ? 1 : 0.16,
        hovers(view, 'far', far.node.id) ||
          far.links.some((link) => hovers(view, 'node', link.nodeId)),
      );
    });
  }

  /** Call once a frame, with the scene's clock and the time since the last frame, in seconds. */
  update(time: number, delta: number): void {
    this.clock.value = time;
    this.threads.update(delta);
    this.orbs.update(delta);
  }

  dispose(): void {
    this.threads.dispose();
    this.orbs.dispose();
  }
}
