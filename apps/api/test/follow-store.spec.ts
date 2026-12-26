import { randomBytes, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { FirestoreFollowStore } from '../src/follows/firestore-follow-store.js';
import {
  followingNothing,
  MemoryFollowStore,
  type Following,
  type FollowStore,
} from '../src/follows/follow-store.js';

/*
 * The same expectations for both kinds of store, as in `stores.spec.ts`. The
 * Firestore ones need its emulator, so they run only under
 * `pnpm test:firestore` and are reported as skipped otherwise.
 */
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const since = '2026-12-01T00:00:00.000Z';
const following = (...slugs: string[]) => (before: Following): Following => ({
  ...before,
  storylines: {
    ...before.storylines,
    ...Object.fromEntries(slugs.map((slug) => [slug, { since, seen: [2, 1] }])),
  },
});
const without = (slug: string) => (before: Following): Following => {
  const { [slug]: _gone, ...storylines } = before.storylines;
  return { ...before, storylines };
};
const dueAt = (at: string | null) => (before: Following): Following => ({
  ...before,
  frequency: at ? 'daily' : 'off',
  timeZone: 'Asia/Kolkata',
  dueAt: at,
});

function followStoreContract(open: () => Promise<FollowStore>) {
  let store: FollowStore;
  beforeEach(async () => {
    store = await open();
  });

  it('has nothing for an account that never followed anything', async () => {
    expect(await store.find(randomUUID())).toBeNull();
    expect(await store.counts()).toEqual(new Map());
  });

  it('keeps what an account follows, and hands back what it stored', async () => {
    const id = randomUUID();
    const stored = await store.change(id, following('ai-race', 'iran-war'));

    expect(stored).toEqual({ ...followingNothing(id), storylines: stored.storylines });
    expect(Object.keys(stored.storylines).sort()).toEqual(['ai-race', 'iran-war']);
    expect(await store.find(id)).toEqual(stored);
  });

  it('stores nothing when the change hands back what it was given, or throws', async () => {
    const id = randomUUID();
    await store.change(id, (before) => before);
    expect(await store.find(id)).toBeNull();

    await expect(
      store.change(id, () => {
        throw new Error('Refused');
      }),
    ).rejects.toThrow('Refused');
    expect(await store.find(id)).toBeNull();
  });

  it('keeps what a digest said apart from what was seen, and drops it when asked', async () => {
    const id = randomUUID();
    await store.change(id, following('ai-race'));
    const mailed = await store.change(id, (before) => ({
      ...before,
      mailKey: 'secret',
      sentAt: since,
      storylines: { 'ai-race': { ...before.storylines['ai-race'], mailed: [2, 3, 1] } },
    }));
    expect((await store.find(id))!).toEqual(mailed);
    expect(mailed.storylines['ai-race'].mailed).toEqual([2, 3, 1]);

    await store.change(id, (before) => ({
      ...before,
      storylines: { 'ai-race': { since, seen: [2, 3, 1] } },
    }));
    expect((await store.find(id))!.storylines['ai-race']).toEqual({ since, seen: [2, 3, 1] });
  });

  it('counts the followers of each storyline, in step with what is stored', async () => {
    const [ada, bob] = [randomUUID(), randomUUID()];
    await store.change(ada, following('ai-race', 'iran-war'));
    await store.change(bob, following('ai-race'));
    // Changing something else about the record counts nobody twice.
    await store.change(bob, dueAt('2026-12-02T02:30:00.000Z'));
    expect(await store.counts()).toEqual(new Map([['ai-race', 2], ['iran-war', 1]]));

    await store.change(ada, without('ai-race'));
    await store.change(ada, without('iran-war'));
    expect(await store.counts()).toEqual(new Map([['ai-race', 1]]));
  });

  it('counts two people who follow at the same moment', async () => {
    const people = Array.from({ length: 6 }, () => randomUUID());
    await Promise.all(people.map((id) => store.change(id, following('ai-race'))));
    expect((await store.counts()).get('ai-race')).toBe(6);
  });

  it('finds the accounts whose digest is due, the longest overdue first', async () => {
    const [early, late, later, never] = Array.from({ length: 4 }, () => randomUUID());
    await store.change(late, dueAt('2026-12-02T08:00:00.000Z'));
    await store.change(early, dueAt('2026-12-01T08:00:00.000Z'));
    await store.change(later, dueAt('2026-12-03T08:00:00.000Z'));
    await store.change(never, following('ai-race'));

    const due = await store.due('2026-12-02T08:00:00.000Z', 10);
    expect(due.map((each) => each.accountId)).toEqual([early, late]);
    expect((await store.due('2026-12-02T08:00:00.000Z', 1)).map((each) => each.accountId)).toEqual([
      early,
    ]);
    expect(await store.due('2026-11-30T00:00:00.000Z', 10)).toEqual([]);

    // Switched off, it is due no more.
    await store.change(early, dueAt(null));
    expect((await store.due('2026-12-05T00:00:00.000Z', 10)).map((each) => each.accountId)).toEqual([
      late,
      later,
    ]);
  });

  it('forgets an account, and its place among the followers', async () => {
    const [ada, bob] = [randomUUID(), randomUUID()];
    await store.change(ada, following('ai-race', 'iran-war'));
    await store.change(bob, following('ai-race'));

    await store.deleteAllOf(ada);
    // And once more, as a deletion that is finished a second time does.
    await store.deleteAllOf(ada);

    expect(await store.find(ada)).toBeNull();
    expect(await store.counts()).toEqual(new Map([['ai-race', 1]]));
    expect(await store.find(bob)).not.toBeNull();
  });
}

describe('follows kept in memory', () => {
  followStoreContract(async () => new MemoryFollowStore());
});

describe.skipIf(!emulator)('follows kept in Firestore', () => {
  const apps: App[] = [];
  let db: Firestore;
  afterAll(() => Promise.all(apps.map((app) => deleteApp(app))));

  const open = async () => {
    const app = initializeApp(
      { projectId: `demo-test-${randomBytes(6).toString('hex')}` },
      randomUUID(),
    );
    apps.push(app);
    db = getFirestore(app);
    return new FirestoreFollowStore(db);
  };
  followStoreContract(open);

  it('reads a record written before a field existed', async () => {
    const store = await open();
    const id = randomUUID();
    await db.collection('follows').doc(id).set({ storylines: { 'ai-race': { since, seen: [1] } } });
    expect(await store.find(id)).toEqual({
      ...followingNothing(id),
      storylines: { 'ai-race': { since, seen: [1] } },
    });
  });

  it('leaves one document for an account and one for the counts', async () => {
    const store = await open();
    const id = randomUUID();
    await store.change(id, following('ai-race'));
    expect((await db.collection('follows').listDocuments()).map((doc) => doc.id)).toEqual([id]);
    expect((await db.collection('meta').listDocuments()).map((doc) => doc.id)).toEqual(['followers']);
    await store.deleteAllOf(id);
    expect(await db.collection('follows').listDocuments()).toEqual([]);
  });
});
