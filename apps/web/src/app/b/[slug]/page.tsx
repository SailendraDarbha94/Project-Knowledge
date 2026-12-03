import type { BranchStatus } from '@yggdrasil/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type CSSProperties } from 'react';
import { getBranch } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';

type Props = PageProps<'/b/[slug]'>;

const STATUS_LABELS: Record<BranchStatus, string> = {
  active: 'Storyline',
  concluded: 'Concluded storyline',
  merged: 'Merged thread',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const branch = await getBranch(slug);
  return branch ? { title: branch.title } : {};
}

export default function BranchPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <BranchPanel params={params} />
    </Suspense>
  );
}

async function BranchPanel({ params }: Pick<Props, 'params'>) {
  const { slug } = await params;
  const branch = await getBranch(slug);
  if (!branch) notFound();

  return (
    <aside
      className="branch-panel"
      style={{ '--branch': branch.color } as CSSProperties}
    >
      <Link href="/" className="back">
        ← World tree
      </Link>
      <div>
        <p className="eyebrow">
          {STATUS_LABELS[branch.status]}
        </p>
        <h1>{branch.title}</h1>
      </div>
      <dl className="stats">
        <div>
          <dt>Entries</dt>
          <dd>{branch.nodeCount}</dd>
        </div>
        <div>
          <dt>Watching</dt>
          <dd>{formatCount(branch.watcherCount)}</dd>
        </div>
        <div>
          <dt>Updates / wk</dt>
          <dd>{branch.updates7d}</dd>
        </div>
      </dl>
      <ul className="chips">
        {branch.tags.map((tag) => (
          <li key={tag}>
            <Link href={`/t/${tag}`} className="chip">
              #{tag}
            </Link>
          </li>
        ))}
      </ul>
      <ol className="timeline">
        {branch.nodes.map((node) => (
          <li key={node.id}>
            <time dateTime={node.occurredOn}>
              {branch.status === 'active' && node.id === branch.headNodeId ? 'Now · ' : ''}
              {formatDay(node.occurredOn)}
            </time>
            <Link href={`/n/${node.id}`}>{node.headline}</Link>
          </li>
        ))}
      </ol>
    </aside>
  );
}
