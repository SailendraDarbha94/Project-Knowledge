/**
 * The trees of other realms, standing small beside this one, and the threads
 * that run out to them.
 *
 * A tree shows the storylines of one realm. Where one of its events shaped an
 * event in another realm, or was shaped by one, there is no thread on the tree
 * for the link to arc to. So the other realm's tree is drawn in the distance:
 * a small tree in that realm's colour which carries only the storylines that
 * are linked, and on them only the events at the far ends. A thread runs from
 * the node on this tree to the event over there, in the direction the
 * influence went.
 *
 * Like the rest of the layout this is pure: the same snapshot, drawn in a view
 * of the same shape, always puts every neighbour and every thread in the same
 * place.
 */
import {
  REALMS,
  type BranchRef,
  type CrossLink,
  type NodeOrder,
  type NodeSummary,
  type RealmSlug,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import { CatmullRomCurve3, QuadraticBezierCurve3, Vector3 } from 'three';
import { arcFraction, DEG, fan, lerp, randomFor, TOWARD_VIEWER, UP } from './basics.js';
import type { PlacedBranch, PlacedNode } from './layout.js';

/**
 * The shape of the view a tree is drawn in. A wide one has room beside the
 * tree, an upright one above it, and that is where the neighbours stand.
 */
export type TreeShape = 'wide' | 'tall';

/** Which shape a view of this size is. */
export const shapeOf = (width: number, height: number): TreeShape =>
  width >= height ? 'wide' : 'tall';

/** An event of another realm's storyline, at the far end of one or more links. */
export interface PlacedFarNode {
  node: NodeSummary;
  branch: BranchRef;
  realm: RealmSlug;
  position: Vector3;
  /** The links that end on it, strongest first. */
  links: CrossLink[];
  /** The storylines on this tree at the other ends of those links. */
  nearSlugs: string[];
}

/** A linked storyline of another realm, as a strand of that realm's small tree. */
export interface PlacedFarBranch {
  branch: BranchRef;
  curve: CatmullRomCurve3;
  /** Where the strand leaves the small tree's trunk, as arc length 0–1. */
  uStart: number;
  nodes: PlacedFarNode[];
}

/** Another realm's tree, drawn small. */
export interface PlacedNeighbour {
  realm: RealmSlug;
  color: string;
  /** The foot of its trunk. */
  base: Vector3;
  branches: PlacedFarBranch[];
  /** Strands that carry no data: they make it read as a tree. */
  filaments: CatmullRomCurve3[];
  /** Where the realm is named. */
  labelAt: Vector3;
  /** Whether the name stands under the roots or over the crown. */
  labelSide: 'below' | 'above';
  /** How many links lead to it. */
  linkCount: number;
  /** Points around it, for keeping it in the camera's view. */
  outline: Vector3[];
}

/** A thread from a node on this tree to an event on a neighbour. */
export interface PlacedCrossLink {
  link: CrossLink;
  near: PlacedNode;
  far: PlacedFarNode;
  /** Runs from the cause to what it shaped, whichever tree each is on. */
  curve: QuadraticBezierCurve3;
  /** The colour of the storyline at the start of the curve, and of the one at its end. */
  colors: readonly [string, string];
}

/** What `layoutTree` adds to a tree for the links that leave it. */
export interface Beyond {
  neighbours: PlacedNeighbour[];
  crossLinks: PlacedCrossLink[];
  farById: Map<string, PlacedFarNode>;
}

/** How high a small tree's strands part from its trunk. */
const TRUNK = 0.6;
/** How far beyond the crown's widest thread a neighbour stands, on a wide view. */
const BESIDE = 2.1;
/** How far above the crown's highest thread, on an upright one. */
const ABOVE = 1.35;
/** And how far to either side of the trunk there: enough that two names do not meet in the middle. */
const ASIDE = 2;
/** On an upright view, a second neighbour on the same side stands this much higher. */
const TIER = 2.9;
/** How high a neighbour stands beside the tree, and a second one on the same side below it. */
const BESIDE_HEIGHTS = [1.45, -1.9];
/** The neighbours stand a little behind the tree, so they read as further off when it turns. */
const BEHIND = -0.8;
/** A crown narrower than this still keeps its neighbours this far from the trunk. */
const MIN_HALF_WIDTH = 1.8;

/** One strand of a small tree, with the events on it. */
function growFarBranch(
  realm: RealmSlug,
  branch: BranchRef,
  base: Vector3,
  angle: number,
  swing: number,
  /** Newest first. */
  events: { node: NodeSummary; links: CrossLink[] }[],
  order: NodeOrder,
  nearSlugOf: (link: CrossLink) => string,
): PlacedFarBranch {
  const random = randomFor(`far:${branch.slug}`);
  const length = 1.2 + 0.2 * Math.min(events.length, 4);
  const direction = new Vector3(Math.sin(angle), Math.cos(angle), 0.35 * swing).normalize();
  const split = new Vector3((random() - 0.5) * 0.05, TRUNK, (random() - 0.5) * 0.05);
  const curl = 0.18 * Math.abs(Math.sin(angle));
  const wobble = random() * Math.PI * 2;
  const reach = (s: number) =>
    split
      .clone()
      .addScaledVector(direction, length * s)
      .addScaledVector(UP, curl * length * s * s)
      .add(new Vector3(Math.cos(angle), -Math.sin(angle), 0).multiplyScalar(Math.sin(s * 4 + wobble) * 0.03 * s));

  const curve = new CatmullRomCurve3(
    [
      new Vector3(0, 0, 0),
      split.clone().multiplyScalar(0.5),
      split,
      reach(0.35),
      reach(0.7),
      reach(1),
    ].map((point) => point.add(base)),
    false,
    'centripetal',
  );
  const uStart = arcFraction(curve, 2 / 5);
  const last = events.length - 1;
  return {
    branch,
    curve,
    uStart,
    nodes: events.map(({ node, links }, age) => {
      // One event sits partway along its strand; several are spread along
      // it, the newest by the trunk or at the tip as on the tree itself.
      const along =
        last === 0 ? 0.55 : order === 'newest_at_trunk' ? age / last : 1 - age / last;
      return {
        node,
        branch,
        realm,
        position: curve.getPointAt(lerp(uStart + 0.16, 0.93, along)),
        links,
        nearSlugs: [...new Set(links.map(nearSlugOf))],
      };
    }),
  };
}

/** The strands of a small tree that carry no data: a few in its crown, and its roots. */
function growFarFilaments(realm: RealmSlug, base: Vector3): CatmullRomCurve3[] {
  const random = randomFor(`neighbour:${realm}`);
  const filaments: CatmullRomCurve3[] = [];
  const at = (points: Vector3[]) =>
    new CatmullRomCurve3(
      points.map((point) => point.add(base)),
      false,
      'centripetal',
    );

  for (let i = 0; i < 6; i++) {
    const angle = lerp(-72, 72, (i + random()) / 6) * DEG;
    const length = lerp(0.65, 1.25, random());
    const height = lerp(0.35, TRUNK, random());
    const direction = new Vector3(
      Math.sin(angle),
      Math.cos(angle),
      (random() - 0.5) * 1.2,
    ).normalize();
    const split = new Vector3((random() - 0.5) * 0.05, height, (random() - 0.5) * 0.05);
    filaments.push(
      at([
        new Vector3(0, 0, 0),
        split.clone().multiplyScalar(0.5),
        split,
        split.clone().addScaledVector(direction, length * 0.5),
        split.clone().addScaledVector(direction, length).addScaledVector(UP, 0.15 * length),
      ]),
    );
  }

  for (let i = 0; i < 5; i++) {
    const across = lerp(-1, 1, i / 4);
    const depth = (random() - 0.5) * 0.9;
    const reach = (s: number) =>
      new Vector3(
        across * 1.1 * s,
        -(0.34 + 0.18 * (1 - Math.abs(across))) * s * (1.4 - 0.4 * s),
        depth * s,
      );
    filaments.push(at([new Vector3(0, 0, 0), reach(0.4), reach(1)]));
  }
  return filaments;
}

/**
 * Where each neighbour stands. Each takes the side most of its links come
 * from, so that their threads cross as little of the crown as they can.
 */
function spotsFor(
  groups: { realm: RealmSlug; nearX: number }[],
  crown: { minX: number; maxX: number; maxY: number },
  shape: TreeShape,
): Map<RealmSlug, Vector3> {
  const sorted = [...groups].sort((a, b) => a.nearX - b.nearX);
  // A neighbour on its own takes the side its links are on; when they are in
  // the middle, the side the crown leaves more room on.
  const alone =
    Math.abs(sorted[0]?.nearX ?? 0) > 0.3
      ? Math.sign(sorted[0].nearX)
      : -crown.minX > crown.maxX
        ? 1
        : -1;
  const tiers = { [-1]: 0, [1]: 0 } as Record<number, number>;
  const spots = new Map<RealmSlug, Vector3>();
  sorted.forEach(({ realm }, i) => {
    const side = sorted.length === 1 ? alone : i < sorted.length / 2 ? -1 : 1;
    const tier = tiers[side]++;
    spots.set(
      realm,
      shape === 'wide'
        ? new Vector3(
            side > 0
              ? Math.max(crown.maxX, MIN_HALF_WIDTH) + BESIDE
              : Math.min(crown.minX, -MIN_HALF_WIDTH) - BESIDE,
            BESIDE_HEIGHTS[tier] ?? BESIDE_HEIGHTS[0] + TIER * (tier - 1),
            BEHIND,
          )
        : new Vector3(side * ASIDE, crown.maxY + ABOVE + TIER * tier, BEHIND),
    );
  });
  return spots;
}

/** A thread between two events on different trees, bowing up and toward the viewer. */
function arc(from: Vector3, to: Vector3): QuadraticBezierCurve3 {
  const span = from.distanceTo(to);
  const middle = from.clone().lerp(to, 0.5);
  // It bows to the side that is up; a thread that runs straight up bows away from the trunk.
  const across = new Vector3(from.y - to.y, to.x - from.x, 0);
  if (across.lengthSq() < 1e-6) across.set(0, 1, 0);
  across.normalize();
  if (Math.abs(across.y) > 0.5 ? across.y < 0 : across.x * (middle.x || 1) < 0) {
    across.negate();
  }
  const control = middle
    .addScaledVector(across, 0.26 * span)
    .addScaledVector(TOWARD_VIEWER, 0.22 * span);
  return new QuadraticBezierCurve3(from, control, to);
}

export function growNeighbours(
  tree: Pick<TreeSnapshot, 'crossLinks'>,
  nodeById: ReadonlyMap<string, PlacedNode>,
  branches: readonly PlacedBranch[],
  order: NodeOrder,
  shape: TreeShape,
): Beyond {
  const drawable = tree.crossLinks.filter((link) => nodeById.has(link.nodeId));
  const beyond: Beyond = { neighbours: [], crossLinks: [], farById: new Map() };
  if (drawable.length === 0) return beyond;

  const crown = { minX: 0, maxX: 0, maxY: 0 };
  for (const placed of branches) {
    crown.minX = Math.min(crown.minX, placed.bounds.min.x);
    crown.maxX = Math.max(crown.maxX, placed.bounds.max.x);
    crown.maxY = Math.max(crown.maxY, placed.bounds.max.y);
  }

  const nearOf = (link: CrossLink) => nodeById.get(link.nodeId)!;
  // In the realms' own order, so the same neighbours always come out the same way.
  const groups = (Object.keys(REALMS) as RealmSlug[])
    .map((realm) => ({ realm, links: drawable.filter((link) => link.realm === realm) }))
    .filter(({ links }) => links.length > 0)
    .map(({ realm, links }) => ({
      realm,
      links,
      nearX: links.reduce((sum, link) => sum + nearOf(link).position.x, 0) / links.length,
    }));
  const spots = spotsFor(groups, crown, shape);

  for (const { realm, links } of groups) {
    const base = spots.get(realm)!;

    // One strand per linked storyline: those with the most links take the middle.
    const bySlug = new Map<string, { branch: BranchRef; links: CrossLink[] }>();
    for (const link of links) {
      const strand = bySlug.get(link.branch.slug) ?? { branch: link.branch, links: [] };
      strand.links.push(link);
      bySlug.set(link.branch.slug, strand);
    }
    const strands = [...bySlug.values()].sort(
      (a, b) => b.links.length - a.links.length || (a.branch.slug < b.branch.slug ? -1 : 1),
    );
    const slots = fan(strands.length, 58 * DEG);

    const farBranches = strands.map((strand, i) => {
      const byNode = new Map<string, { node: NodeSummary; links: CrossLink[] }>();
      for (const link of strand.links) {
        const event = byNode.get(link.node.id) ?? { node: link.node, links: [] };
        event.links.push(link);
        byNode.set(link.node.id, event);
      }
      const events = [...byNode.values()].sort((a, b) => b.node.seq - a.node.seq);
      const { angle, slot } = slots[i];
      return growFarBranch(
        realm,
        strand.branch,
        base,
        angle,
        strands.length > 1 ? 2 * ((slot * 0.618) % 1) - 1 : 0,
        events,
        order,
        (link) => nearOf(link).branch.slug,
      );
    });

    let top = base.y + TRUNK + 1.25;
    for (const placed of farBranches) {
      top = Math.max(top, placed.curve.getPointAt(1).y);
      for (const far of placed.nodes) {
        beyond.farById.set(far.node.id, far);
        for (const link of far.links) {
          const near = nearOf(link);
          const out = link.direction === 'out';
          beyond.crossLinks.push({
            link,
            near,
            far,
            curve: out ? arc(near.position, far.position) : arc(far.position, near.position),
            colors: out ? [near.branch.color, far.branch.color] : [far.branch.color, near.branch.color],
          });
        }
      }
    }

    const labelSide = shape === 'wide' ? 'below' : 'above';
    const labelAt =
      labelSide === 'below'
        ? new Vector3(base.x, base.y - 0.8, base.z)
        : new Vector3(base.x, top + 0.34, base.z);
    beyond.neighbours.push({
      realm,
      color: REALMS[realm].color,
      base,
      branches: farBranches,
      filaments: growFarFilaments(realm, base),
      labelAt,
      labelSide,
      linkCount: links.length,
      outline: [
        new Vector3(base.x - 1.15, base.y, base.z),
        new Vector3(base.x + 1.15, base.y, base.z),
        new Vector3(base.x, top, base.z),
        new Vector3(base.x, base.y - 0.55, base.z),
        labelAt,
      ],
    });
  }
  return beyond;
}
