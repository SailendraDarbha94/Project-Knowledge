import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  branchDetailSchema,
  commentPageSchema,
  commentSchema,
  COMMUNITY_LIMITS,
  communityLikeSchema,
  communityPageSchema,
  communityTreeSchema,
  meSchema,
  nodeDetailSchema,
  personalTreeSummarySchema,
  moderationQueueSchema,
  publicationSchema,
  subjectReviewSchema,
  takenDownCommentsSchema,
  writtenEntrySavedSchema,
} from '@yggdrasil/shared';
import { TokenVerifier, type Identity } from '../src/accounts/token-verifier.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { toContent } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';

/** Anybody signs in with `token-<name>`; `token-new-<name>` has not confirmed their address. */
class FakeVerifier extends TokenVerifier {
  readonly configured = true;

  async verify(token: string): Promise<Identity | null> {
    const name = /^token-(.+)$/.exec(token)?.[1];
    return name ? { uid: `uid-${name}`, emailVerified: !name.startsWith('new-') } : null;
  }
}

const content = toContent(demoGraph);
const pinned = content.storylines.find((storyline) => storyline.status !== 'merged')!;
const publicEntry = pinned.nodes.at(-1)!;
const missing = '0193a5b0-0000-7000-8000-000000000000';

/** Runs against the demo graph, with everything kept in memory. */
describe('the community tab', () => {
  let app: NestFastifyApplication;

  beforeEach(async () => {
    vi.stubEnv('MODERATORS', 'uid-mod');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue(new FakeVerifier())
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApp(app, { WEB_ORIGINS: [], NODE_ENV: 'test' });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  const call = async (method: string, path: string, who?: string, payload?: unknown) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/v1${path}`,
      headers: who ? { authorization: `Bearer token-${who}` } : {},
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return {
      status: response.statusCode,
      body: response.body ? response.json() : null,
      cacheControl: response.headers['cache-control'],
    };
  };

  const handleOf = async (who: string) =>
    meSchema.parse((await call('GET', '/me', who)).body).handle;

  /** A tree of `who`'s with one public storyline pinned and one written, of two entries. */
  const makeTree = async (who: string, title = 'Harbour') => {
    const tree = personalTreeSummarySchema.parse(
      (await call('POST', '/me/trees', who, { title })).body,
    );
    await call('PUT', `/me/trees/${tree.id}/branches/${pinned.slug}`, who);
    const first = writtenEntrySavedSchema.parse(
      (
        await call('POST', `/me/trees/${tree.id}/storylines`, who, {
          title: 'The harbour plan',
          color: '#5bd6a0',
          status: 'active',
          first: {
            headline: 'Council asks for bids',
            occurredOn: '2026-12-20',
            points: [{ date: null, text: 'Heard at the meeting', sourceUrl: null }],
            causes: [{ nodeId: publicEntry.id, note: 'It moved the vote' }],
          },
        })
      ).body,
    );
    return { id: tree.id, storylineId: first.storylineId, nodeId: first.nodeId };
  };

  const publish = async (
    who: string,
    treeId: string,
    body: { about: string; realm: string | null } = { about: '', realm: null },
  ) => {
    const answer = await call('PUT', `/me/trees/${treeId}/publication`, who, body);
    expect(answer.status).toBe(200);
    expect(answer.cacheControl).toBe('private, no-store');
    return publicationSchema.parse(answer.body).card!;
  };

  const list = async (query = '') => {
    const answer = await call('GET', `/community${query}`);
    expect(answer.status).toBe(200);
    return communityPageSchema.parse(answer.body);
  };
  const read = async (id: string) =>
    communityTreeSchema.parse((await call('GET', `/community/${id}`)).body);
  const comments = async (id: string, query = '') =>
    commentPageSchema.parse((await call('GET', `/community/${id}/comments${query}`)).body);
  const comment = async (who: string, id: string, text: string) => {
    const answer = await call('POST', `/me/community/${id}/comments`, who, { text });
    expect(answer.status).toBe(201);
    return commentSchema.parse(answer.body);
  };

  it('shows a published tree to anybody, with its author and what is written on it', async () => {
    const tree = await makeTree('ada');
    expect((await list()).items).toEqual([]);
    const card = await publish('ada', tree.id, { about: '  What we know so far ', realm: 'war' });
    const ada = await handleOf('ada');
    expect(card).toMatchObject({
      title: 'Harbour',
      about: 'What we know so far',
      realm: 'war',
      authorHandle: ada,
      likeCount: 0,
      commentCount: 0,
    });
    expect(card.storylines).toEqual([
      { title: pinned.title, color: pinned.color, written: false },
      { title: 'The harbour plan', color: '#5bd6a0', written: true },
    ]);
    // Nothing public leads back to the tree it was made from.
    expect(card.id).not.toBe(tree.id);
    expect((await call('GET', `/community/${tree.id}`)).status).toBe(404);

    const listed = await call('GET', '/community');
    expect(listed.cacheControl).toBe('public, max-age=0, s-maxage=30');
    expect(communityPageSchema.parse(listed.body)).toEqual({ items: [card], nextCursor: null });

    const shown = await read(card.id);
    expect(shown.card).toEqual(card);
    expect(shown.written.map((storyline) => storyline.nodeCount)).toEqual([1]);
    expect(shown.tree.personal).toMatchObject({
      id: card.id,
      title: 'Harbour',
      sharedBy: ada,
      published: true,
    });
    expect(shown.tree.branches.map((branch) => branch.title)).toEqual(
      expect.arrayContaining([pinned.title, 'The harbour plan']),
    );
    expect(JSON.stringify(shown)).not.toContain(tree.id);

    const storyline = branchDetailSchema.parse(
      (await call('GET', `/community/${card.id}/storylines/${tree.storylineId}`)).body,
    );
    expect(storyline.nodes.map((node) => node.headline)).toEqual(['Council asks for bids']);
    const entry = nodeDetailSchema.parse(
      (await call('GET', `/community/${card.id}/nodes/${tree.nodeId}`)).body,
    );
    expect(entry.provenance).toBe('personal');
    expect(entry.points.map((point) => point.text)).toEqual(['Heard at the meeting']);
    expect(entry.incoming).toMatchObject([
      { summary: 'It moved the vote', fromNode: { id: publicEntry.id } },
    ]);
  });

  it('publishes a copy, which changes only when it is published again', async () => {
    const tree = await makeTree('ada');
    const card = await publish('ada', tree.id);
    await call('PUT', `/me/community/${card.id}/like`, 'bob');
    await comment('bob', card.id, 'Good one');

    const changed = {
      headline: 'Council has bids',
      occurredOn: '2026-12-21',
      points: [{ date: null, text: 'Three of them', sourceUrl: null }],
    };
    await call('PUT', `/me/trees/${tree.id}/nodes/${tree.nodeId}`, 'ada', changed);
    await call('PATCH', `/me/trees/${tree.id}`, 'ada', { title: 'Port' });
    const path = `/community/${card.id}/nodes/${tree.nodeId}`;
    expect((await call('GET', path)).body.headline).toBe('Council asks for bids');
    expect((await call('GET', path)).body.points[0].text).toBe('Heard at the meeting');
    expect((await list()).items[0].title).toBe('Harbour');

    const again = await publish('ada', tree.id, { about: 'Now with bids', realm: null });
    // What people gave it stays, and so does the day it first appeared.
    expect(again).toMatchObject({
      id: card.id,
      title: 'Port',
      about: 'Now with bids',
      likeCount: 1,
      commentCount: 1,
      publishedAt: card.publishedAt,
    });
    expect((await call('GET', path)).body.headline).toBe('Council has bids');
    expect((await call('GET', path)).body.points[0].text).toBe('Three of them');
    expect((await list()).items).toHaveLength(1);
  });

  it('lets only the owner publish, with a confirmed address and something on the tree', async () => {
    const tree = await makeTree('ada');
    const path = `/me/trees/${tree.id}/publication`;
    const body = { about: '', realm: null };
    expect((await call('PUT', path, undefined, body)).status).toBe(401);
    expect((await call('PUT', path, 'bob', body)).status).toBe(404);
    expect((await call('GET', path, 'bob')).status).toBe(404);
    expect((await call('DELETE', path, 'bob')).status).toBe(404);
    // Also not somebody it is shared with.
    await call('PUT', `/me/trees/${tree.id}/readers/${await handleOf('bob')}`, 'ada');
    expect((await call('PUT', path, 'bob', body)).status).toBe(404);

    const long = 'x'.repeat(COMMUNITY_LIMITS.aboutChars + 1);
    expect((await call('PUT', path, 'ada', { ...body, about: long })).status).toBe(400);
    expect((await call('PUT', path, 'ada', { ...body, realm: 'sport' })).status).toBe(400);

    const unconfirmed = await makeTree('new-eve');
    expect(
      (await call('PUT', `/me/trees/${unconfirmed.id}/publication`, 'new-eve', body)).status,
    ).toBe(403);
    const empty = personalTreeSummarySchema.parse(
      (await call('POST', '/me/trees', 'ada', { title: 'Empty' })).body,
    );
    expect((await call('PUT', `/me/trees/${empty.id}/publication`, 'ada', body)).status).toBe(422);
    expect((await list()).items).toEqual([]);
  });

  it('tells the owner what is public, and lets them take it back with everything on it', async () => {
    const tree = await makeTree('ada');
    const path = `/me/trees/${tree.id}/publication`;
    const none = { card: null, takenDown: null };
    expect((await call('GET', path, 'ada')).body).toEqual(none);
    const card = await publish('ada', tree.id);
    expect((await call('GET', path, 'ada')).body).toEqual({ card, takenDown: null });
    await call('PUT', `/me/community/${card.id}/like`, 'bob');
    await comment('bob', card.id, 'Good one');

    expect((await call('DELETE', path, 'ada')).status).toBe(204);
    expect((await call('GET', path, 'ada')).body).toEqual(none);
    expect((await list()).items).toEqual([]);
    for (const gone of ['', '/comments', `/nodes/${tree.nodeId}`]) {
      expect((await call('GET', `/community/${card.id}${gone}`)).status).toBe(404);
    }
    // The tree itself is still theirs, and starts from nothing when it is published anew.
    expect((await call('GET', `/me/trees/${tree.id}`, 'ada')).status).toBe(200);
    expect(await publish('ada', tree.id)).toMatchObject({ likeCount: 0, commentCount: 0 });
    expect((await comments(card.id)).items).toEqual([]);
    expect((await call('GET', `/me/community/${card.id}/like`, 'bob')).body.liked).toBe(false);
  });

  it('takes the public copy away with the tree, and with the account', async () => {
    const one = await makeTree('ada', 'One');
    const two = await makeTree('ada', 'Two');
    const first = await publish('ada', one.id);
    await publish('ada', two.id);
    expect((await list()).items).toHaveLength(2);
    await call('DELETE', `/me/trees/${one.id}`, 'ada');
    expect((await call('GET', `/community/${first.id}`)).status).toBe(404);
    expect((await list()).items.map((card) => card.title)).toEqual(['Two']);
  });

  it('counts one like per account, and lets it be taken back', async () => {
    const card = await publish('ada', (await makeTree('ada')).id);
    const path = `/me/community/${card.id}/like`;
    const like = async (method: string, who: string) =>
      communityLikeSchema.parse((await call(method, path, who)).body);

    expect((await call('PUT', path)).status).toBe(401);
    expect((await call('PUT', path, 'new-eve')).status).toBe(403);
    expect(await like('GET', 'bob')).toEqual({ liked: false, likeCount: 0 });
    expect(await like('PUT', 'bob')).toEqual({ liked: true, likeCount: 1 });
    expect(await like('PUT', 'bob')).toEqual({ liked: true, likeCount: 1 });
    expect(await like('PUT', 'cyd')).toEqual({ liked: true, likeCount: 2 });
    expect(await like('GET', 'bob')).toEqual({ liked: true, likeCount: 2 });
    expect((await list()).items[0].likeCount).toBe(2);
    expect(await like('DELETE', 'bob')).toEqual({ liked: false, likeCount: 1 });
    expect(await like('DELETE', 'bob')).toEqual({ liked: false, likeCount: 1 });
    expect((await call('PUT', `/me/community/${missing}/like`, 'bob')).status).toBe(404);
  });

  it('lists the newest or the most liked first, in one realm or in all', async () => {
    const cards = [];
    for (const [who, realm] of [
      ['ada', 'war'],
      ['bob', null],
      ['cyd', 'war'],
    ] as const) {
      const tree = await makeTree(who, `By ${who}`);
      cards.push(await publish(who, tree.id, { about: '', realm }));
    }
    for (const who of ['bob', 'cyd']) await call('PUT', `/me/community/${cards[0].id}/like`, who);
    await call('PUT', `/me/community/${cards[1].id}/like`, 'ada');

    const titles = async (query: string) => (await list(query)).items.map((card) => card.title);
    expect(await titles('')).toEqual(['By cyd', 'By bob', 'By ada']);
    expect(await titles('?sort=likes')).toEqual(['By ada', 'By bob', 'By cyd']);
    expect(await titles('?realm=war')).toEqual(['By cyd', 'By ada']);
    expect(await titles('?realm=war&sort=likes')).toEqual(['By ada', 'By cyd']);
    expect(await titles('?realm=economy')).toEqual([]);
    for (const wrong of ['?sort=worst', '?realm=sport', '?cursor=nonsense']) {
      expect((await call('GET', `/community${wrong}`)).status).toBe(400);
    }
  });

  it('pages through trees and comments without missing or repeating one', async () => {
    const size = COMMUNITY_LIMITS.page;
    const people = Array.from({ length: Math.ceil((size + 5) / 3) }, (_, index) => `p${index}`);
    const published: string[] = [];
    for (const who of people) {
      for (let n = 0; n < 3; n++) published.push((await publish(who, (await makeTree(who)).id)).id);
    }
    for (const sort of ['newest', 'likes']) {
      const first = await list(`?sort=${sort}`);
      expect(first.items).toHaveLength(size);
      const second = await list(`?sort=${sort}&cursor=${first.nextCursor}`);
      expect(second.nextCursor).toBeNull();
      expect([...first.items, ...second.items].map((card) => card.id).sort()).toEqual(
        [...published].sort(),
      );
    }
    // A cursor belongs to the order it came from.
    const { nextCursor } = await list('?sort=likes');
    expect((await call('GET', `/community?cursor=${nextCursor}`)).status).toBe(400);

    const [id] = published;
    const written: string[] = [];
    for (let n = 0; n < size + 3; n++) {
      written.unshift((await comment(people[n % people.length], id, `No. ${n}`)).id);
    }
    const first = await comments(id);
    expect(first.items).toHaveLength(size);
    const second = await comments(id, `?cursor=${first.nextCursor}`);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((one) => one.id)).toEqual(written);
  });

  it('takes comments, and lets their writer or the tree’s owner delete them', async () => {
    const card = await publish('ada', (await makeTree('ada')).id);
    const path = `/me/community/${card.id}/comments`;
    expect((await call('POST', path, undefined, { text: 'Hi' })).status).toBe(401);
    expect((await call('POST', path, 'new-eve', { text: 'Hi' })).status).toBe(403);
    expect((await call('POST', path, 'bob', { text: '   ' })).status).toBe(400);
    const long = 'x'.repeat(COMMUNITY_LIMITS.commentChars + 1);
    expect((await call('POST', path, 'bob', { text: long })).status).toBe(400);

    const one = await comment('bob', card.id, ' <b>First</b> ');
    expect(one).toMatchObject({ text: '<b>First</b>', authorHandle: await handleOf('bob') });
    const two = await comment('bob', card.id, 'Second');
    const three = await comment('cyd', card.id, 'Third');
    const texts = async () => (await comments(card.id)).items.map((item) => item.text);
    expect(await texts()).toEqual(['Third', 'Second', '<b>First</b>']);
    expect((await list()).items[0].commentCount).toBe(3);

    expect((await call('DELETE', `${path}/${one.id}`, 'cyd')).status).toBe(403);
    expect((await call('DELETE', `${path}/${one.id}`, 'bob')).status).toBe(204);
    expect((await call('DELETE', `${path}/${three.id}`, 'ada')).status).toBe(204);
    expect((await call('DELETE', `${path}/${three.id}`, 'ada')).status).toBe(404);
    expect(await texts()).toEqual(['Second']);
    expect((await list()).items[0].commentCount).toBe(1);

    // A comment is only found through the tree it is on.
    const other = await publish('cyd', (await makeTree('cyd')).id);
    expect(
      (await call('DELETE', `/me/community/${other.id}/comments/${two.id}`, 'cyd')).status,
    ).toBe(404);
  });

  describe('what a reader reports', () => {
    const queue = async () =>
      moderationQueueSchema.parse((await call('GET', '/moderation/queue', 'mod')).body).items;
    const review = async (kind: string, id: string) =>
      subjectReviewSchema.parse(
        (await call('GET', `/moderation/subjects/${kind}/${id}`, 'mod')).body,
      );
    const decide = async (kind: string, id: string, action: string, reason = '') =>
      expect(
        (
          await call('POST', `/moderation/subjects/${kind}/${id}/decisions`, 'mod', {
            action,
            reason,
          })
        ).status,
      ).toBe(204);

    it('can be a tree, which a moderator reads, takes down and puts back', async () => {
      const tree = await makeTree('ada');
      const card = await publish('ada', tree.id, { about: 'What we know', realm: 'war' });
      await call('PUT', `/me/community/${card.id}/like`, 'bob');
      const path = `/me/community/${card.id}/report`;
      expect((await call('POST', path, undefined, { reason: 'x' })).status).toBe(401);
      expect((await call('POST', path, 'ada', { reason: 'x' })).status).toBe(422);
      expect((await call('POST', path, 'bob', { reason: 'Names somebody' })).status).toBe(204);

      const [item] = await queue();
      expect(item).toMatchObject({ kind: 'community_tree', id: card.id, title: 'Harbour' });
      const { current } = await review('community_tree', card.id);
      expect(current!.blocks.map((block) => [block.part, block.heading])).toEqual([
        [null, 'What its author says about it'],
        ['The harbour plan', 'Council asks for bids'],
      ]);
      expect(current!.blocks[1].lines.map((line) => line.text)).toEqual([
        'Heard at the meeting',
        'What led to it: It moved the vote',
      ]);

      await decide('community_tree', card.id, 'take_down', 'It names a private person');
      expect((await list()).items).toEqual([]);
      expect((await call('GET', `/community/${card.id}`)).status).toBe(404);
      expect((await call('GET', `/community/${card.id}/comments`)).status).toBe(404);
      expect((await call('PUT', `/me/community/${card.id}/like`, 'cyd')).status).toBe(404);

      // Its owner keeps the tree, is told why, and cannot get around the decision.
      const own = `/me/trees/${tree.id}/publication`;
      const told = publicationSchema.parse((await call('GET', own, 'ada')).body);
      expect(told.takenDown?.reason).toBe('It names a private person');
      expect((await call('GET', `/me/trees/${tree.id}`, 'ada')).status).toBe(200);
      expect((await call('DELETE', own, 'ada')).status).toBe(403);
      expect((await call('PUT', own, 'ada', { about: '', realm: null })).status).toBe(403);

      await decide('community_tree', card.id, 'put_back');
      expect((await list()).items).toMatchObject([{ id: card.id, likeCount: 1 }]);
      expect((await call('GET', own, 'ada')).body.takenDown).toBeNull();
    });

    it('can be a comment, whose writer is told why it was taken down', async () => {
      const card = await publish('ada', (await makeTree('ada')).id);
      const said = await comment('bob', card.id, 'Something bad');
      const path = `/me/community/${card.id}/comments/${said.id}/report`;
      expect((await call('POST', path, 'bob', { reason: 'x' })).status).toBe(422);
      expect((await call('POST', path, 'cyd', { reason: 'Insulting' })).status).toBe(204);

      const reviewed = await review('community_comment', said.id);
      expect(reviewed).toMatchObject({
        title: 'Comment on “Harbour”',
        owner: { handle: await handleOf('bob') },
      });
      expect(reviewed.current!.blocks[0].lines[0].text).toBe('Something bad');

      await decide('community_comment', said.id, 'take_down', 'An insult');
      expect((await comments(card.id)).items).toEqual([]);
      expect((await list()).items[0].commentCount).toBe(0);
      const hidden = async (who: string) => {
        const answer = await call('GET', `/me/community/${card.id}/taken-down-comments`, who);
        expect(answer.cacheControl).toBe('private, no-store');
        return takenDownCommentsSchema.parse(answer.body).items;
      };
      expect(await hidden('bob')).toMatchObject([
        { id: said.id, text: 'Something bad', takenDown: { reason: 'An insult' } },
      ]);
      expect(await hidden('ada')).toEqual([]);

      await decide('community_comment', said.id, 'put_back');
      expect((await comments(card.id)).items).toEqual([said]);
      expect(await hidden('bob')).toEqual([]);
    });

    it('leaves nothing to publish when the tree itself was taken down', async () => {
      const tree = await makeTree('ada');
      await call('PUT', `/me/trees/${tree.id}/readers/${await handleOf('bob')}`, 'ada');
      await call('POST', `/me/shared-trees/${tree.id}/report`, 'bob', { reason: 'Bad' });
      await decide('shared_tree', tree.id, 'take_down', 'Not allowed');
      const body = { about: '', realm: null };
      expect((await call('PUT', `/me/trees/${tree.id}/publication`, 'ada', body)).status).toBe(403);
    });

    it('goes from view with a suspended author, and comes back with them', async () => {
      const [hers, his] = [
        await publish('ada', (await makeTree('ada')).id),
        await publish('bob', (await makeTree('bob')).id),
      ];
      await comment('ada', his.id, 'Hello');
      const { id } = meSchema.parse((await call('GET', '/me', 'ada')).body);
      const account = (action: string) =>
        call('POST', `/moderation/accounts/${id}/decisions`, 'mod', { action, reason: 'Abuse' });
      await call('POST', `/me/community/${hers.id}/report`, 'bob', { reason: 'Abuse' });

      expect((await account('suspend')).status).toBe(204);
      expect((await list()).items.map((card) => card.id)).toEqual([his.id]);
      expect((await call('GET', `/community/${hers.id}`)).status).toBe(404);
      expect((await comments(his.id)).items).toEqual([]);
      const refused = await call('POST', `/me/community/${his.id}/comments`, 'ada', { text: 'Hi' });
      expect(refused.status).toBe(403);

      await account('reinstate');
      expect((await list()).items).toHaveLength(2);
      expect((await comments(his.id)).items).toHaveLength(1);
    });
  });

  it('lets nobody like or answer a tree whose author blocked them', async () => {
    const card = await publish('ada', (await makeTree('ada')).id);
    expect((await call('PUT', `/me/community/${card.id}/like`, 'bob')).status).toBe(200);
    expect((await call('PUT', `/me/blocks/${await handleOf('bob')}`, 'ada')).status).toBeLessThan(
      300,
    );
    const path = `/me/community/${card.id}`;
    expect((await call('POST', `${path}/comments`, 'bob', { text: 'Hi' })).status).toBe(403);
    expect((await call('PUT', `${path}/like`, 'bob')).status).toBe(403);
    // It is public all the same, and what they gave before they may take back.
    expect((await call('GET', `/community/${card.id}`, 'bob')).status).toBe(200);
    expect((await call('DELETE', `${path}/like`, 'bob')).body).toEqual({
      liked: false,
      likeCount: 0,
    });
    expect((await call('PUT', `${path}/like`, 'cyd')).status).toBe(200);
  });
});
