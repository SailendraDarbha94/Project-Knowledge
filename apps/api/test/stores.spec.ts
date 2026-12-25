import { randomBytes, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  DELETED_SIGN_IN_MS,
  MemoryAccountStore,
  type Account,
  type AccountStore,
} from '../src/accounts/account-store.js';
import { FirestoreAccountStore } from '../src/accounts/firestore-account-store.js';
import { ContentIndex } from '../src/db/content-index.js';
import { MemoryContentStore, type ContentStore } from '../src/db/content-store.js';
import { toContent, type Content, type Storyline } from '../src/db/content.js';
import { ContentService } from '../src/db/content.service.js';
import { FirestoreContentStore } from '../src/db/firestore-content-store.js';
import { demoGraph } from '../src/db/seed-data.js';
import { FirestoreProposalStore } from '../src/proposals/firestore-proposal-store.js';
import {
  MemoryProposalStore,
  type ProposalStore,
  type StoredProposal,
} from '../src/proposals/proposal-store.js';
import { FirestoreReportStore } from '../src/trees/firestore-report-store.js';
import { FirestoreTreeStore } from '../src/trees/firestore-tree-store.js';
import {
  MemoryReportStore,
  type ReportStore,
  type StoredReport,
} from '../src/trees/report-store.js';
import {
  MemoryTreeStore,
  type StoredInvite,
  type StoredNode,
  type StoredNodeText,
  type StoredStoryline,
  type StoredTree,
  type TreeStore,
} from '../src/trees/tree-store.js';

/*
 * The same expectations for both kinds of store. The in-memory ones always
 * run. The Firestore ones need its emulator, which needs Java, so they run
 * only under `pnpm test:firestore` and are reported as skipped otherwise.
 */
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

/** A Firestore that no other test has written to: the emulator keeps each project apart. */
function freshFirestore() {
  const app = initializeApp(
    { projectId: `demo-test-${randomBytes(6).toString('hex')}` },
    randomUUID(),
  );
  return { app, db: getFirestore(app) };
}

const bySlug = (storylines: readonly Storyline[]) =>
  [...storylines].sort((a, b) => (a.slug < b.slug ? -1 : 1));

const content = toContent(demoGraph);
const [first, second] = bySlug(content.storylines);

const withStorylines = (change: (storylines: Storyline[]) => Storyline[]): Content => ({
  ...content,
  storylines: change([...content.storylines]),
});

function contentStoreContract(open: () => Promise<ContentStore>) {
  let store: ContentStore;

  beforeEach(async () => {
    store = await open();
    await store.replace(content);
  });

  it('hands back exactly what was stored', async () => {
    const loaded = await store.load();
    expect(bySlug(loaded.content.storylines)).toEqual(bySlug(content.storylines));
    expect(loaded.content.tags).toEqual(content.tags);
    expect(loaded.content.influences).toEqual(content.influences);
    expect(loaded.content.authors).toEqual(content.authors);
    expect([...loaded.revisions.keys()].sort()).toEqual(
      content.storylines.map((s) => s.slug).sort(),
    );
  });

  it('answers with the same object while nothing has changed', async () => {
    const loaded = await store.load();
    expect(await store.load(loaded)).toBe(loaded);
  });

  it('leaves identical storylines alone when asked to store them again', async () => {
    const report = await store.replace(content);
    expect(report.written).toEqual([]);
    expect(report.removed).toEqual([]);
    expect(report.unchanged).toHaveLength(content.storylines.length);
  });

  it('reads again only the storyline that changed', async () => {
    const before = await store.load();
    const report = await store.replace(
      withStorylines((all) =>
        all.map((s) => (s.slug === first.slug ? { ...s, title: 'A new title' } : s)),
      ),
    );
    expect(report.written).toEqual([first.slug]);

    const after = await store.load(before);
    expect(after).not.toBe(before);
    expect(after.version).not.toBe(before.version);
    const find = (loaded: typeof after, slug: string) =>
      loaded.content.storylines.find((s) => s.slug === slug);
    expect(find(after, first.slug)?.title).toBe('A new title');
    // An untouched storyline is the very object from before: it was not read again.
    expect(find(after, second.slug)).toBe(find(before, second.slug));
  });

  it('drops the nodes a storyline no longer has', async () => {
    const shorter = { ...first, nodes: first.nodes.slice(0, -1) };
    await store.replace(
      withStorylines((all) => all.map((s) => (s.slug === first.slug ? shorter : s))),
    );
    const loaded = await store.load();
    expect(loaded.content.storylines.find((s) => s.slug === first.slug)?.nodes).toEqual(
      shorter.nodes,
    );
  });

  it('removes storylines that are no longer wanted', async () => {
    const report = await store.replace(
      withStorylines((all) => all.filter((s) => s.slug !== first.slug)),
    );
    expect(report.removed).toEqual([first.slug]);

    const loaded = await store.load();
    expect(loaded.content.storylines.map((s) => s.slug)).not.toContain(first.slug);
    expect(loaded.content.storylines).toHaveLength(content.storylines.length - 1);
  });

  it('lets the API pick up a change without a restart', async () => {
    const service = new ContentService(store);
    await service.onModuleInit();
    expect(service.current().storyline(first.slug)?.title).toBe(first.title);

    await store.replace(
      withStorylines((all) =>
        all.map((s) => (s.slug === first.slug ? { ...s, title: 'Changed' } : s)),
      ),
    );
    await service.refresh();
    expect(service.current().storyline(first.slug)?.title).toBe('Changed');
  });
}

