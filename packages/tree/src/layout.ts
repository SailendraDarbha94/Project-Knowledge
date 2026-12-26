/**
 * Turns a tree snapshot into 3D geometry. Pure and deterministic: the same
 * snapshot always grows the same tree, so a link to a node lands every visitor
 * in the same place.
 *
 * Reading the tree: all storylines rise from one point as a bundle of threads
 * (the trunk), then part ways. Seen from the front they fan out left to right;
 * each also swings toward or away from the viewer, so the crown and the roots
 * have depth and keep their shape when the tree is turned. Along each thread the head node (the present)
 * sits nearest the trunk and older nodes follow toward the tip, or the other
 * way round when the reader prefers threads that grow outward (`NodeOrder`).
 * Threads that merged into a storyline sprout from the node they fed, their
 * last node nearest it in either order. Roots are tags. A link into a realm
 * this tree does not show runs out to that realm's tree, which stands small
 * beside this one (`neighbours.ts`); the node it leaves from is marked.
 */
import {
  DEFAULT_NODE_ORDER,
  type BranchSummary,
  type Influence,
  type NodeOrder,
  type NodeSummary,
  type RealmSlug,
  type Tag,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import { Box3, CatmullRomCurve3, QuadraticBezierCurve3, Vector3 } from 'three';
import type { TreeRef } from './focus.js';
import {
  growNeighbours,
  type PlacedCrossLink,
  type PlacedFarNode,
  type PlacedNeighbour,
  type TreeShape,
} from './neighbours.js';

export interface PlacedNode {
  node: NodeSummary;
  branch: BranchSummary;
  position: Vector3;
  /** Arc-length position along the branch curve, 0–1. */
  u: number;
  /** 0 is the head; counts up into the past. */
  age: number;
  isHead: boolean;
  /** Another branch flows into this node. */
  isMerge: boolean;
  /** The realm this node links into, when that link leaves the tree. */
  crossesTo: RealmSlug | null;
}

export interface PlacedBranch {
  branch: BranchSummary;
  curve: CatmullRomCurve3;
  radius: number;
  /** Where the thread leaves the trunk (or its parent node), as arc length 0–1. */
  uStart: number;
  /**
   * How much of the curve the thread runs along, as arc length 0–1. All of
   * it, except on a tree that is being replayed (`replay.ts`), where a thread
   * may not have grown to its full length yet.
   */
  reach: number;
  nodes: PlacedNode[];
  tip: Vector3;
  /** Just past the tip, where the branch is named. */
  labelAt: Vector3;
  /** Slug of the storyline this one merged into, for twigs. */
  parentSlug: string | null;
  /** Encloses the visible thread and the twigs hanging off it. */
  bounds: Box3;
  /** Points along the visible thread and its twigs, for framing it in the camera. */
  outline: Vector3[];
  /** The camera angle around the trunk from which this thread is seen side-on. */
  sideOn: number;
}

export interface PlacedLink {
  influence: Influence;
  curve: QuadraticBezierCurve3;
  color: string;
  fromSlug: string;
  toSlug: string;
}

export interface PlacedRoot {
  tag: Tag;
  curve: CatmullRomCurve3;
  tip: Vector3;
  /** Just past the tip, where the tag is named. */
  labelAt: Vector3;
  /** -1 when the root runs left, 1 when it runs right. */
  side: number;
}

export interface TreeLayout {
  /** The realm this tree shows; null for the Now tree. */
  realm: RealmSlug | null;
  /** The personal tree this is; null for the public ones. */
  personal: TreeRef | null;
  branches: PlacedBranch[];
  links: PlacedLink[];
  roots: PlacedRoot[];
  /** Decorative strands that thicken the trunk and crown; they carry no data. */
  filaments: CatmullRomCurve3[];
  nodeById: Map<string, PlacedNode>;
  branchBySlug: Map<string, PlacedBranch>;
  rootBySlug: Map<string, PlacedRoot>;
  bounds: Box3;
  /** Points on every thread and root tip, for framing the whole tree. */
  outline: Vector3[];
  /** The trees of other realms that links from this one lead to, standing small beside it. */
  neighbours: PlacedNeighbour[];
  /** The threads that run out to them. */
  crossLinks: PlacedCrossLink[];
  /** The events at the far ends of those threads, by node id. */
  farById: Map<string, PlacedFarNode>;
}

export const UP = new Vector3(0, 1, 0);
export const TOWARD_VIEWER = new Vector3(0, 0, 1);
export const DEG = Math.PI / 180;
const MAX_FAN = 74 * DEG;
/** How far around the trunk a thread may swing out of the fan, toward or away from the viewer. */
const MAX_SWING = 55 * DEG;
/** Swinging barely moves a thread that stands upright, so those lean the same way instead. */
const SWING_LEAN = 0.3;
const GOLDEN = 0.618033988749895;
const TRUNK_RADIUS = 0.11;

/** Lengths a thread may take, as multiples of its natural length. */
const LENGTH_STEPS = [1.16, 0.84, 1];
/** What the camera keeps in view around a tree that has no threads. */
const BARE_TREE = [
  new Vector3(-2.6, 0, 0),
  new Vector3(2.6, 0, 0),
  new Vector3(0, 4.4, 0),
  new Vector3(0, -1.4, 0),
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A repeatable random stream per name (mulberry32). */
export function randomFor(name: string): () => number {
  let state = hash(name);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Spreads `count` items across a fan, handing the middle slots to the first
 * items. `slot` numbers the positions left to right.
 */
export function fan(count: number, maxSpread: number) {
  if (count <= 1) return [{ angle: 0, slot: 0 }];
  const spread = Math.min(maxSpread, (16 * (count - 1) + 8) * DEG);
  return Array.from({ length: count }, (_, slot) => ({
    angle: -spread + (2 * spread * slot) / (count - 1),
    slot,
  })).sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle) || b.angle - a.angle);
}

/**
 * Where a slot sits between the back of the crown (-1) and its front (1).
 * Steps of the golden ratio fill that range evenly however many slots there
 * are, and never give two neighbours the same depth. A thread on its own
 * stays in the middle.
 */
function swingOf(slot: number, count: number): number {
  return count > 1 ? 2 * ((slot * GOLDEN) % 1) - 1 : 0;
}

/** A point on a strand spiralling up the trunk. */
function trunkStrand(y: number, phase: number, twist: number): Vector3 {
  const radius = TRUNK_RADIUS * Math.min(1, y / 0.5);
  const angle = phase + twist * y;
  return new Vector3(radius * Math.cos(angle), y, radius * Math.sin(angle));
}

/** Converts a control-point parameter into an arc-length fraction. */
export function arcFraction(curve: CatmullRomCurve3, t: number): number {
  const lengths = curve.getLengths(200);
  return lengths[Math.round(t * 200)] / lengths[200];
}

/** What `placeNodes` needs to know about links, the same for every thread. */
interface LinkMarks {
  /** Nodes another storyline on this tree flows into. */
  mergeTargets: ReadonlySet<string>;
  /** Nodes with a link into a realm this tree does not show, and which realm. */
  crossings: ReadonlyMap<string, RealmSlug>;
}

/**
 * Spaces a thread's nodes between `uNear` (the trunk end) and `uFar` (the
 * tip end). `headAtNear` says which end the newest node takes.
 */
function placeNodes(
  branch: BranchSummary,
  curve: CatmullRomCurve3,
  uNear: number,
  uFar: number,
  headAtNear: boolean,
  marks: LinkMarks,
): PlacedNode[] {
  const last = Math.max(branch.nodes.length - 1, 1);
  return branch.nodes.map((node, age) => {
    // A lone node sits at the trunk end in both orders.
    const along = branch.nodes.length === 1 || headAtNear ? age / last : 1 - age / last;
    const u = lerp(uNear, uFar, along);
    return {
      node,
      branch,
      u,
      age,
      position: curve.getPointAt(u),
      // Only a storyline that is still running has a live edge.
      isHead: branch.status === 'active' && node.id === branch.headNodeId,
      isMerge: marks.mergeTargets.has(node.id),
      crossesTo: marks.crossings.get(node.id) ?? null,
    };
  });
}

/** A point a little beyond the end of a curve, continuing in its final direction. */
function beyondTip(curve: CatmullRomCurve3, distance: number): Vector3 {
  return curve.getPointAt(1).addScaledVector(curve.getTangentAt(1), distance);
}

/** Evenly spaced points along a curve, from arc length `from` to its end. */
function outlineOf(curve: CatmullRomCurve3, from: number): Vector3[] {
  return Array.from({ length: 25 }, (_, i) => curve.getPointAt(lerp(from, 1, i / 24)));
}

/**
 * The camera angle that looks across a thread instead of along it, so its
 * nodes are spread over the view. Positive angles stand to the viewer's right.
 */
function sideOnAngle(from: Vector3, to: Vector3): number {
  const x = to.x - from.x;
  const z = to.z - from.z;
  return Math.atan2(x >= 0 ? -z : z, Math.abs(x));
}

function growBranch(
  branch: BranchSummary,
  angle: number,
  /** -1 swings the thread to the back of the crown, 1 to the front; see `swingOf`. */
  swing: number,
  /** Scales the thread's length; see `LENGTH_STEPS`. */
  stagger: number,
  order: NodeOrder,
  marks: LinkMarks,
): PlacedBranch {
  const random = randomFor(branch.slug);
  const lean = Math.abs(angle) / MAX_FAN;
  // Flatter branches leave the trunk lower, as on a real tree.
  const splitHeight = lerp(1.9, 0.85, lean);
  const length =
    (2.3 + 0.32 * Math.min(branch.nodes.length, 8)) *
    (0.82 + 0.34 * Math.abs(Math.sin(angle))) *
    stagger;
  // The thread keeps its tilt from the fan and is turned about the trunk, so
  // it is as tall as before but points partly toward or away from the viewer.
  const depth = Math.max(-1, Math.min(1, swing + 0.24 * (random() - 0.5)));
  const direction = new Vector3(
    Math.sin(angle) * Math.cos(depth * MAX_SWING),
    Math.cos(angle),
    Math.abs(Math.sin(angle)) * Math.sin(depth * MAX_SWING) +
      depth * SWING_LEAN * Math.cos(angle),
  ).normalize();
  const across = new Vector3(Math.cos(angle), -Math.sin(angle), 0);
  const phase = random() * Math.PI * 2;
  const twist = 1.6 + random() * 0.8;
  const wobble = random() * Math.PI * 2;
  const curl = 0.22 * Math.abs(Math.sin(angle));

  const split = trunkStrand(splitHeight, phase, twist);
  const reach = (s: number) =>
    split
      .clone()
      .addScaledVector(direction, length * s)
      .addScaledVector(UP, curl * length * s * s)
      .addScaledVector(across, Math.sin(s * Math.PI * 1.5 + wobble) * 0.05 * length * s);

  const curve = new CatmullRomCurve3(
    [
      new Vector3(0, 0, 0),
      trunkStrand(splitHeight * 0.35, phase, twist),
      trunkStrand(splitHeight * 0.7, phase, twist),
      split,
      reach(0.18),
      reach(0.42),
      reach(0.7),
      reach(1),
    ],
    false,
    'centripetal',
  );
  const uStart = arcFraction(curve, 3 / 7);
  const outline = outlineOf(curve, uStart);
  const tip = curve.getPointAt(1);

  return {
    branch,
    curve,
    radius: 0.026,
    uStart,
    reach: 1,
    nodes: placeNodes(branch, curve, uStart + 0.05, 0.94, order === 'newest_at_trunk', marks),
    tip,
    labelAt: beyondTip(curve, 0.3),
    parentSlug: null,
    bounds: new Box3().setFromPoints(outline),
    outline,
    sideOn: sideOnAngle(outline[0], tip),
  };
}

function growTwig(
  branch: BranchSummary,
  parent: PlacedBranch,
  at: PlacedNode,
  ordinal: number,
  marks: LinkMarks,
): PlacedBranch {
  const random = randomFor(branch.slug);
  const tangent = parent.curve.getTangentAt(at.u);
  const across = new Vector3().crossVectors(tangent, TOWARD_VIEWER);
  if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
  across.normalize();

  // The first twig on a node grows up and away from the trunk; a second one
  // takes the other side.
  const outward = new Vector3(Math.sign(at.position.x) * 0.8, 0.6, 0);
  const sign = (across.dot(outward) >= 0 ? 1 : -1) * (ordinal % 2 === 0 ? 1 : -1);
  const direction = tangent
    .clone()
    .multiplyScalar(0.5)
    .addScaledVector(across, 0.85 * sign)
    .add(new Vector3(0, 0, (random() - 0.5) * 1.1))
    .normalize();
  const length = 1.0 + 0.3 * branch.nodes.length;

  const reach = (s: number) =>
    at.position
      .clone()
      .addScaledVector(direction, length * s)
      .addScaledVector(UP, 0.16 * length * s * s)
      .addScaledVector(across, sign * Math.sin(s * Math.PI) * 0.08 * length);

  const curve = new CatmullRomCurve3(
    [at.position.clone(), reach(0.3), reach(0.65), reach(1)],
    false,
    'centripetal',
  );
  const outline = outlineOf(curve, 0);
  const tip = curve.getPointAt(1);

  return {
    branch,
    curve,
    radius: 0.014,
    uStart: 0,
    reach: 1,
    // A merged storyline ends where it joins its parent, so its last node
    // stays nearest that node whichever way the main threads run.
    nodes: placeNodes(branch, curve, 0.36, 0.92, true, marks),
    tip,
    labelAt: beyondTip(curve, 0.22),
    parentSlug: parent.branch.slug,
    bounds: new Box3().setFromPoints(outline),
    outline,
    sideOn: sideOnAngle(at.position, tip),
  };
}

/** How far left and right the root tips spread. */
const ROOT_SPREAD = 3.4;
/** How far toward the viewer (or away) a root tip may end. */
const ROOT_REACH = 1.5;
/** Root tips end on three levels in turn, so the labels of neighbours cannot collide. */
const ROOT_DEPTHS = [0.62, 1.4, 1.0];

function growRoot(tag: Tag, slot: number, count: number): PlacedRoot {
  const random = randomFor(`root:${tag.slug}`);
  const across = count > 1 ? slot / (count - 1) : 0.5;
  const tipX = lerp(-ROOT_SPREAD, ROOT_SPREAD, across);
  // The middle roots reach a little deeper, giving the whole system a bowl shape.
  const tipY = -(ROOT_DEPTHS[slot % 3] + 0.3 * (1 - Math.abs(2 * across - 1)));
  // Roots run out behind, in front of and beside the trunk in turn, so they
  // hold the ground in every direction. Deeper tips sit nearer the viewer, so
  // perspective widens the gap between the three levels instead of closing it.
  const jitter = random() - 0.5;
  const depth = [-1, 1, 0][slot % 3] * ROOT_REACH * (1 + 0.5 * jitter) + 0.5 * jitter;
  const phase = random() * Math.PI * 2;

  // A root plunges first, then runs out sideways, keeping the base of the tree clear.
  const reach = (s: number) =>
    new Vector3(
      tipX * s,
      tipY * s * (1.4 - 0.4 * s) + Math.sin(s * Math.PI * 2 + phase) * 0.06 * s * (1 - s),
      depth * s,
    );

  const curve = new CatmullRomCurve3(
    [new Vector3(0, 0, 0), reach(0.3), reach(0.65), reach(1)],
    false,
    'centripetal',
  );
  return {
    tag,
    curve,
    tip: curve.getPointAt(1),
    labelAt: beyondTip(curve, 0.16),
    side: tipX < 0 ? -1 : 1,
  };
}

/** Short strands with no data: they give the trunk girth and the crown and roots some fuzz. */
function growFilaments(): CatmullRomCurve3[] {
  const filaments: CatmullRomCurve3[] = [];
  const random = randomFor('filaments');

  for (let i = 0; i < 12; i++) {
    const angle = lerp(-80, 80, random()) * DEG;
    const height = lerp(0.9, 2.3, random());
    const length = lerp(0.5, 1.2, random());
    const phase = random() * Math.PI * 2;
    const twist = 1.4 + random();
    const direction = new Vector3(
      Math.sin(angle),
      Math.cos(angle),
      (random() - 0.5) * 2,
    ).normalize();
    const split = trunkStrand(height, phase, twist);
    filaments.push(
      new CatmullRomCurve3(
        [
          new Vector3(0, 0, 0),
          trunkStrand(height * 0.4, phase, twist),
          trunkStrand(height * 0.75, phase, twist),
          split,
          split.clone().addScaledVector(direction, length * 0.5),
          split
            .clone()
            .addScaledVector(direction, length)
            .addScaledVector(UP, 0.2 * length),
        ],
        false,
        'centripetal',
      ),
    );
  }

  for (let i = 0; i < 9; i++) {
    const angle = lerp(-85, 85, random()) * DEG;
    const length = lerp(0.5, 1.1, random());
    const depth = (random() - 0.5) * 2.4;
    const reach = (s: number) =>
      new Vector3(
        Math.sin(angle) * length * s,
        -(0.25 + 0.5 * Math.cos(angle)) * 0.6 * length * s,
        depth * s,
      );
    filaments.push(
      new CatmullRomCurve3(
        [new Vector3(0, 0, 0), reach(0.4), reach(1)],
        false,
        'centripetal',
      ),
    );
  }
  return filaments;
}

export function layoutTree(
  tree: TreeSnapshot,
  order: NodeOrder = DEFAULT_NODE_ORDER,
  /**
   * The shape of the view the tree is drawn in. It moves nothing on the tree
   * itself: only where the neighbouring trees stand, since the room they take
   * is beside the tree on a wide screen and above it on an upright one.
   */
  shape: TreeShape = 'wide',
): TreeLayout {
  const marks: LinkMarks = {
    mergeTargets: new Set(tree.influences.map((i) => i.toNodeId)),
    crossings: new Map(tree.crossings.map((crossing) => [crossing.nodeId, crossing.realm])),
  };
  const mains = tree.branches.filter((b) => b.attachToNodeId === null);
  const twigs = tree.branches.filter((b) => b.attachToNodeId !== null);

  const branches: PlacedBranch[] = [];
  const nodeById = new Map<string, PlacedNode>();
  const branchBySlug = new Map<string, PlacedBranch>();
  const register = (placed: PlacedBranch) => {
    branches.push(placed);
    branchBySlug.set(placed.branch.slug, placed);
    for (const node of placed.nodes) nodeById.set(node.node.id, node);
  };

  // Threads cycle through three lengths, so the crown is uneven like a real
  // one and neighbouring names start at different heights.
  const slots = fan(mains.length, MAX_FAN);
  mains.forEach((branch, i) => {
    const { angle, slot } = slots[i];
    register(
      growBranch(
        branch,
        angle,
        swingOf(slot, mains.length),
        LENGTH_STEPS[slot % LENGTH_STEPS.length],
        order,
        marks,
      ),
    );
  });

  const twigsPerNode = new Map<string, number>();
  const drawnAsTwig = new Set<string>();
  for (const branch of twigs) {
    const at = nodeById.get(branch.attachToNodeId!);
    const parent = at && branchBySlug.get(at.branch.slug);
    if (!at || !parent) continue;
    const ordinal = twigsPerNode.get(at.node.id) ?? 0;
    twigsPerNode.set(at.node.id, ordinal + 1);
    const twig = growTwig(branch, parent, at, ordinal, marks);
    register(twig);
    parent.bounds.union(twig.bounds);
    parent.outline.push(...twig.outline);
    drawnAsTwig.add(`${branch.headNodeId}>${at.node.id}`);
  }

  // Every other influence arcs between two threads, bowing up and toward the viewer.
  const links: PlacedLink[] = [];
  for (const influence of tree.influences) {
    if (drawnAsTwig.has(`${influence.fromNodeId}>${influence.toNodeId}`)) continue;
    const from = nodeById.get(influence.fromNodeId);
    const to = nodeById.get(influence.toNodeId);
    if (!from || !to) continue;
    const span = from.position.distanceTo(to.position);
    const control = from.position
      .clone()
      .lerp(to.position, 0.5)
      .addScaledVector(UP, 0.3 * span)
      .addScaledVector(TOWARD_VIEWER, 0.35 * span);
    links.push({
      influence,
      curve: new QuadraticBezierCurve3(from.position, control, to.position),
      color: from.branch.color,
      fromSlug: from.branch.slug,
      toSlug: to.branch.slug,
    });
  }

  // The most used tags take the middle; `fan` hands out the slots in that order.
  const rootSlots = fan(tree.tags.length, 78 * DEG);
  const roots = tree.tags.map((tag, i) =>
    growRoot(tag, rootSlots[i].slot, tree.tags.length),
  );

  const outline = [
    new Vector3(0, 0, 0),
    ...branches.flatMap((branch) => (branch.parentSlug ? [] : branch.outline)),
    ...roots.map((root) => root.tip),
  ];
  // A tree with nothing on it yet, as a reader's own tree starts out, is only
  // the trunk's filaments. The camera frames the room a small crown will take,
  // so it does not stand with its nose against the trunk.
  if (branches.length === 0) outline.push(...BARE_TREE);

  const beyond = growNeighbours(tree, nodeById, branches, order, shape);

  return {
    realm: tree.realm,
    personal: tree.personal && { id: tree.personal.id, published: tree.personal.published },
    branches,
    links,
    roots,
    filaments: growFilaments(),
    nodeById,
    branchBySlug,
    rootBySlug: new Map(roots.map((root) => [root.tag.slug, root])),
    bounds: new Box3().setFromPoints(outline),
    outline,
    ...beyond,
  };
}
