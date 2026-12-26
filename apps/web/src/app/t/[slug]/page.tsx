import {
  BRANCH_SORTS,
  REALMS,
  branchSortSchema,
  realmSlugSchema,
  type BranchSort,
} from '@yggdrasil/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type CSSProperties } from 'react';
import { TreeBackLink } from '@/components/universe/RealmNav';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTagBranches, getTreeOf } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';
import { tagHref } from '@/lib/links';

type Props = PageProps<'/t/[slug]'>;

const SORT_LABELS: Record<BranchSort, string> = {
  activity: 'Most active',
  entries: 'Most entries',
  watchers: 'Most followed',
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
  // Reached from a realm's tree: that realm's storylines come first, and its tree stays behind.
  const realm = realmSlugSchema.safeParse(query.realm).data ?? null;
  const [result, tree] = await Promise.all([
    getTagBranches(slug, sort, cursor, realm ?? undefined),
    getTreeOf(realm),
  ]);
  if (!result) notFound();

  const count = result.tag.branchCount;

  return (
    <section className="tag-sheet">
      <header className="tag-sheet__head">
        <div>
          <TreeAnchor tree={tree} keep={{ tag: slug }} />
          <TreeBackLink />
          <h1>#{result.tag.slug}</h1>
          <p>
            {count} {count === 1 ? 'storyline' : 'storylines'} under this tag
            {realm && count > 1 ? `, ${REALMS[realm].name} first` : ''}
          </p>
        </div>
        <nav className="sorts" aria-label="Sort storylines">
          {BRANCH_SORTS.map((option) => (
            <Link
              key={option}
              href={tagHref(slug, realm, option)}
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
              {branch.realm && (
                <p
                  className="story-card__realm"
                  style={{ '--realm': REALMS[branch.realm].color } as CSSProperties}
                >
                  {REALMS[branch.realm].name}
                </p>
              )}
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
                  <dt>Following</dt>
                  <dd>{formatCount(branch.watcherCount)}</dd>
                </div>
              </dl>
            </Link>
          </li>
        ))}
        {result.nextCursor && (
          <li>
            <Link
              href={`${tagHref(slug, realm, sort)}&cursor=${result.nextCursor}`}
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
