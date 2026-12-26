import type { BranchSummary, TreeSnapshot } from '@yggdrasil/shared';
import {
  byHandBetween,
  describeView,
  draws,
  focusFromPath,
  isTreeView,
  linkLimit,
  movedByHand,
  orbitOf,
  queryOf,
  readByHand,
  readShared,
  sharePath,
  shareQuery,
  standAt,
  treeNamedBy,
  type Focus,
} from '@yggdrasil/tree';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

const branch = (slug: string, realm: BranchSummary['realm'], written = false): BranchSummary => ({
  id: slug,
  slug,
  title: slug.toUpperCase(),
  color: '#5bd6a0',
  realm,
  written,
  status: 'active',
  tags: [],
  nodeCount: 2,
  watcherCount: 0,
  updates7d: 0,
  lastActivityAt: '2026-12-01T12:00:00.000Z',
  headNodeId: `${slug}-2`,
  attachToNodeId: null,
  nodes: [
    { id: `${slug}-2`, seq: 2, headline: `${slug} today`, occurredOn: '2026-12-02' },
    { id: `${slug}-1`, seq: 1, headline: `${slug} before`, occurredOn: '2026-12-01' },
  ],
});

const snapshot = (over: Partial<TreeSnapshot>): TreeSnapshot => ({
  generatedAt: '2026-12-01T12:00:00.000Z',
  provenance: [],
  realm: null,
  personal: null,
  realms: [],
  branches: [branch('oil', 'economy'), branch('chips', 'technology')],
  influences: [],
  crossings: [],
  crossLinks: [],
  tags: [{ slug: 'energy', name: 'Energy', branchCount: 2 }],
  ...over,
});

const NOW = snapshot({});
const ECONOMY = snapshot({ realm: 'economy', branches: [branch('oil', 'economy')] });
const personal = (published: boolean) =>
  snapshot({
    personal: {
      id: 'tree1',
      title: 'What I follow',
      updatedAt: '2026-12-01T12:00:00.000Z',
      sharedBy: published ? 'ivy' : null,
      published,
    },
    branches: [branch('oil', 'economy'), branch('diary', null, true)],
  });

/** The address a page has, and what a link made on it says. */
const linkOn = (address: string, tree: TreeSnapshot, byHand = null as Parameters<typeof shareQuery>[3]) => {
  const [pathname, search = ''] = address.split('?');
  return shareQuery(pathname, queryOf(search), tree, byHand);
};

describe('what a shared link adds to an address', () => {
  it('adds nothing when the address opens on the tree on screen', () => {
    expect(linkOn('/', NOW)).toEqual([]);
    expect(linkOn('/r/economy', ECONOMY)).toEqual([]);
    expect(linkOn('/t/energy?realm=economy', ECONOMY)).toEqual([]);
    expect(linkOn('/y/tree1/b/diary', personal(false))).toEqual([]);
    expect(linkOn('/c/tree1', personal(true))).toEqual([]);
  });

  it('leaves a storyline on its own realm’s tree unnamed, since it opens there', () => {
    expect(linkOn('/b/oil', ECONOMY)).toEqual([]);
    expect(linkOn('/n/oil-1', ECONOMY)).toEqual([]);
  });

  it('names the Now tree behind a storyline, which would open on its realm’s', () => {
    expect(linkOn('/b/oil', NOW)).toEqual([['on', 'now']]);
    expect(linkOn('/n/oil-2', NOW)).toEqual([['on', 'now']]);
    expect(linkOn('/t/energy?realm=economy', NOW)).toEqual([['on', 'now']]);
  });

  it('names a personal tree behind a public storyline pinned to it', () => {
    expect(linkOn('/b/oil', personal(false))).toEqual([['on', 'y.tree1']]);
    expect(linkOn('/b/oil', personal(true))).toEqual([['on', 'c.tree1']]);
  });

  it('names the realm when the tree on screen cannot say whose the entry is', () => {
    expect(linkOn('/n/an-old-entry', ECONOMY)).toEqual([['on', 'economy']]);
  });

  it('does not name the public tree that stands in for a personal one nobody could show', () => {
    expect(linkOn('/y/tree1', NOW)).toEqual([]);
  });

  it('says how the camera was moved, leaving out what was not', () => {
    expect(linkOn('/', NOW, { turn: 24, tilt: 0, zoom: 160 })).toEqual([
      ['turn', '24'],
      ['zoom', '160'],
    ]);
    expect(linkOn('/b/oil', NOW, { turn: 0, tilt: -6, zoom: 100 })).toEqual([
      ['on', 'now'],
      ['tilt', '-6'],
    ]);
  });
});

