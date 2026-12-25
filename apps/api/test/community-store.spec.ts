import { randomBytes, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  MemoryCommunityStore,
  type CommunityStore,
  type PublicationCursor,
  type StoredComment,
  type StoredCopy,
  type StoredPublication,
} from '../src/community/community-store.js';
import { FirestoreCommunityStore } from '../src/community/firestore-community-store.js';
import type { StoredNode, StoredNodeText, StoredStoryline } from '../src/trees/tree-store.js';

/*
 * The same expectations for both kinds of store, as in `stores.spec.ts`. The
 * Firestore ones need its emulator, so they run only under
 * `pnpm test:firestore` and are reported as skipped otherwise.
 */
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const entry = (headline: string): StoredNode => ({
  id: randomUUID(),
  headline,
  occurredOn: '2026-12-01',
  occurredUntil: null,
  causes: [],
});
const storyline = (...nodes: StoredNode[]): StoredStoryline => ({
  id: randomUUID(),
  title: 'Written',
  color: '#ffcf7a',
  status: 'active',
  nodes,
});
const textOf = (node: StoredNode, words: string): StoredNodeText => ({
  id: node.id,
  points: [{ date: null, text: words, sourceUrl: null }],
  causeNotes: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const restriction = { since: '2026-12-24T00:00:00.000Z', reason: 'Names a private person' };

function communityStoreContract(open: () => Promise<CommunityStore>) {
  let store: CommunityStore;
  beforeEach(async () => {
    store = await open();
  });

  let made = 0;
  /** Each a second after the last, so "newest first" has something to go on. */
  const next = () => new Date(Date.UTC(2026, 11, 1, 0, 0, made++)).toISOString();

  const publication = (more: Partial<StoredPublication> = {}): StoredPublication => {
    const at = next();
    return {
      id: randomUUID(),
      authorId: randomUUID(),
      title: 'Published',
      about: 'About it',
      realm: null,
      slugs: ['a-public-one'],
      written: [],
      takenDown: null,
      withdrawing: false,
      likeCount: 0,
      commentCount: 0,
      publishedAt: at,
      updatedAt: at,
      ...more,
    };
  };
  const nothing: StoredCopy = { storylines: [], texts: [] };
  const put = async (more: Partial<StoredPublication> = {}) =>
    (await store.publish(publication(more), nothing))!;
  const comment = (publicationId: string, more: Partial<StoredComment> = {}): StoredComment => ({
    id: randomUUID(),
    publicationId,
    authorId: randomUUID(),
    text: 'Said',
    takenDown: null,
    createdAt: next(),
    ...more,
  });
  const say = async (publicationId: string, more: Partial<StoredComment> = {}) => {
    const said = comment(publicationId, more);
    expect(await store.addComment(said)).toBe(true);
    return said;
  };
  const listed = async (
    more: { sort?: 'newest' | 'likes'; realm?: 'war' | 'economy'; after?: PublicationCursor } = {},
  ) =>
    (
      await store.list({
        sort: more.sort ?? 'newest',
        realm: more.realm ?? null,
        after: more.after ?? null,
        limit: 10,
      })
    ).map(({ id }) => id);

  it('hands back exactly what was published, and nothing for an id it does not hold', async () => {
    const [a, b, c] = [entry('A'), entry('B'), entry('C')];
    const copy = {
      storylines: [storyline(a, b), storyline(c)],
      texts: [textOf(a, 'on a'), textOf(b, 'on b'), textOf(c, 'on c')],
    };
    const one = publication({
      realm: 'war',
      written: copy.storylines.map(({ nodes, ...rest }) => ({ ...rest, nodeCount: nodes.length })),
    });
    expect(await store.publish(one, copy)).toEqual(one);
    expect(await store.find(one.id)).toEqual(one);
    expect(await store.findStorylines(one.id)).toEqual(copy.storylines);
    expect(await store.findTexts(one.id, copy.storylines[0].id)).toEqual(copy.texts.slice(0, 2));

    const missing = randomUUID();
    expect(await store.find(missing)).toBeNull();
    expect(await store.findStorylines(missing)).toEqual([]);
    expect(await store.findTexts(one.id, missing)).toEqual([]);
    expect(await store.findComment(missing)).toBeNull();
  });

  it('replaces a copy, and keeps what people gave the earlier one', async () => {
    const [kept, dropped] = [entry('Kept'), entry('Dropped')];
    const [first, second] = [storyline(kept), storyline(dropped)];
    const one = publication({ realm: 'war' });
    await store.publish(one, {
      storylines: [first, second],
      texts: [textOf(kept, 'before'), textOf(dropped, 'gone')],
    });
    await store.setLike(one.id, 'bob', true);
    await say(one.id);

    const again = publication({ ...one, title: 'Renamed', realm: 'economy', updatedAt: next() });
    again.publishedAt = next();
    const stored = await store.publish(again, {
      storylines: [first],
      texts: [textOf(kept, 'after')],
    });
    expect(stored).toEqual({
      ...again,
      publishedAt: one.publishedAt,
      likeCount: 1,
      commentCount: 1,
    });
    expect(await store.find(one.id)).toEqual(stored);
    expect(await store.findStorylines(one.id)).toEqual([first]);
    expect((await store.findTexts(one.id, first.id))[0].points[0].text).toBe('after');
    expect(await store.findTexts(one.id, second.id)).toEqual([]);
    expect(await listed({ realm: 'war' })).toEqual([]);
    expect(await listed({ realm: 'economy' })).toEqual([one.id]);
  });

  it('lists by date and by likes, in one realm or in all, from where a page ended', async () => {
    const one = await put({ realm: 'war' });
    const two = await put();
    const three = await put({ realm: 'war' });
    for (const who of ['bob', 'cy']) await store.setLike(one.id, who, true);
    await store.setLike(two.id, 'bob', true);

    expect(await listed()).toEqual([three.id, two.id, one.id]);
    expect(await listed({ realm: 'war' })).toEqual([three.id, one.id]);
    expect(await listed({ sort: 'likes' })).toEqual([one.id, two.id, three.id]);
    expect(await listed({ sort: 'likes', realm: 'war' })).toEqual([one.id, three.id]);

    expect(await listed({ after: [three.publishedAt, three.id] })).toEqual([two.id, one.id]);
    expect(await listed({ sort: 'likes', after: [2, one.id] })).toEqual([two.id, three.id]);
    // Trees with as many likes are told apart by id.
    const [high, low] = [await put(), await put(), three].map(({ id }) => id).sort().reverse();
    expect((await listed({ sort: 'likes', after: [0, high] }))[0]).toBe(low);
  });

  it('counts a like once, also when it is sent twice at the same time', { timeout: 60_000 }, async () => {
    const { id } = await put();
    await Promise.all(['bob', 'bob', 'cy'].map((who) => store.setLike(id, who, true)));
    expect((await store.find(id))!.likeCount).toBe(2);
    expect(await store.hasLiked(id, 'bob')).toBe(true);
    expect((await store.setLike(id, 'bob', false))!.likeCount).toBe(1);
    expect((await store.setLike(id, 'bob', false))!.likeCount).toBe(1);
    expect(await store.hasLiked(id, 'bob')).toBe(false);
    expect(await store.setLike(randomUUID(), 'bob', true)).toBeNull();
  });

  it('lists the comments on a tree newest first, from where a page ended', async () => {
    const [{ id }, other] = [await put(), await put()];
    const said = [];
    for (let n = 0; n < 4; n++) said.unshift(await say(id));
    await say(other.id);
    // Two in the same instant.
    const twins = [comment(id), comment(id)].sort((a, b) => (a.id < b.id ? 1 : -1));
    for (const twin of twins) await say(id, { ...twin, createdAt: twins[0].createdAt });

    const all = await store.listComments(id, null, 10);
    expect(all.map((one) => one.id)).toEqual([...twins, ...said].map((one) => one.id));
    expect(all[2]).toEqual(said[0]);
    const page = await store.listComments(id, null, 1);
    const rest = await store.listComments(id, [page[0].createdAt, page[0].id], 10);
    expect([...page, ...rest]).toEqual(all);
    expect((await store.find(id))!.commentCount).toBe(6);
    expect(await store.addComment(comment(randomUUID()))).toBe(false);
  });

  it('deletes a comment and counts it off once', async () => {
    const { id } = await put();
    const said = await say(id);
    await say(id);
    await store.deleteComment(said.id);
    await store.deleteComment(said.id);
    expect(await store.findComment(said.id)).toBeNull();
    expect((await store.find(id))!.commentCount).toBe(1);
  });

  it('hides a tree that is taken down, and shows it as it was when it is put back', async () => {
    const one = await put({ realm: 'war' });
    await store.setLike(one.id, 'bob', true);
    await say(one.id);
    for (let twice = 0; twice < 2; twice++) await store.setTakenDown(one.id, restriction);

    expect(await listed()).toEqual([]);
    expect(await listed({ sort: 'likes', realm: 'war' })).toEqual([]);
    expect((await store.find(one.id))!.takenDown).toEqual(restriction);
    expect(await store.setLike(one.id, 'cy', true)).toBeNull();
    expect(await store.addComment(comment(one.id))).toBe(false);
    expect(await store.publish({ ...one, title: 'Again' }, nothing)).toBeNull();

    for (let twice = 0; twice < 2; twice++) await store.setTakenDown(one.id, null);
    expect(await store.find(one.id)).toEqual({ ...one, likeCount: 1, commentCount: 1 });
    expect(await listed({ sort: 'likes', realm: 'war' })).toEqual([one.id]);
    await store.setTakenDown(randomUUID(), restriction);
  });

  it('hides a comment that is taken down, and counts it again when it is put back', async () => {
    const { id } = await put();
    const said = await say(id);
    for (let twice = 0; twice < 2; twice++) await store.setCommentTakenDown(said.id, restriction);
    expect(await store.listComments(id, null, 10)).toEqual([]);
    expect(await store.findComment(said.id)).toEqual({ ...said, takenDown: restriction });
    const hidden = { ...said, takenDown: restriction };
    expect(await store.listTakenDownComments(id, said.authorId, 10)).toEqual([hidden]);
    expect(await store.listTakenDownComments(id, randomUUID(), 10)).toEqual([]);
    expect((await store.find(id))!.commentCount).toBe(0);

    for (let twice = 0; twice < 2; twice++) await store.setCommentTakenDown(said.id, null);
    expect(await store.listComments(id, null, 10)).toEqual([said]);
    expect(await store.listTakenDownComments(id, said.authorId, 10)).toEqual([]);
    expect((await store.find(id))!.commentCount).toBe(1);

    await store.setCommentTakenDown(said.id, restriction);
    await store.deleteComment(said.id);
    expect((await store.find(id))!.commentCount).toBe(0);
    await store.setCommentTakenDown(randomUUID(), restriction);
  });

  it('deletes a tree with its likes and comments, and nothing of another', async () => {
    const node = entry('A');
    const copy = { storylines: [storyline(node)], texts: [textOf(node, 'on a')] };
    const one = (await store.publish(publication(), copy))!;
    const other = await put();
    for (const { id } of [one, other]) {
      await store.setLike(id, 'bob', true);
      await say(id);
    }
    await store.delete(one.id);
    await store.delete(one.id);

    expect(await store.find(one.id)).toBeNull();
    expect(await store.findStorylines(one.id)).toEqual([]);
    expect(await store.findTexts(one.id, copy.storylines[0].id)).toEqual([]);
    expect(await store.hasLiked(one.id, 'bob')).toBe(false);
    expect(await store.listComments(one.id, null, 10)).toEqual([]);
    expect(await store.find(other.id)).toMatchObject({ likeCount: 1, commentCount: 1 });
    expect(await store.hasLiked(other.id, 'bob')).toBe(true);
  });

  it('removes all an account published, liked and wrote, and nobody else’s', async () => {
    const [ada, bob] = [randomUUID(), randomUUID()];
    const hers = await put({ authorId: ada });
    const [his, hidden] = [await put({ authorId: bob }), await put({ authorId: bob })];
    for (const { id } of [his, hidden]) {
      for (const who of [ada, bob]) {
        await store.setLike(id, who, true);
        await say(id, { authorId: who });
      }
    }
    await say(hers.id, { authorId: bob });
    await store.setTakenDown(hidden.id, restriction);

    await store.deleteAllOf(ada);
    await store.deleteAllOf(ada);
    expect(await store.find(hers.id)).toBeNull();
    // Also right on a tree that nobody can see just now.
    await store.setTakenDown(hidden.id, null);
    for (const { id } of [his, hidden]) {
      expect(await store.find(id)).toMatchObject({ likeCount: 1, commentCount: 1 });
      expect(await store.hasLiked(id, ada)).toBe(false);
      const left = await store.listComments(id, null, 10);
      expect(left.map((one) => one.authorId)).toEqual([bob]);
    }
  });
}

describe('the community tab kept in memory', () => {
  communityStoreContract(async () => new MemoryCommunityStore());
});

describe.skipIf(!emulator)('the community tab kept in Firestore', () => {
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
    return new FirestoreCommunityStore(db);
  };
  communityStoreContract(open);

  it('leaves no document behind when a tree is deleted', async () => {
    const store = await open();
    const node = entry('A');
    const id = randomUUID();
    const at = '2026-12-01T00:00:00.000Z';
    await store.publish(
      {
        id,
        authorId: randomUUID(),
        title: 'Published',
        about: '',
        realm: null,
        slugs: [],
        written: [],
        takenDown: null,
        withdrawing: false,
        likeCount: 0,
        commentCount: 0,
        publishedAt: at,
        updatedAt: at,
      },
      { storylines: [storyline(node)], texts: [textOf(node, 'on a')] },
    );
    await store.setLike(id, randomUUID(), true);
    await store.delete(id);
    for (const collection of ['community', 'communityLikes', 'communityComments']) {
      expect(await db.collection(collection).listDocuments()).toEqual([]);
    }
  });
});
