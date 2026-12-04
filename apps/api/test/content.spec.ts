import { ContentIndex } from '../src/db/content-index.js';
import { revisionOf, toContent, type Graph } from '../src/db/content.js';
import { demoGraph } from '../src/db/seed-data.js';

const point = (text: string) => ({ date: '2026-01-02', text, sourceUrl: null });

const small = (): Graph => ({
  provenance: 'demo',
  users: [],
  tags: [{ slug: 'war', name: 'War' }],
  branches: [
    {
      slug: 'cause',
      title: 'Cause',
      color: '#ffffff',
      watchers: 0,
      updates7d: 0,
      nodes: [{ headline: 'It began', on: '2026-01-01', tags: ['war'], points: [point('a')] }],
    },
    {
      slug: 'effect',
      title: 'Effect',
      color: '#000000',
      watchers: 0,
      updates7d: 0,
      nodes: [{ headline: 'It spread', on: '2026-01-03', tags: [], points: [point('b')] }],
    },
  ],
  influences: [{ from: 'cause#1', to: 'effect#1', weight: 0.5, summary: 'One led to the other.' }],
});

describe('turning written content into stored content', () => {
  it('gives the same ids every time, so links to a node keep working', () => {
    expect(toContent(demoGraph)).toEqual(toContent(demoGraph));
  });

  it('changes a storyline’s revision when anything in it changes, and only then', () => {
    const [cause, effect] = toContent(small()).storylines;
    const edited = small();
    edited.branches[0].nodes[0].points[0].text = 'a, corrected';
    const [causeEdited, effectEdited] = toContent(edited).storylines;

    expect(revisionOf(causeEdited)).not.toBe(revisionOf(cause));
    expect(revisionOf(effectEdited)).toBe(revisionOf(effect));
  });

  it('refuses content that does not hold together', () => {
    const broken = (change: (graph: Graph) => void) => () => {
      const graph = small();
      change(graph);
      toContent(graph);
    };

    expect(broken((g) => g.branches[1].nodes[0].tags.push('peace'))).toThrow(/unknown tag "peace"/);
    expect(broken((g) => (g.influences[0].to = 'effect#2'))).toThrow(/does not exist/);
    expect(broken((g) => (g.influences[0].to = 'cause#1'))).toThrow(/cannot influence itself/);
    expect(broken((g) => (g.influences[0].weight = 0))).toThrow(/weight/);
    expect(broken((g) => g.influences.push({ ...g.influences[0] }))).toThrow(/listed twice/);
    expect(broken((g) => (g.branches[1].slug = 'cause'))).toThrow(/Two storylines/);
    expect(broken((g) => (g.branches[1].nodes = []))).toThrow(/no nodes/);
  });
});

describe('the content index', () => {
  it('counts a tag once per storyline that carries it, and skips merged ones', () => {
    const graph = small();
    graph.branches[1].nodes[0].tags = ['war'];
    graph.branches[1].status = 'merged';
    const index = new ContentIndex(toContent(graph));

    expect(index.tag('war')?.branchCount).toBe(1);
    expect(index.storylinesTagged('war').map((s) => s.slug)).toEqual(['cause']);
    expect(index.tagsOf(index.storyline('effect')!)).toEqual(['war']);
  });

  it('sets aside a link whose node is missing', () => {
    const content = toContent(small());
    const index = new ContentIndex({
      ...content,
      storylines: content.storylines.filter((s) => s.slug !== 'cause'),
    });

    expect(index.influences).toEqual([]);
    expect(index.dangling).toEqual([content.influences[0].id]);
    expect(index.incoming(content.influences[0].toNodeId)).toEqual([]);
  });
});