function accountStoreContract(open: () => Promise<AccountStore>) {
  let store: AccountStore;
  let counter = 0;

  const account = (uid: string, handle: string): Account => ({
    id: randomUUID(),
    firebaseUid: uid,
    handle,
    emailVerified: false,
    trustPoints: 100,
    nodeOrder: 'newest_at_trunk',
    sparkles: true,
    // Whole milliseconds, as an ISO date keeps them.
    createdAt: new Date(1_800_000_000_000 + counter++),
  });

  beforeEach(async () => {
    store = await open();
  });

  it('finds an account it stored and nothing else', async () => {
    const ada = account('uid-ada', 'ada');
    expect(await store.create(ada)).toEqual(ada);
    expect(await store.findByUid('uid-ada')).toEqual(ada);
    expect(await store.findByUid('uid-nobody')).toBeNull();
  });

  it('keeps the first account when the same sign-in is stored twice', async () => {
    const ada = account('uid-ada', 'ada');
    await store.create(ada);
    expect(await store.create(account('uid-ada', 'another'))).toEqual(ada);
    // The handle offered the second time was not used up.
    expect(await store.create(account('uid-grace', 'another'))).not.toBeNull();
  });

  it('finds accounts by handle, and by id', async () => {
    const ada = account('uid-ada', 'ada');
    const grace = account('uid-grace', 'grace');
    await store.create(ada);
    await store.create(grace);
    await store.reserveHandles(['mimir']);

    expect(await store.findByHandle('ada')).toEqual(ada);
    expect(await store.findByHandle('nobody')).toBeNull();
    expect(await store.findByHandle('mimir')).toBeNull();
    // By the handle it goes by now, not the one it had.
    await store.rename('uid-ada', 'countess');
    expect(await store.findByHandle('ada')).toBeNull();
    expect((await store.findByHandle('countess'))?.id).toBe(ada.id);

    // More ids than one Firestore query takes, most of them nobody's.
    const ids = [grace.id, ...Array.from({ length: 40 }, () => randomUUID()), ada.id, grace.id];
    const found = await store.findByIds(ids);
    expect(found.map((each) => each.handle).sort()).toEqual(['countess', 'grace']);
    expect(await store.findByIds([])).toEqual([]);
  });

  it('creates one account when the first requests arrive together', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, n) => store.create(account('uid-linus', `linus_${n}`))),
    );
    expect(new Set(results.map((result) => result?.id)).size).toBe(1);
    expect((await store.findByUid('uid-linus'))?.id).toBe(results[0]?.id);
  });

  it('refuses a handle somebody holds', async () => {
    await store.create(account('uid-ada', 'ada'));
    expect(await store.create(account('uid-grace', 'ada'))).toBeNull();
    expect(await store.findByUid('uid-grace')).toBeNull();
  });

  it('renames, and frees the handle that was given up', async () => {
    await store.create(account('uid-ada', 'ada'));
    await store.create(account('uid-grace', 'grace'));

    expect((await store.rename('uid-ada', 'countess'))?.handle).toBe('countess');
    expect((await store.findByUid('uid-ada'))?.handle).toBe('countess');
    // Keeping the handle you have is not a conflict; taking someone else's is.
    expect((await store.rename('uid-ada', 'countess'))?.handle).toBe('countess');
    expect(await store.rename('uid-grace', 'countess')).toBeNull();
    expect((await store.rename('uid-grace', 'ada'))?.handle).toBe('ada');
  });

  it('lets only one of two people win the same handle', async () => {
    await store.create(account('uid-ada', 'ada'));
    await store.create(account('uid-grace', 'grace'));
    const results = await Promise.all([
      store.rename('uid-ada', 'wanted'),
      store.rename('uid-grace', 'wanted'),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('keeps reserved handles from being claimed, without taking one from its holder', async () => {
    await store.create(account('uid-ada', 'ada'));
    await store.reserveHandles(['mimir', 'ada']);

    expect(await store.create(account('uid-grace', 'mimir'))).toBeNull();
    expect(await store.rename('uid-ada', 'mimir')).toBeNull();
    expect((await store.findByUid('uid-ada'))?.handle).toBe('ada');
  });

  it('records that an email address was confirmed', async () => {
    const ada = account('uid-ada', 'ada');
    await store.create(ada);
    expect(await store.setEmailVerified('uid-ada', true)).toEqual({ ...ada, emailVerified: true });
    expect((await store.findByUid('uid-ada'))?.emailVerified).toBe(true);
  });

  it('keeps the chosen branch order', async () => {
    const ada = account('uid-ada', 'ada');
    await store.create(ada);
    expect(await store.setNodeOrder('uid-ada', 'newest_at_tip')).toEqual({
      ...ada,
      nodeOrder: 'newest_at_tip',
    });
    expect((await store.findByUid('uid-ada'))?.nodeOrder).toBe('newest_at_tip');
  });

  it('keeps the sparkles switched off', async () => {
    const ada = account('uid-ada', 'ada');
    await store.create(ada);
    expect(await store.setSparkles('uid-ada', false)).toEqual({ ...ada, sparkles: false });
    expect((await store.findByUid('uid-ada'))?.sparkles).toBe(false);
  });

  it('deletes an account, frees its handle and remembers the sign-in', async () => {
    await store.create(account('uid-ada', 'ada'));
    const grace = account('uid-grace', 'grace');
    await store.create(grace);
    expect(await store.wasDeleted('uid-ada')).toBe(false);

    await store.delete('uid-ada');
    expect(await store.findByUid('uid-ada')).toBeNull();
    expect(await store.wasDeleted('uid-ada')).toBe(true);
    expect(await store.findByUid('uid-grace')).toEqual(grace);
    expect(await store.wasDeleted('uid-grace')).toBe(false);
    expect((await store.rename('uid-grace', 'ada'))?.handle).toBe('ada');

    // Asked again, it leaves whoever holds the handle now alone.
    await store.delete('uid-ada');
    expect((await store.findByUid('uid-grace'))?.handle).toBe('ada');
  });

  it('does not mind deleting an account that never was', async () => {
    await store.delete('uid-nobody');
    expect(await store.wasDeleted('uid-nobody')).toBe(false);
  });
}

describe('content kept in memory', () => {
  contentStoreContract(async () => new MemoryContentStore({ ...content, storylines: [] }));
});

describe('accounts kept in memory', () => {
  accountStoreContract(async () => new MemoryAccountStore());

  it('forgets a deleted sign-in after a day, once another is deleted', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const store = new MemoryAccountStore();
      const person = (uid: string, handle: string): Account => ({
        id: randomUUID(),
        firebaseUid: uid,
        handle,
        emailVerified: true,
        trustPoints: 100,
        nodeOrder: 'newest_at_trunk',
        sparkles: true,
        createdAt: new Date(),
      });
      await store.create(person('uid-ada', 'ada'));
      await store.create(person('uid-grace', 'grace'));
      await store.delete('uid-ada');
      vi.setSystemTime(Date.now() + DELETED_SIGN_IN_MS + 1000);
      await store.delete('uid-grace');
      expect(await store.wasDeleted('uid-ada')).toBe(false);
      expect(await store.wasDeleted('uid-grace')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe.skipIf(!emulator)('content kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  contentStoreContract(async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    return new FirestoreContentStore(db);
  });

  it('serves the other storylines when one of them is damaged', async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    const store = new FirestoreContentStore(db);
    await store.replace(content);
    // As if someone had edited the document by hand in the console.
    await db.collection('storylines').doc(first.slug).update({ status: 'paused' });

    const loaded = await store.load();
    expect(loaded.content.storylines.map((s) => s.slug)).not.toContain(first.slug);
    expect(loaded.content.storylines).toHaveLength(content.storylines.length - 1);
    // The index copes with links into the storyline that could not be read.
    expect(() => new ContentIndex(loaded.content)).not.toThrow();
    // And the next check tries again instead of settling for the gap.
    expect(await store.load(loaded)).not.toBe(loaded);
  });
});

describe.skipIf(!emulator)('accounts kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  it('reads an account stored before its preferences existed', async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    await db.collection('users').doc('uid-old').set({
      id: randomUUID(),
      handle: 'old_timer',
      emailVerified: true,
      trustPoints: 100,
      createdAt: new Date().toISOString(),
    });
    const store = new FirestoreAccountStore(db);
    expect((await store.findByUid('uid-old'))?.nodeOrder).toBe('newest_at_trunk');
    expect((await store.findByUid('uid-old'))?.sparkles).toBe(true);
    expect((await store.setNodeOrder('uid-old', 'newest_at_tip')).nodeOrder).toBe('newest_at_tip');
    expect((await store.setSparkles('uid-old', false)).sparkles).toBe(false);
  });

  it('forgets a deleted sign-in after a day, once another is deleted', async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    const ago = (ms: number) => ({ deletedAt: new Date(Date.now() - ms).toISOString() });
    await db.collection('deletedSignIns').doc('uid-old').set(ago(DELETED_SIGN_IN_MS + 60_000));
    await db.collection('deletedSignIns').doc('uid-new').set(ago(60_000));
    await db.collection('users').doc('uid-ada').set({
      id: randomUUID(),
      handle: 'ada',
      emailVerified: true,
      trustPoints: 100,
      createdAt: new Date().toISOString(),
    });

    const store = new FirestoreAccountStore(db);
    await store.delete('uid-ada');
    expect(await store.wasDeleted('uid-old')).toBe(false);
    expect(await store.wasDeleted('uid-new')).toBe(true);
    expect(await store.wasDeleted('uid-ada')).toBe(true);
    // The note about it holds a time and nothing else.
    const note = await db.collection('deletedSignIns').doc('uid-ada').get();
    expect(Object.keys(note.data()!)).toEqual(['deletedAt']);
  });

  accountStoreContract(async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    return new FirestoreAccountStore(db);
  });
});

