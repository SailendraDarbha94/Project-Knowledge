/**
 * Sharing a view: a link that opens the tree as somebody had it in front of
 * them.
 *
 * The website's addresses already say what is open: a tree, a storyline, an
 * entry or a tag. Two things they leave out. One is which tree stood behind:
 * a storyline opened from the Now tree stays on the Now tree, but its address
 * alone opens it on its own realm's. The other is how the reader turned and
 * zoomed the tree by hand. A shared link says both, in the query:
 *
 *   /b/energy-transition?on=now&turn=24&tilt=-6&zoom=160
 *
 * `on` names the tree behind, when the address would open another. `turn`
 * and `tilt` are degrees away from where the camera stands by itself, and
 * `zoom` is a percentage of how close it stands by itself. They are relative
 * so that the link still frames its subject on a screen of another shape, and
 * after the tree has grown.
 *
 * The website and the app both write and read links with this, so a link made
 * in one opens the same view in the other.
 */
import { REALMS, type RealmSlug, type TreeSnapshot } from '@yggdrasil/shared';
import { MathUtils, Vector3 } from 'three';
import { focusFromPath, type CameraPose, type Focus, type TreeRef } from './focus.js';

/** Which tree is on screen. */
export type TreeAt =
  | { kind: 'now' }
  | { kind: 'realm'; realm: RealmSlug }
  /** A tree a person put together, or the copy of one they published. */
  | { kind: 'personal'; id: string; published: boolean };

/**
 * How far the reader moved the camera by hand from where it stands by itself.
 * Whole numbers, as a link carries them.
 */
export interface ByHand {
  /** Degrees around the trunk; positive is toward the viewer's right. */
  turn: number;
  /** Degrees up (positive) or down. */
  tilt: number;
  /** How close, as a percentage of the camera's own distance: 200 is twice as close. */
  zoom: number;
}

/** What a link asks for. */
export interface SharedView {
  focus: Focus;
  /**
   * The tree behind. Null when the link leaves it to what is open: a public
   * storyline or entry then stands on its own realm's tree.
   */
  tree: TreeAt | null;
  byHand: ByHand | null;
}

/** The query of an address, as far as this reads it. `URLSearchParams` is one. */
export interface Query {
  get(name: string): string | null;
}

/** The names a shared link adds to an address. */
export const SHARE_PARAMS = ['on', 'turn', 'tilt', 'zoom'] as const;

/** What an id or a slug may look like. Anything else in a link names nothing. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

const isRealm = (text: string): text is RealmSlug =>
  Object.prototype.hasOwnProperty.call(REALMS, text);

// The furthest the controls of either screen let the camera go from any pose.
const MAX_TURN = 115;
const MAX_TILT = 60;
const MIN_ZOOM = 20;
const MAX_ZOOM = 800;

/**
 * Reads the query of an address without the browser's own parser, which a
 * phone does not have in full. `search` may start with `?`.
 */
export function queryOf(search: string): Query {
  const values = new Map<string, string>();
  for (const part of search.replace(/^\?/, '').split('&')) {
    if (!part) continue;
    const [name, ...rest] = part.split('=');
    try {
      const key = decodeURIComponent(name.replace(/\+/g, ' '));
      // The first of a name counts, as it does for the browser.
      if (!values.has(key)) {
        values.set(key, decodeURIComponent(rest.join('=').replace(/\+/g, ' ')));
      }
    } catch {
      // A badly escaped part says nothing.
    }
  }
  return { get: (name) => values.get(name) ?? null };
}

/** Which tree a snapshot is of. */
export function treeAt(tree: Pick<TreeSnapshot, 'realm' | 'personal'>): TreeAt {
  if (tree.personal) {
    return { kind: 'personal', id: tree.personal.id, published: tree.personal.published };
  }
  return tree.realm ? { kind: 'realm', realm: tree.realm } : { kind: 'now' };
}

export function sameTree(a: TreeAt, b: TreeAt): boolean {
  if (a.kind === 'realm') return b.kind === 'realm' && a.realm === b.realm;
  if (a.kind === 'personal') {
    return b.kind === 'personal' && a.id === b.id && a.published === b.published;
  }
  return b.kind === 'now';
}

/** A tree as `on` writes it: `now`, a realm's slug, `y.<id>` or `c.<id>`. */
function writeTree(tree: TreeAt): string {
  if (tree.kind === 'now') return 'now';
  if (tree.kind === 'realm') return tree.realm;
  return `${tree.published ? 'c' : 'y'}.${tree.id}`;
}

