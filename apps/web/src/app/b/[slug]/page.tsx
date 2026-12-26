import type { BranchStatus } from '@yggdrasil/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type CSSProperties } from 'react';
import { SourceMeter } from '@/components/overlay/Sources';
import { CatchMeUp } from '@/components/recap/CatchMeUp';
import { FollowButton } from '@/components/follows/FollowButton';
import { PinButton } from '@/components/trees/PinButton';
import { TreeBackLink } from '@/components/universe/RealmNav';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getBranch, getTreeOf } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';
import { tagHref } from '@/lib/links';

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
  // Shown on the tree already on screen when it has this storyline; otherwise on its realm's.
  const tree = await getTreeOf(branch.realm);

  return (
    <aside
      className="branch-panel"
      style={{ '--branch': branch.color } as CSSProperties}
    >
      <TreeAnchor tree={tree} keep={{ branch: branch.slug }} />
      <TreeBackLink />
      <div>
        <p className="eyebrow">
          {STATUS_LABELS[branch.status]}
        </p>
        <h1>{branch.title}</h1>
      </div>
      <div className="branch-panel__actions">
        {/* A merged thread comes along with the storyline it flowed into; it is not pinned or followed by itself. */}
        {branch.status !== 'merged' && (
          <>
            <FollowButton slug={branch.slug} title={branch.title} />
            <PinButton slug={branch.slug} title={branch.title} />
          </>
        )}
        {/* Offered when this copy of the site can have recaps written. The recap opens under the buttons. */}
        {branch.recap && (
          <CatchMeUp slug={branch.slug} status={branch.status} entries={branch.nodeCount} />
        )}
      </div>
      <dl className="stats">
        <div>
          <dt>Entries</dt>
          <dd>{branch.nodeCount}</dd>
        </div>
        <div>
          <dt>Following</dt>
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
            <Link href={tagHref(tag, branch.realm)} className="chip">
              #{tag}
            </Link>
          </li>
        ))}
      </ul>
      <ol className="timeline">
        {branch.nodes.map((node) => (
          <li key={node.id}>
            <span className="timeline__when">
              <time dateTime={node.occurredOn}>
                {branch.status === 'active' && node.id === branch.headNodeId ? 'Now · ' : ''}
                {formatDay(node.occurredOn)}
              </time>
              {/* How many outlets the entry draws on, so a thinly sourced one shows before it is opened. */}
              {node.outletCount !== undefined && <SourceMeter count={node.outletCount} />}
            </span>
            <Link href={`/n/${node.id}`}>{node.headline}</Link>
          </li>
        ))}
      </ol>
    </aside>
  );
}