function proposalStoreContract(open: () => Promise<ProposalStore>) {
  let store: ProposalStore;
  beforeEach(async () => {
    store = await open();
  });

  const proposal = (authorId: string, status: StoredProposal['status'] = 'open'): StoredProposal => ({
    id: randomUUID(),
    status,
    authorId,
    authorHandle: 'ada',
    storylineSlug: first.slug,
    baseNodeId: first.nodes.at(-1)!.id,
    baseUpdatedAt: first.nodes.at(-1)!.updatedAt,
    change: {
      kind: 'add_to_head',
      points: [{ date: '2026-12-01', text: 'Something new.', sourceUrl: 'https://example.org/a' }],
    },
    createdAt: new Date().toISOString(),
  });

  it('counts only the open proposals of the author asked about', async () => {
    const ada = randomUUID();
    expect(await store.countOpenBy(ada)).toBe(0);
    await store.create(proposal(ada));
    await store.create(proposal(ada));
    await store.create(proposal(ada, 'rejected'));
    await store.create(proposal(randomUUID()));
    expect(await store.countOpenBy(ada)).toBe(2);
  });

  it('never overwrites a proposal', async () => {
    const one = proposal(randomUUID());
    await store.create(one);
    await expect(store.create(one)).rejects.toThrow();
  });

  it('deletes everything an author sent, whatever became of it, and nobody else’s', async () => {
    const ada = randomUUID();
    const grace = randomUUID();
    const rejected = proposal(ada, 'rejected');
    for (const each of [proposal(ada), rejected, proposal(grace)]) await store.create(each);
    await store.deleteAllBy(ada);
    expect(await store.countOpenBy(ada)).toBe(0);
    expect(await store.countOpenBy(grace)).toBe(1);
    // Its id is free again, so the decided one is gone too and not just uncounted.
    await store.create(rejected);
    await store.deleteAllBy(randomUUID());
    expect(await store.countOpenBy(grace)).toBe(1);
  });
}