function readTree(text: string | null): TreeAt | null {
  if (!text) return null;
  if (text === 'now') return { kind: 'now' };
  if (isRealm(text)) return { kind: 'realm', realm: text };
  const [letter, id, ...more] = text.split('.');
  if ((letter !== 'y' && letter !== 'c') || !id || more.length > 0 || !NAME.test(id)) return null;
  return { kind: 'personal', id, published: letter === 'c' };
}

/**
 * The tree an address opens on, going by the address alone. Null for a public
 * storyline or entry, which opens on the tree of whichever realm it lives in.
 */
export function treeNamedBy(pathname: string, query: Query): TreeAt | null {
  const [section, value] = pathname.split('/').filter(Boolean);
  if (section === 'b' || section === 'n') return null;
  if ((section === 'y' || section === 'c') && value) {
    return { kind: 'personal', id: value, published: section === 'c' };
  }
  // A tag reached from a realm keeps that realm's tree behind it.
  const realm = section === 'r' ? value : section === 't' ? query.get('realm') : null;
  return realm && isRealm(realm) ? { kind: 'realm', realm } : { kind: 'now' };
}

/** Whether an address shows a tree at all, and not a list or a form. */
export function isTreeView(pathname: string): boolean {
  const [section, value, ...rest] = pathname.split('/').filter(Boolean);
  if (section === undefined) return true;
  if (section === 'y' || section === 'c') return value !== undefined;
  if (section === 'r' || section === 'b' || section === 'n' || section === 't') {
    return value !== undefined && rest.length === 0;
  }
  return false;
}

function wholeNumber(text: string | null, least: number, most: number): number | null {
  if (text === null || !/^-?\d{1,4}$/.test(text)) return null;
  return MathUtils.clamp(Number(text), least, most);
}

/** How the link says the camera was moved by hand. Null when it does not say. */
export function readByHand(query: Query): ByHand | null {
  const byHand = {
    turn: wholeNumber(query.get('turn'), -MAX_TURN, MAX_TURN) ?? 0,
    tilt: wholeNumber(query.get('tilt'), -MAX_TILT, MAX_TILT) ?? 0,
    zoom: wholeNumber(query.get('zoom'), MIN_ZOOM, MAX_ZOOM) ?? 100,
  };
  return byHand.turn === 0 && byHand.tilt === 0 && byHand.zoom === 100 ? null : byHand;
}

/** The tree that `on` asks for. Null when the link leaves it to the address. */
export function readOn(query: Query): TreeAt | null {
  return readTree(query.get('on'));
}

/** Everything a link asks for. `pathname` is the address after the site's own, such as `/b/yahoo`. */
export function readShared(pathname: string, query: Query): SharedView {
  return {
    focus: focusFromPath(pathname),
    tree: readOn(query) ?? treeNamedBy(pathname, query),
    byHand: readByHand(query),
  };
}

/** Whether a tree draws what a link has open, so that it can stand behind it. */
export function draws(tree: Pick<TreeSnapshot, 'branches' | 'tags'>, focus: Focus): boolean {
  if (focus.kind === 'tree') return true;
  if (focus.kind === 'tag') return tree.tags.some((tag) => tag.slug === focus.slug);
  if (focus.kind === 'branch') return tree.branches.some((branch) => branch.slug === focus.slug);
  return tree.branches.some(
    (branch) => branch.slug === focus.slug || branch.nodes.some((node) => node.id === focus.id),
  );
}

/** The realm of the public storyline that is open, when the tree on screen says. */
function homeRealm(
  tree: Pick<TreeSnapshot, 'branches'>,
  focus: Focus,
): RealmSlug | null | undefined {
  if (focus.kind !== 'branch' && focus.kind !== 'node') return undefined;
  const branch = tree.branches.find((candidate) =>
    focus.kind === 'branch'
      ? candidate.slug === focus.slug
      : candidate.nodes.some((node) => node.id === focus.id),
  );
  return branch && !branch.written ? branch.realm : undefined;
}

/**
 * What a shared link adds to the address of the page it is made on: the tree
 * on screen when the address alone would open another, and how the camera was
 * moved by hand. Empty when the address says it all.
 */
