import { BRANCH_SORTS, branchSortSchema, type BranchSort } from '@yggdrasil/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type CSSProperties } from 'react';
import { getTagBranches } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';

type Props = PageProps<'/t/[slug]'>;

const SORT_LABELS: Record<BranchSort, string> = {
  activity: 'Most active',
  entries: 'Most entries',
  watchers: 'Most watched',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: `#${slug}` };
}

export default function TagPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <TagSheet params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function TagSheet({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const sort = branchSortSchema.catch('activity').parse(query.sort);
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const result = await getTagBranches(slug, sort, cursor);
  if (!result) notFound();

  const count = result.tag.branchCount;

  return (
    <section className="tag-sheet">
      <header className="tag-sheet__head">
        <div>
          <Link href="/" className="back">
            ← World tree
          </Link>
          <h1>#{result.tag.slug}</h1>
          <p>
            {count} {count === 1 ? 'storyline' : 'storylines'} under this tag
          </p>
        </div>
        <nav className="sorts" aria-label="Sort storylines">
          {BRANCH_SORTS.map((option) => (
            <Link
              key={option}
              href={`/t/${slug}?sort=${option}`}
              aria-current={option === sort ? 'true' : undefined}
            >
              {SORT_LABELS[option]}
            </Link>
          ))}
        </nav>
      </header>

      <ol className="tag-strip">
        {result.items.map((branch) => (
          <li key={branch.id}>
            <Link
              href={`/n/${branch.headNode.id}`}
              className="story-card"
              style={{ '--branch': branch.color } as CSSProperties}
            >
              <p className="eyebrow">{branch.title}</p>
              <h2>{branch.headNode.headline}</h2>
              <time dateTime={branch.headNode.occurredOn}>
                {branch.status === 'active' && <span className="live-dot" aria-hidden />}
                {formatDay(branch.headNode.occurredOn)}
              </time>
              <dl className="stats">
                <div>
                  <dt>Entries</dt>
                  <dd>{branch.nodeCount}</dd>
                </div>
                <div>
                  <dt>Updates / wk</dt>
                  <dd>{branch.updates7d}</dd>
                </div>
                <div>
                  <dt>Watching</dt>
                  <dd>{formatCount(branch.watcherCount)}</dd>
                </div>
              </dl>
            </Link>
          </li>
        ))}
        {result.nextCursor && (
          <li>
            <Link
              href={`/t/${slug}?sort=${sort}&cursor=${result.nextCursor}`}
              className="more-card"
            >
              More storylines →
            </Link>
          </li>
        )}
      </ol>
    </section>
  );
}