describe('proposals kept in memory', () => {
  proposalStoreContract(async () => new MemoryProposalStore());
});

describe.skipIf(!emulator)('proposals kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  proposalStoreContract(async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    return new FirestoreProposalStore(db);
  });
});

function treeStoreContract(open: () => Promise<TreeStore>) {
  let store: TreeStore;
  beforeEach(async () => {
    store = await open();
  });

  let made = 0;
  const tree = (ownerId: string, title = 'Mine'): StoredTree => {
    // Each a second after the last, so "oldest first" has something to go on.
    const at = new Date(Date.UTC(2026, 11, 1, 0, 0, made++)).toISOString();
    return {
      id: randomUUID(),
      ownerId,
      title,
      slugs: [],
      storylines: [],
      readerIds: [],
      unseenBy: [],
      invites: [],
      createdAt: at,
      updatedAt: at,
    };
  };

  const invite = (email: string): StoredInvite => ({
    id: randomUUID(),
    email,
    invitedAt: '2026-12-01T00:00:00.000Z',
    seen: false,
    declined: false,
  });
  const entry = (headline: string, causes: string[] = []): StoredNode => ({
    id: randomUUID(),
    headline,
    occurredOn: '2026-12-01',
    occurredUntil: null,
    causes,
  });
  const storyline = (...nodes: StoredNode[]): StoredStoryline => ({
    id: randomUUID(),
    title: 'Written',
    color: '#ffcf7a',
    status: 'active',
    nodes,
  });
  const textOf = (node: StoredNode, words = 'What happened'): StoredNodeText => ({
    id: node.id,
    points: [{ date: null, text: words, sourceUrl: null }],
    causeNotes: node.causes.map((nodeId) => ({ nodeId, note: 'Because' })),
    updatedAt: '2026-12-01T00:00:00.000Z',
  });

  it('hands back exactly what was stored, and nothing for an id it does not hold', async () => {
    const mine: StoredTree = {
      ...tree(randomUUID()),
      slugs: ['b', 'a'],
      storylines: [storyline(entry('One'), entry('Two', [randomUUID()]))],
      readerIds: [randomUUID(), randomUUID()],
      unseenBy: [randomUUID()],
      invites: [invite('bea@example.com')],
    };
    expect(await store.create(mine, 3)).toEqual(mine);
    expect(await store.find(mine.id)).toEqual(mine);
    expect(await store.find(randomUUID())).toBeNull();
  });

  it('lists only the owner’s trees, oldest first', async () => {
    const ada = randomUUID();
    const one = tree(ada, 'One');
    const other = tree(randomUUID(), 'Somebody else’s');
    const two = tree(ada, 'Two');
    for (const each of [two, other, one]) await store.create(each, 3);
    expect(await store.listByOwner(ada)).toEqual([one, two]);
    expect(await store.listByOwner(randomUUID())).toEqual([]);
  });

  it('stops at the limit, for that owner only', async () => {
    const ada = randomUUID();
    expect(await store.create(tree(ada), 2)).not.toBeNull();
    expect(await store.create(tree(ada), 2)).not.toBeNull();
    expect(await store.create(tree(ada), 2)).toBeNull();
    expect(await store.create(tree(randomUUID()), 2)).not.toBeNull();
    expect(await store.listByOwner(ada)).toHaveLength(2);
  });

  it('keeps to the limit when the requests arrive together', async () => {
    const ada = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => store.create(tree(ada), 3)),
    );
    expect(results.filter((result) => result !== null)).toHaveLength(3);
    expect(await store.listByOwner(ada)).toHaveLength(3);
  });

  it('changes a tree in one step, and stores nothing when the change is refused', async () => {
    const mine = tree(randomUUID());
    await store.create(mine, 3);

    const changed = await store.update(mine.id, (stored) => ({
      ...stored,
      title: 'Renamed',
      slugs: ['a'],
    }));
    expect(changed).toEqual({ ...mine, title: 'Renamed', slugs: ['a'] });
    expect(await store.find(mine.id)).toEqual(changed);

    await expect(
      store.update(mine.id, () => {
        throw new Error('refused');
      }),
    ).rejects.toThrow('refused');
    expect(await store.find(mine.id)).toEqual(changed);

    expect(await store.update(randomUUID(), (stored) => stored)).toBeNull();
  });

  // Firestore makes one of two changes to the same tree wait for the other,
  // and its emulator takes its time over that.
  it('loses no pin when two are added at once', { timeout: 60_000 }, async () => {
    const mine = tree(randomUUID());
    await store.create(mine, 3);
    await Promise.all(
      ['a', 'b'].map((slug) =>
        store.update(mine.id, (stored) => ({ ...stored, slugs: [...stored.slugs, slug] })),
      ),
    );
    expect((await store.find(mine.id))!.slugs.sort()).toEqual(['a', 'b']);
  });

  it('deletes a tree, and does not mind when it is already gone', async () => {
    const mine = tree(randomUUID());
    await store.create(mine, 3);
    await store.delete(mine.id);
    expect(await store.find(mine.id)).toBeNull();
    expect(await store.listByOwner(mine.ownerId)).toEqual([]);
    await store.delete(mine.id);
  });

  it('keeps an entry’s text with the tree, and drops it when the entry goes', async () => {
    const mine = tree(randomUUID());
    await store.create(mine, 3);
    const [one, two] = [entry('One'), entry('Two', [randomUUID()])];

    const written = storyline(one);
    await store.update(mine.id, (stored) => ({ ...stored, storylines: [written] }), textOf(one));
    await store.update(
      mine.id,
      (stored) => ({ ...stored, storylines: [{ ...written, nodes: [one, two] }] }),
      textOf(two),
    );
    expect(await store.findNodeText(mine.id, one.id)).toEqual(textOf(one));
    expect(await store.findNodeText(mine.id, two.id)).toEqual(textOf(two));
    expect(await store.findNodeText(randomUUID(), one.id)).toBeNull();

    // New words for an entry replace its old ones, with the tree itself untouched.
    await store.update(mine.id, (stored) => stored, textOf(one, 'Said better'));
    expect((await store.findNodeText(mine.id, one.id))!.points[0].text).toBe('Said better');

    // A refused change stores no text either.
    await expect(
      store.update(
        mine.id,
        () => {
          throw new Error('refused');
        },
        textOf(one, 'Never kept'),
      ),
    ).rejects.toThrow('refused');
    expect((await store.findNodeText(mine.id, one.id))!.points[0].text).toBe('Said better');

    await store.update(mine.id, (stored) => ({
      ...stored,
      storylines: [{ ...written, nodes: [two] }],
    }));
    expect(await store.findNodeText(mine.id, one.id)).toBeNull();
    expect(await store.findNodeText(mine.id, two.id)).toEqual(textOf(two));

    await store.delete(mine.id);
    expect(await store.findNodeText(mine.id, two.id)).toBeNull();
  });

  it('lists the trees shared with an account, and no others', async () => {
    const bob = randomUUID();
    const shared = { ...tree(randomUUID(), 'Shared'), readerIds: [randomUUID(), bob] };
    const also = { ...tree(randomUUID(), 'Shared too'), readerIds: [bob] };
    for (const each of [shared, also, tree(randomUUID()), tree(bob)]) await store.create(each, 3);

    const listed = await store.listSharedWith(bob, 10);
    expect(listed.map((each) => each.title).sort()).toEqual(['Shared', 'Shared too']);
    expect(await store.listSharedWith(bob, 1)).toHaveLength(1);
    expect(await store.listSharedWith(randomUUID(), 10)).toEqual([]);
  });

  it('deletes every tree of one owner with what is written on it, and nobody else’s', async () => {
    const ada = randomUUID();
    const other = tree(randomUUID());
    const one = entry('One');
    const written = { ...tree(ada), storylines: [storyline(one)] };
    for (const each of [written, tree(ada), other]) await store.create(each, 3);
    await store.update(written.id, (stored) => stored, textOf(one));

    await store.deleteAllOf(ada);
    expect(await store.listByOwner(ada)).toEqual([]);
    expect(await store.findNodeText(written.id, one.id)).toBeNull();
    expect(await store.find(other.id)).toEqual(other);
    await store.deleteAllOf(ada);
  });

  it('takes an account off every tree shared with it, and nobody else', async () => {
    const [bob, cy] = [randomUUID(), randomUUID()];
    const both = { ...tree(randomUUID()), readerIds: [bob, cy], unseenBy: [cy, bob] };
    const one = { ...tree(randomUUID()), readerIds: [bob] };
    for (const each of [both, one]) await store.create(each, 3);

    await store.removeReader(bob);
    expect(await store.listSharedWith(bob, 10)).toEqual([]);
    expect(await store.find(both.id)).toEqual({ ...both, readerIds: [cy], unseenBy: [cy] });
    expect(await store.find(one.id)).toEqual({ ...one, readerIds: [] });
    // Nothing left to do is not an error.
    await store.removeReader(bob);
  });

  it('finds the trees that invited an address, and removes its invitations and no others', async () => {
    const [bea, cy] = ['bea@example.com', 'cy@example.com'];
    const both = { ...tree(randomUUID(), 'Both'), invites: [invite(bea), invite(cy)] };
    const later = tree(randomUUID(), 'Later');
    for (const each of [both, later, tree(randomUUID())]) await store.create(each, 3);
    await store.update(later.id, (stored) => ({ ...stored, invites: [invite(bea)] }));

    const inviting = await store.listInviting(bea, 10);
    expect(inviting.map((each) => each.title).sort()).toEqual(['Both', 'Later']);
    expect(await store.listInviting(bea, 1)).toHaveLength(1);
    expect(await store.listInviting('nobody@example.com', 10)).toEqual([]);

    await store.removeInvites(bea);
    expect(await store.listInviting(bea, 10)).toEqual([]);
    expect(await store.find(both.id)).toEqual({ ...both, invites: [both.invites[1]] });
    expect(await store.listInviting(cy, 10)).toHaveLength(1);
    await store.removeInvites(bea);
  });
}