export function shareQuery(
  pathname: string,
  query: Query,
  tree: Pick<TreeSnapshot, 'realm' | 'personal' | 'branches'>,
  byHand: ByHand | null,
): Array<[string, string]> {
  const added: Array<[string, string]> = [];
  const onScreen = treeAt(tree);
  const named = treeNamedBy(pathname, query);
  // A public storyline opens on its own realm's tree: only another tree has to be named.
  const opensOn =
    named ??
    (onScreen.kind === 'realm' && homeRealm(tree, focusFromPath(pathname)) === onScreen.realm
      ? onScreen
      : null);
  // A personal tree that is not on screen could not be shown to this reader. The link still
  // asks for it: whoever it is sent to may be let in.
  if (named?.kind !== 'personal' && (!opensOn || !sameTree(opensOn, onScreen))) {
    added.push(['on', writeTree(onScreen)]);
  }
  if (byHand) {
    if (byHand.turn !== 0) added.push(['turn', String(byHand.turn)]);
    if (byHand.tilt !== 0) added.push(['tilt', String(byHand.tilt)]);
    if (byHand.zoom !== 100) added.push(['zoom', String(byHand.zoom)]);
  }
  return added;
}

/** A personal tree's own address, or that of the copy its owner published. */
const personalPath = ({ id, published }: TreeRef) => `/${published ? 'c' : 'y'}/${id}`;

/**
 * The website's address for what is open on a tree, with what a shared link
 * adds. The app makes its links with this: it has no address bar to copy from.
 */
export function sharePath(
  focus: Focus,
  tree: Pick<TreeSnapshot, 'realm' | 'personal' | 'branches'>,
  byHand: ByHand | null,
): string {
  const onScreen = treeAt(tree);
  let pathname: string;
  const own: Array<[string, string]> = [];
  if (focus.kind === 'tree') {
    pathname =
      onScreen.kind === 'personal'
        ? personalPath(onScreen)
        : onScreen.kind === 'realm'
          ? `/r/${onScreen.realm}`
          : '/';
  } else if (focus.kind === 'tag') {
    pathname = `/t/${encodeURIComponent(focus.slug)}`;
    if (onScreen.kind === 'realm') own.push(['realm', onScreen.realm]);
  } else {
    // What a person wrote is read through the tree it is on.
    const through = focus.treeId
      ? personalPath({ id: focus.treeId, published: focus.published })
      : '';
    pathname =
      focus.kind === 'branch'
        ? `${through}/b/${encodeURIComponent(focus.slug)}`
        : through && focus.slug
          ? `${through}/b/${encodeURIComponent(focus.slug)}/n/${encodeURIComponent(focus.id)}`
          : `/n/${encodeURIComponent(focus.id)}`;
  }
  const ownQuery: Query = { get: (name) => own.find(([key]) => key === name)?.[1] ?? null };
  return withQuery(pathname, [...own, ...shareQuery(pathname, ownQuery, tree, byHand)]);
}

/**
 * Who a link can be opened by, when that is not everybody: said to whoever is
 * about to send it. `pathname` is the address the link is made of.
 */
export function linkLimit(tree: Pick<TreeSnapshot, 'personal'>, pathname: string): string | null {
  const personal = tree.personal;
  if (!personal || personal.published) return null;
  return pathname.startsWith('/y/')
    ? `This is ${personal.sharedBy ? `@${personal.sharedBy}’s` : 'your'} own tree: the link opens it only for the people it is shared with.`
    : `People who cannot see ${personal.title} get this on its realm’s own tree instead.`;
}

/** An address with a query after it. */
export function withQuery(pathname: string, pairs: ReadonlyArray<readonly [string, string]>): string {
  if (pairs.length === 0) return pathname;
  const query = pairs
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join('&');
  return `${pathname}?${query}`;
}

/** Where a camera stands around what it looks at. Angles in radians. */
export interface Orbit {
  /** Around the trunk; 0 looks at the tree from the front. */
  azimuth: number;
  /** Above the horizon. */
  elevation: number;
  distance: number;
}

export function orbitOf({ position, target }: Pick<CameraPose, 'position' | 'target'>): Orbit {
  const x = position.x - target.x;
  const y = position.y - target.y;
  const z = position.z - target.z;
  const distance = Math.hypot(x, y, z);
  return {
    azimuth: Math.atan2(x, z),
    elevation: distance === 0 ? 0 : Math.asin(MathUtils.clamp(y / distance, -1, 1)),
    distance,
  };
}

/** The place an orbit puts the camera, looking at `target`. */
export function standAt(target: Vector3, { azimuth, elevation, distance }: Orbit): Vector3 {
  const flat = distance * Math.cos(elevation);
  return new Vector3(
    target.x + flat * Math.sin(azimuth),
    target.y + distance * Math.sin(elevation),
    target.z + flat * Math.cos(azimuth),
  );
}

