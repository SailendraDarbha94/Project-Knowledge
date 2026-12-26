import { Group, type IUniform } from 'three';
import type { Focus } from './focus.js';
import type { PlacedNode, TreeLayout } from './layout.js';
import { ROOT_REST_LEVEL, type Hover, type Lighting } from './lighting.js';
import { Orbs } from './orbs.js';
import type { Growth } from './replay.js';
import { Threads, type ThreadSpec } from './threads.js';

export const GOLD = '#ffcf7a';
const ROOT_COLOR = '#d9a653';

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
    ...layout.links.map((link, i): LitThread => ({
      key: `link:${link.influence.id}`,
      curve: link.curve,
      radius: 0.006,
      tipScale: 1,
      color: link.color,
      seed: i * 2.3,
      direction: 1,
      tipFade: false,
      segments: segments.link,
      level: (view) =>
        Math.min(branchLevel(view, link.fromSlug), branchLevel(view, link.toSlug)) >= 0.5
          ? 0.85
          : 0.1,
      reach: (growth) => (growth.links.has(link.influence.id) ? 1 : 0),
    })),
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
      this.lit = threadsOf(layout, this.detail);
      this.nodes = layout.branches.flatMap((placed) => placed.nodes);
      this.threads.set(this.lit);
      this.orbs.set(this.nodes);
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
          growth?.arrived.has(node.id) === true,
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