describe('the address the app makes for a view', () => {
  const at = (focus: Focus, tree: TreeSnapshot) => sharePath(focus, tree, null);

  it('is the one the website has for it', () => {
    expect(at({ kind: 'tree' }, NOW)).toBe('/');
    expect(at({ kind: 'tree' }, ECONOMY)).toBe('/r/economy');
    expect(at({ kind: 'tree' }, personal(false))).toBe('/y/tree1');
    expect(at({ kind: 'tree' }, personal(true))).toBe('/c/tree1');
    expect(at({ kind: 'branch', slug: 'oil' }, ECONOMY)).toBe('/b/oil');
    expect(at({ kind: 'branch', slug: 'oil' }, NOW)).toBe('/b/oil?on=now');
    expect(at({ kind: 'node', id: 'oil-1' }, NOW)).toBe('/n/oil-1?on=now');
    expect(at({ kind: 'tag', slug: 'energy' }, ECONOMY)).toBe('/t/energy?realm=economy');
    expect(at({ kind: 'tag', slug: 'energy' }, NOW)).toBe('/t/energy');
    expect(at({ kind: 'tag', slug: 'energy' }, personal(true))).toBe('/t/energy?on=c.tree1');
  });

  it('reads what a person wrote through the tree it is on', () => {
    expect(at({ kind: 'branch', slug: 'diary', treeId: 'tree1' }, personal(false))).toBe(
      '/y/tree1/b/diary',
    );
    expect(
      at({ kind: 'node', id: 'diary-1', slug: 'diary', treeId: 'tree1', published: true }, personal(true)),
    ).toBe('/c/tree1/b/diary/n/diary-1');
  });

  it('comes back as the same view', () => {
    const views: Array<[Focus, TreeSnapshot]> = [
      [{ kind: 'tree' }, ECONOMY],
      [{ kind: 'branch', slug: 'oil' }, NOW],
      [{ kind: 'node', id: 'oil-1' }, personal(true)],
      [{ kind: 'tag', slug: 'energy' }, ECONOMY],
      [{ kind: 'branch', slug: 'diary', treeId: 'tree1' }, personal(false)],
    ];
    for (const [focus, tree] of views) {
      const byHand = { turn: -31, tilt: 12, zoom: 240 };
      const [pathname, search = ''] = sharePath(focus, tree, byHand).split('?');
      const read = readShared(pathname, queryOf(search));
      expect(read.focus).toEqual(focus);
      expect(read.byHand).toEqual(byHand);
      const { personal: mark, realm } = tree;
      expect(read.tree).toEqual(
        mark
          ? { kind: 'personal', id: mark.id, published: mark.published }
          : realm
            ? { kind: 'realm', realm }
            : { kind: 'now' },
      );
    }
  });
});

describe('reading a link', () => {
  it('leaves the tree to a public storyline unless the link names one', () => {
    expect(readShared('/b/oil', queryOf('')).tree).toBeNull();
    expect(readShared('/b/oil', queryOf('?on=now')).tree).toEqual({ kind: 'now' });
    expect(readShared('/n/oil-1', queryOf('on=y.tree1')).tree).toEqual({
      kind: 'personal',
      id: 'tree1',
      published: false,
    });
  });

  it('takes `on` over the realm a tag was reached from', () => {
    expect(treeNamedBy('/t/energy', queryOf('realm=economy'))).toEqual({
      kind: 'realm',
      realm: 'economy',
    });
    expect(readShared('/t/energy', queryOf('realm=economy&on=now')).tree).toEqual({ kind: 'now' });
  });

  it('ignores what names nothing', () => {
    expect(readShared('/b/oil', queryOf('on=nowhere')).tree).toBeNull();
    expect(readShared('/b/oil', queryOf('on=y.')).tree).toBeNull();
    expect(readShared('/b/oil', queryOf('on=y.a/b')).tree).toBeNull();
    expect(readShared('/b/oil', queryOf('on=toString')).tree).toBeNull();
    expect(treeNamedBy('/r/atlantis', queryOf(''))).toEqual({ kind: 'now' });
    expect(readByHand(queryOf('turn=left&zoom=1e3&tilt=3.5'))).toBeNull();
    expect(readByHand(queryOf('turn=%zz'))).toBeNull();
  });

  it('keeps the camera within what the controls allow', () => {
    expect(readByHand(queryOf('turn=9999&tilt=-9999&zoom=1'))).toEqual({
      turn: 115,
      tilt: -60,
      zoom: 20,
    });
    expect(readByHand(queryOf('zoom=100&turn=0'))).toBeNull();
    expect(readByHand(queryOf('zoom=150'))).toEqual({ turn: 0, tilt: 0, zoom: 150 });
  });

  it('knows a view of a tree from a list or a form', () => {
    for (const path of ['/', '/r/war', '/b/oil', '/n/oil-1', '/t/energy', '/y/t1', '/c/t1/b/x/n/y']) {
      expect(isTreeView(path)).toBe(true);
    }
    for (const path of ['/c', '/moderation', '/delete-account', '/b', '/b/oil/opengraph-image']) {
      expect(isTreeView(path)).toBe(false);
    }
  });

  it('says whether a tree draws what the link has open', () => {
    expect(draws(ECONOMY, focusFromPath('/b/oil'))).toBe(true);
    expect(draws(ECONOMY, focusFromPath('/b/chips'))).toBe(false);
    expect(draws(ECONOMY, focusFromPath('/n/oil-1'))).toBe(true);
    expect(draws(ECONOMY, focusFromPath('/n/chips-1'))).toBe(false);
    expect(draws(ECONOMY, focusFromPath('/t/energy'))).toBe(true);
    expect(draws(ECONOMY, focusFromPath('/t/space'))).toBe(false);
    expect(draws(ECONOMY, focusFromPath('/'))).toBe(true);
  });
});