/** Where the camera stands once it is moved from `own`, its place by itself, as a link says. */
export function movedByHand(own: Orbit, byHand: ByHand | null): Orbit {
  if (!byHand) return own;
  return {
    azimuth: own.azimuth + MathUtils.degToRad(byHand.turn),
    elevation: own.elevation + MathUtils.degToRad(byHand.tilt),
    distance: (own.distance * 100) / byHand.zoom,
  };
}

/**
 * How far the camera at `now` was moved from `own`, its place by itself.
 * Null when it is where it would be anyway, give or take what nobody would see.
 */
export function byHandBetween(own: Orbit, now: Orbit): ByHand | null {
  if (!(own.distance > 0) || !(now.distance > 0)) return null;
  const zoom = MathUtils.clamp(
    Math.round((own.distance / now.distance) * 100),
    MIN_ZOOM,
    MAX_ZOOM,
  );
  const byHand = {
    turn: MathUtils.clamp(
      Math.round(MathUtils.radToDeg(now.azimuth - own.azimuth)),
      -MAX_TURN,
      MAX_TURN,
    ),
    tilt: MathUtils.clamp(
      Math.round(MathUtils.radToDeg(now.elevation - own.elevation)),
      -MAX_TILT,
      MAX_TILT,
    ),
    // Within a few percent the picture is the same, and the camera never quite stops gliding.
    zoom: Math.abs(zoom - 100) < 3 ? 100 : zoom,
  };
  // `+ 0`: rounding a little under nothing gives a zero with a minus sign.
  byHand.turn += 0;
  byHand.tilt += 0;
  return byHand.turn === 0 && byHand.tilt === 0 && byHand.zoom === 100 ? null : byHand;
}

/** What a view is of, in words: for the picture of it, and for whoever it is sent to. */
export interface ViewWords {
  /** What is open: a storyline's name, an entry's headline, a tag, or the tree's name. */
  title: string;
  /** What kind of thing that is, and where it stands. */
  detail: string;
}

/** The name of a tree, as the header has it. */
export function treeName(tree: Pick<TreeSnapshot, 'realm' | 'personal'>): string {
  if (tree.personal) return tree.personal.title;
  return tree.realm ? REALMS[tree.realm].name : 'Now';
}

function treeWords(tree: Pick<TreeSnapshot, 'realm' | 'personal'>): string {
  const { personal } = tree;
  if (personal) {
    if (personal.published) {
      return personal.sharedBy ? `A tree published by @${personal.sharedBy}` : 'A published tree';
    }
    return personal.sharedBy ? `@${personal.sharedBy}’s own tree` : 'A personal tree';
  }
  return tree.realm ? REALMS[tree.realm].about : 'The tree of what’s happening';
}

const entriesWord = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;

/**
 * Says what a view shows, from the tree it is on. `fallback` is the title to
 * use for something the tree does not draw, such as an older entry of a long
 * storyline.
 */
export function describeView(
  tree: Pick<TreeSnapshot, 'realm' | 'personal' | 'branches' | 'tags'>,
  focus: Focus,
  fallback?: string,
): ViewWords {
  const on = tree.personal ? tree.personal.title : `the ${treeName(tree)} tree`;
  if (focus.kind === 'tag') {
    const count = tree.tags.find((tag) => tag.slug === focus.slug)?.branchCount;
    return {
      title: `#${focus.slug}`,
      detail: `Tag on ${on}${count ? ` · ${count} ${count === 1 ? 'storyline' : 'storylines'}` : ''}`,
    };
  }
  if (focus.kind === 'branch') {
    const branch = tree.branches.find((candidate) => candidate.slug === focus.slug);
    return {
      title: branch?.title ?? fallback ?? 'A storyline',
      detail: `Storyline on ${on}${branch ? ` · ${entriesWord(branch.nodeCount)}` : ''}`,
    };
  }
  if (focus.kind === 'node') {
    for (const branch of tree.branches) {
      const node = branch.nodes.find((candidate) => candidate.id === focus.id);
      if (node) return { title: node.headline, detail: `${branch.title} · on ${on}` };
    }
    const branch = tree.branches.find((candidate) => candidate.slug === focus.slug);
    return {
      title: fallback ?? 'An entry',
      detail: branch ? `${branch.title} · on ${on}` : `An entry on ${on}`,
    };
  }
  return { title: treeName(tree), detail: treeWords(tree) };
}
