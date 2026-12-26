/**
 * Replaying a tree: what of it there was on a given day.
 *
 * A tree is laid out once, as it stands today, and a replay moves nothing on
 * it. It only decides what shows. An entry shows from the day it happened and
 * a thread from the day its storyline began; a link needs both its ends, and
 * a root needs one storyline that carries its tag. The small trees of the
 * neighbouring realms are there for the links that lead to them, so each
 * shows from its first link. So a reader who drags the day back and forth
 * sees every entry come and go in the one place it has, and the camera has no
 * reason to move.
 *
 * The days are not the calendar's. A tree can reach back a century and have
 * most of its entries in the last year, so a replay steps through the days on
 * which something happened, one at a time.
 */
import type { BranchSummary, NodeSummary, RealmSlug, TreeSnapshot } from '@yggdrasil/shared';
import type { Focus } from './focus.js';
import type { PlacedBranch, TreeLayout } from './layout.js';
import type { PlacedNeighbour } from './neighbours.js';

/** One step of a replay: a day on which something on the tree happened, and what. */
export interface ReplayDay {
  day: string;
  /** In the order the tree lists its storylines, the older entry of one first. */
  entries: { node: NodeSummary; branch: BranchSummary }[];
}

/** The days a tree can be replayed through, oldest first. */
export function replayDays(tree: Pick<TreeSnapshot, 'branches'>): ReplayDay[] {
  const days = new Map<string, ReplayDay['entries']>();
  for (const branch of tree.branches) {
    for (const node of [...branch.nodes].sort((a, b) => a.seq - b.seq)) {
      const entries = days.get(node.occurredOn) ?? [];
      entries.push({ node, branch });
      days.set(node.occurredOn, entries);
    }
  }
  return [...days]
    .map(([day, entries]) => ({ day, entries }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}

/**
 * The day a storyline began. A tree carries only a storyline's newest
 * entries, so one with a long past says when it started; one that does not
 * began with the oldest entry it shows.
 */
export function startOf(branch: Pick<BranchSummary, 'nodes' | 'startedOn'>): string {
  const oldest = branch.nodes.reduce<string | null>(
    (first, node) => (first === null || node.occurredOn < first ? node.occurredOn : first),
    null,
  );
  if (oldest === null) return branch.startedOn ?? '';
  return branch.startedOn && branch.startedOn < oldest ? branch.startedOn : oldest;
}

/**
 * Whether what a reader has open was on the tree by `day`. What the tree does
 * not draw, such as an entry too old for it, counts as there: the tree cannot
 * say otherwise.
 */
export function wasThere(tree: Pick<TreeSnapshot, 'branches'>, focus: Focus, day: string): boolean {
  if (focus.kind === 'tree') return true;
  if (focus.kind === 'tag') {
    const carrying = tree.branches.filter((branch) => branch.tags.includes(focus.slug));
    return carrying.length === 0 || carrying.some((branch) => startOf(branch) <= day);
  }
  if (focus.kind === 'node') {
    for (const branch of tree.branches) {
      const node = branch.nodes.find((candidate) => candidate.id === focus.id);
      if (node) return node.occurredOn <= day;
    }
    if (!focus.slug) return true;
  }
  const branch = tree.branches.find((candidate) => candidate.slug === focus.slug);
  return !branch || startOf(branch) <= day;
}

/** What of a tree shows on one day of its replay. */
export interface Growth {
  day: string;
  /** Ids of the entries that had happened. */
  nodes: ReadonlySet<string>;
  /** Ids of the entries that happened on the day itself. */
  arrived: ReadonlySet<string>;
  /**
   * How much of each storyline's thread there is, as arc length 0–1, by slug.
   * A storyline that had not begun is left out.
   */
  branches: ReadonlyMap<string, number>;
  /** Slugs of the tags that have a root. */
  roots: ReadonlySet<string>;
  /** Ids of the links between entries. */
  links: ReadonlySet<string>;
  /** Ids of the links that run out to a neighbouring realm's tree. */
  crossLinks: ReadonlySet<string>;
  /** Ids of the events over there that one of those links ends on. */
  far: ReadonlySet<string>;
  /** Slugs of the storylines those events belong to: the strands of the small trees. */
  strands: ReadonlySet<string>;
  /** The neighbouring realms whose tree has a strand. */
  realms: ReadonlySet<RealmSlug>;
}

/**
 * A thread with no entry on it yet still leaves the trunk by this much of its
 * length. With `TIP`, that is short of where its first entry will be.
 */
const STUB = 0.02;
/** How far past its newest entry a growing thread reaches. */
const TIP = 0.02;

/**
 * How much of a thread there is, given which entries have happened. `carries`
 * is how far along it the furthest thread that merged into it hangs.
 *
 * Where the newest entry sits nearest the trunk, a thread's far end is its
 * past, so it is whole from its first day. A thread that grows outward ends
 * just past the newest entry it has. A merged thread hangs whole from the
 * entry it fed.
 */
function reachOf(placed: PlacedBranch, happened: ReadonlySet<string>, carries: number): number {
  const { nodes } = placed;
  const outward = nodes.length > 1 && nodes[0].u > nodes[nodes.length - 1].u;
  if (placed.parentSlug || !outward) return 1;
  const there = nodes.filter((node) => happened.has(node.node.id));
  if (there.length === nodes.length) return 1;
  return Math.min(1, Math.max(placed.uStart + STUB, carries, ...there.map((node) => node.u)) + TIP);
}

export function growthOn(layout: TreeLayout, day: string): Growth {
  const nodes = new Set<string>();
  const arrived = new Set<string>();
  for (const placed of layout.nodeById.values()) {
    if (placed.node.occurredOn > day) continue;
    nodes.add(placed.node.id);
    if (placed.node.occurredOn === day) arrived.add(placed.node.id);
  }

  // A thread is there to carry what hangs from it: a storyline that merged
  // into another may be the older of the two. Merged threads are laid out
  // after what they hang from, so they are met first going backwards.
  const branches = new Map<string, number>();
  const carries = new Map<string, number>();
  for (const placed of [...layout.branches].reverse()) {
    const { slug, attachToNodeId } = placed.branch;
    const carried = carries.get(slug);
    if (carried === undefined && startOf(placed.branch) > day) continue;
    branches.set(slug, reachOf(placed, nodes, carried ?? 0));
    const at = attachToNodeId ? layout.nodeById.get(attachToNodeId) : undefined;
    if (placed.parentSlug && at) {
      carries.set(placed.parentSlug, Math.max(carries.get(placed.parentSlug) ?? 0, at.u));
    }
  }

  // A tag none of the tree's storylines carries is one the tree was given to
  // stand on, so it is always there.
  const roots = new Set<string>();
  for (const { tag } of layout.roots) {
    const carrying = layout.branches.filter((placed) => placed.branch.tags.includes(tag.slug));
    if (carrying.length === 0 || carrying.some((placed) => branches.has(placed.branch.slug))) {
      roots.add(tag.slug);
    }
  }

  const links = new Set(
    layout.links
      .filter(({ influence }) => nodes.has(influence.fromNodeId) && nodes.has(influence.toNodeId))
      .map(({ influence }) => influence.id),
  );

  // A neighbouring tree is drawn for the links that lead to it and carries
  // nothing else, so an event over there shows with its first link, and its
  // strand and its tree with their first event.
  const crossing = layout.crossLinks.filter(
    ({ near, far }) => nodes.has(near.node.id) && far.node.occurredOn <= day,
  );
  return {
    day,
    nodes,
    arrived,
    branches,
    roots,
    links,
    crossLinks: new Set(crossing.map(({ link }) => link.id)),
    far: new Set(crossing.map(({ far }) => far.node.id)),
    strands: new Set(crossing.map(({ far }) => far.branch.slug)),
    realms: new Set(crossing.map(({ far }) => far.realm)),
  };
}

/**
 * The tree as it shows on a day of its replay, for what names things and
 * answers touches: everything stands where it does on the whole tree, and
 * what had not happened is left out. A storyline is named at the end of what
 * there is of its thread.
 *
 * Not for drawing: the tree is drawn whole and told what to show (`TreeView`),
 * so that nothing is built again from one day to the next.
 */
export function grownTree(layout: TreeLayout, growth: Growth): TreeLayout {
  const branches = layout.branches.flatMap((placed): PlacedBranch[] => {
    const reach = growth.branches.get(placed.branch.slug);
    if (reach === undefined) return [];
    return [
      {
        ...placed,
        reach,
        nodes: placed.nodes.filter((node) => growth.nodes.has(node.node.id)),
        labelAt:
          reach < 1
            ? placed.curve
                .getPointAt(reach)
                .addScaledVector(placed.curve.getTangentAt(reach), placed.labelAt.distanceTo(placed.tip))
            : placed.labelAt,
      },
    ];
  });
  const roots = layout.roots.filter((root) => growth.roots.has(root.tag.slug));
  const crossLinks = layout.crossLinks.filter((cross) => growth.crossLinks.has(cross.link.id));
  const neighbours = layout.neighbours.flatMap((neighbour): PlacedNeighbour[] => {
    if (!growth.realms.has(neighbour.realm)) return [];
    return [
      {
        ...neighbour,
        branches: neighbour.branches
          .filter((placed) => growth.strands.has(placed.branch.slug))
          .map((placed) => ({
            ...placed,
            nodes: placed.nodes.filter((far) => growth.far.has(far.node.id)),
          })),
        linkCount: crossLinks.filter((cross) => cross.far.realm === neighbour.realm).length,
      },
    ];
  });
  return {
    ...layout,
    branches,
    roots,
    links: layout.links.filter((link) => growth.links.has(link.influence.id)),
    neighbours,
    crossLinks,
    farById: new Map([...layout.farById].filter(([id]) => growth.far.has(id))),
    nodeById: new Map(
      branches.flatMap((placed) => placed.nodes.map((node) => [node.node.id, node] as const)),
    ),
    branchBySlug: new Map(branches.map((placed) => [placed.branch.slug, placed])),
    rootBySlug: new Map(roots.map((root) => [root.tag.slug, root])),
  };
}

/** Where a replay is: which of its days shows, and whether it is moving on by itself. */
export interface Replay {
  index: number;
  playing: boolean;
}

export type ReplayAction =
  /** Start at the first day. `play` is false for a reader who asked for less motion. */
  | { type: 'open'; play: boolean }
  /** The reader chose a day. */
  | { type: 'seek'; index: number }
  | { type: 'play' }
  | { type: 'pause' }
  /** The time one day is shown for has passed. */
  | { type: 'tick' }
  | { type: 'close' };

/** What a replay of `days` days becomes. Null is no replay: the tree as it stands. */
export function replayStep(state: Replay | null, action: ReplayAction, days: number): Replay | null {
  const last = days - 1;
  // One day is nothing to step through.
  if (action.type === 'close' || last < 1) return null;
  if (action.type === 'open') return { index: 0, playing: action.play };
  if (!state) return null;
  switch (action.type) {
    case 'seek':
      return { index: Math.max(0, Math.min(last, Math.round(action.index))), playing: false };
    case 'play':
      // From the last day there is nothing to play but the whole of it again.
      return { index: state.index >= last ? 0 : state.index, playing: true };
    case 'pause':
      return state.playing ? { ...state, playing: false } : state;
    case 'tick': {
      if (!state.playing) return state;
      const index = Math.min(last, state.index + 1);
      return { index, playing: index < last };
    }
  }
}

/**
 * How long each day of a replay shows while it plays, in milliseconds. A small
 * tree takes its time over each entry; a full one is through in under half a
 * minute, with each thread still seen to grow.
 */
export function replayPace(days: number): number {
  return Math.max(260, Math.min(800, Math.round(24000 / Math.max(days, 1))));
}