describe('personal trees kept in memory', () => {
  treeStoreContract(async () => new MemoryTreeStore());
});

describe.skipIf(!emulator)('personal trees kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  treeStoreContract(async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    return new FirestoreTreeStore(db);
  });
});

function reportStoreContract(open: () => Promise<{ store: ReportStore; all: () => Promise<StoredReport[]> }>) {
  const report = (treeId: string, reporterId: string, reason: string): StoredReport => ({
    id: randomUUID(),
    treeId,
    treeTitle: 'Reported',
    ownerId: 'the-owner',
    reporterId,
    reason,
    status: 'open',
    createdAt: '2026-12-01T00:00:00.000Z',
  });

  it('keeps one report per reader and tree: the latest', async () => {
    const { store, all } = await open();
    const latest = report('tree-1', 'bob', 'Said again');
    const others = [report('tree-1', 'cy', 'By another'), report('tree-2', 'bob', 'Another tree')];
    for (const each of [report('tree-1', 'bob', 'Said once'), ...others, latest]) {
      await store.put(each);
    }
    const byId = (a: StoredReport, b: StoredReport) => (a.id < b.id ? -1 : 1);
    expect((await all()).sort(byId)).toEqual([...others, latest].sort(byId));
  });

  it('deletes the reports an account made and those about its trees', async () => {
    const { store, all } = await open();
    const kept = report('tree-3', 'cy', 'Of another owner’s tree');
    await store.put(report('tree-1', 'bob', 'Made by Bob'));
    await store.put({ ...report('tree-2', 'cy', 'About Bob’s tree'), ownerId: 'bob' });
    await store.put(kept);

    await store.deleteAllOf('bob');
    expect(await all()).toEqual([kept]);
    await store.deleteAllOf('bob');
  });
}

describe('reports kept in memory', () => {
  reportStoreContract(async () => {
    const store = new MemoryReportStore();
    return { store, all: async () => [...store.reports.values()] };
  });
});

describe.skipIf(!emulator)('reports kept in Firestore', () => {
  const apps: App[] = [];
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  reportStoreContract(async () => {
    const { app, db } = freshFirestore();
    apps.push(app);
    return {
      store: new FirestoreReportStore(db),
      all: async () =>
        (await db.collection('reports').get()).docs.map(
          (doc) => ({ id: doc.id, ...doc.data() }) as StoredReport,
        ),
    };
  });
});