describe('the camera moved by hand', () => {
  const own = orbitOf({ position: new Vector3(3, 1, 9), target: new Vector3(0, 2, 0) });

  it('is found again from where the camera ended up', () => {
    const byHand = { turn: 37, tilt: -9, zoom: 180 };
    expect(byHandBetween(own, movedByHand(own, byHand))).toEqual(byHand);
  });

  it('is nothing when the camera is where it stands by itself, or as good as', () => {
    expect(byHandBetween(own, own)).toBeNull();
    expect(
      byHandBetween(own, {
        azimuth: own.azimuth - 0.005,
        elevation: own.elevation + 0.004,
        distance: own.distance * 1.02,
      }),
    ).toBeNull();
    expect(movedByHand(own, null)).toBe(own);
  });

  it('stands the camera where the orbit says', () => {
    const target = new Vector3(0, 2, 0);
    const position = new Vector3(3, 1, 9);
    expect(standAt(target, orbitOf({ position, target })).distanceTo(position)).toBeLessThan(1e-9);
  });

  it('twice as close is half as far', () => {
    expect(movedByHand(own, { turn: 0, tilt: 0, zoom: 200 }).distance).toBeCloseTo(own.distance / 2);
  });
});

describe('what a view is called', () => {
  it('names what is open and the tree it is on', () => {
    expect(describeView(ECONOMY, { kind: 'tree' })).toEqual({
      title: 'Economy',
      detail: 'Markets, energy, trade and economic policy',
    });
    expect(describeView(NOW, { kind: 'branch', slug: 'oil' })).toEqual({
      title: 'OIL',
      detail: 'Storyline on the Now tree · 2 entries',
    });
    expect(describeView(ECONOMY, { kind: 'node', id: 'oil-1' })).toEqual({
      title: 'oil before',
      detail: 'OIL · on the Economy tree',
    });
    expect(describeView(personal(true), { kind: 'tag', slug: 'energy' })).toEqual({
      title: '#energy',
      detail: 'Tag on What I follow · 2 storylines',
    });
    expect(describeView(personal(true), { kind: 'tree' })).toEqual({
      title: 'What I follow',
      detail: 'A tree published by @ivy',
    });
  });

  it('falls back on the page’s own title for what the tree does not draw', () => {
    expect(describeView(ECONOMY, { kind: 'node', id: 'long-ago' }, 'An older entry').title).toBe(
      'An older entry',
    );
  });
});

describe('who a link opens for', () => {
  it('is everybody for what is public or published', () => {
    expect(linkLimit(NOW, '/b/oil')).toBeNull();
    expect(linkLimit(personal(true), '/c/tree1')).toBeNull();
  });

  it('is only the people a personal tree is shared with', () => {
    expect(linkLimit(personal(false), '/y/tree1/b/diary')).toBe(
      'This is your own tree: the link opens it only for the people it is shared with.',
    );
  });

  it('says that others get a public storyline on its own tree', () => {
    expect(linkLimit(personal(false), '/b/oil')).toBe(
      'People who cannot see What I follow get this on its realm’s own tree instead.',
    );
  });
});
