'use client';

import {
  REALMS,
  incomingShare,
  outletCountOf,
  type IncomingInfluence,
  type Media,
  type NodeDetail,
  type Point,
  type RealmSlug,
} from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type CSSProperties,
} from 'react';
import { formatCount, formatDay, formatPeriod } from '@/lib/format';
import { ShareViewButton } from '@/components/share/ShareView';
import { entryHref, storylineHref, tagHref } from '@/lib/links';
import { NewInfoDialog } from './NewInfoDialog';
import { PointSources, SourceMeter, SourcesPanel } from './Sources';
import { SuggestEditDialog } from './SuggestEditDialog';

/** What is different about an entry a person wrote on their own tree. */
export interface WrittenOn {
  /** The tree it is read through. */
  tree: TreeRef;
  /** The handle of whoever wrote it, when that is not the reader. */
  sharedBy: string | null;
  /** Opens the form that changes it. For its writer only. */
  onEdit?: () => void;
}

/** Length of the closing animation in globals.css. */
const LEAVE_MS = 190;

function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

/** One dated point, with a link to where it comes from when it says. */
function PointItem({ point }: { point: Point }) {
  return (
    <li>
      <time dateTime={point.date ?? undefined}>
        {point.date ? formatDay(point.date) : ''}
      </time>
      <p>
        {point.text}
        <PointSources point={point} />
      </p>
    </li>
  );
}

function Chronology({
  node,
  written,
  onOpen,
}: {
  node: NodeDetail;
  written?: WrittenOn;
  onOpen: (href: string) => void;
}) {
  return (
    <section className="panel panel--chronology">
      <h2>What happened</h2>
      {/* A person's own entry may be no more than a headline and a date. */}
      {node.points.length === 0 && (
        <p className="panel__empty">
          {written?.onEdit
            ? 'Nothing more is written here yet. Choose “Edit entry” to add to it.'
            : 'Nothing more is written here.'}
        </p>
      )}
      <ol className="timeline">
        {node.points.map((point, index) => (
          <PointItem key={index} point={point} />
        ))}
      </ol>
      {node.outgoing.length > 0 && (
        <div className="shaped">
          This went on to shape
          {node.outgoing.map((influence) => (
            <button
              key={influence.id}
              type="button"
              style={{ '--branch': influence.toBranch.color } as CSSProperties}
              onClick={() =>
                onOpen(entryHref(influence.toNode.id, influence.toBranch, written?.tree))
              }
            >
              {influence.toBranch.title}
              {influence.toBranch.realm && influence.toBranch.realm !== node.branch.realm
                ? ` · ${REALMS[influence.toBranch.realm].name}`
                : ''}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Questions({ node }: { node: NodeDetail }) {
  return (
    <section className="panel panel--questions">
      <h2>
        Questions <span>{node.questionCount}</span>
      </h2>
      {node.questions.length === 0 ? (
        <p className="panel__empty">Nobody has asked anything here yet.</p>
      ) : (
        node.questions.map((question) => (
          <div key={question.id} className="question">
            <span className="question__votes">{formatCount(question.upvotes)}</span>
            <div>
              <p>{question.body}</p>
              <small>
                @{question.authorHandle} · {question.answerCount}{' '}
                {question.answerCount === 1 ? 'answer' : 'answers'}
              </small>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function MediaPanel({ media }: { media: Media[] }) {
  return (
    <section className="panel panel--media">
      <h2>Images &amp; videos</h2>
      {media.length === 0 ? (
        <p className="panel__empty">No images or videos have been added yet.</p>
      ) : (
        <div className="media-grid">
          {media.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="media-card"
            >
              <span className="media-card__icon" aria-hidden>
                {item.kind === 'youtube' ? '▶' : item.kind === 'image' ? '◩' : '↗'}
              </span>
              <span>
                <span className="media-card__title">{item.title}</span>
                <br />
                <span className="media-card__host">{hostOf(item.url)}</span>
              </span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

function IncomingPanel({
  influence,
  home,
  tree,
  onOpen,
}: {
  influence: IncomingInfluence;
  /** The realm of the node being read. */
  home: RealmSlug | null;
  /** The personal tree the node being read is written on. */
  tree?: TreeRef;
  onOpen: (href: string) => void;
}) {
  // A cause that lives in another realm says so: following it changes trees.
  const elsewhere =
    influence.fromBranch.realm !== home ? influence.fromBranch.realm : null;
  return (
    <section
      className="panel panel--incoming"
      style={
        {
          '--branch': influence.fromBranch.color,
          // Several causes share the column by weight. Whole numbers, because
          // grow factors that sum to less than 1 leave part of the column empty.
          flexGrow: Math.max(1, Math.round(influence.weight * 100)),
        } as CSSProperties
      }
    >
      <p className="eyebrow">
        Flowing in from{' '}
        <Link href={storylineHref(influence.fromBranch, tree)}>
          {influence.fromBranch.title}
        </Link>
        {elsewhere && ` · ${REALMS[elsewhere].name}`}
      </p>
      <h3>{influence.fromNode.headline}</h3>
      <p className="when">{formatDay(influence.fromNode.occurredOn)}</p>
      {influence.summary && <p className="summary">{influence.summary}</p>}
      <ol className="timeline timeline--compact">
        {influence.fromNode.points.map((point, index) => (
          <PointItem key={index} point={point} />
        ))}
      </ol>
      <button
        type="button"
        className="follow"
        onClick={() => onOpen(entryHref(influence.fromNode.id, influence.fromBranch, tree))}
      >
        Follow this thread →
      </button>
    </section>
  );
}

/**
 * One entry, over the scene. `written` is given for an entry on a personal
 * tree, which has no tags, votes, questions or media, and which its writer
 * edits directly instead of proposing a change.
 */
export function NodeOverlay({ node, written }: { node: NodeDetail; written?: WrittenOn }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [proposing, setProposing] = useState<'new-info' | 'edit' | null>(null);
  const headlineId = useId();
  const sourcesId = useId();

  // Next keeps recently visited routes mounted but hidden, state included, so
  // an overlay that was closed must be reopened before it is shown again.
  useLayoutEffect(
    () => () => {
      setLeaving(false);
      setProposing(null);
    },
    [],
  );

  /** Plays the closing animation, then moves on; the camera follows the new URL. */
  const open = useCallback(
    (href: string) => {
      if (leaving) return;
      setLeaving(true);
      window.setTimeout(() => router.push(href), LEAVE_MS);
    },
    [leaving, router],
  );

  const branchHref = storylineHref(node.branch, written?.tree);
  const olderHref = node.olderNodeId
    ? entryHref(node.olderNodeId, node.branch, written?.tree)
    : null;
  const newerHref = node.newerNodeId
    ? entryHref(node.newerNodeId, node.branch, written?.tree)
    : null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') open(branchHref);
      if (event.key === 'ArrowLeft' && olderHref) open(olderHref);
      if (event.key === 'ArrowRight' && newerHref) open(newerHref);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, branchHref, olderHref, newerHref]);

  const split = node.incoming.length > 0;
  const share = split ? incomingShare(node.incoming.map((i) => i.weight)) : 0;

  return (
    <div
      className="overlay-scrim"
      data-leaving={leaving || undefined}
      onClick={() => open(branchHref)}
    >
      {olderHref && (
        <button
          type="button"
          className="step step--older"
          onClick={(event) => {
            event.stopPropagation();
            open(olderHref);
          }}
        >
          <i aria-hidden>←</i>
          Earlier
        </button>
      )}
      {newerHref && (
        <button
          type="button"
          className="step step--newer"
          onClick={(event) => {
            event.stopPropagation();
            open(newerHref);
          }}
        >
          <i aria-hidden>→</i>
          Later
        </button>
      )}

      <article
        className="overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headlineId}
        style={{ '--branch': node.branch.color } as CSSProperties}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="overlay__heading">
          <div className="overlay__eyebrow">
            <p className="eyebrow">
              <Link href={branchHref}>{node.branch.title}</Link>
            </p>
            <span>
              Entry {node.seq}
              {node.isHead ? ' · where things stand' : ''}
              {node.provenance === 'ai_draft' ? ' · AI-drafted, not yet reviewed' : ''}
              {node.provenance === 'reviewed' ? ' · Checked against its sources by a person' : ''}
              {written &&
                (written.sharedBy
                  ? ` · Written by @${written.sharedBy}, not reviewed`
                  : ' · Written by you')}
            </span>
          </div>
          <h1 id={headlineId}>{node.headline}</h1>
          <div className="overlay__meta">
            {/* The newest entry says how fresh it is; past and written entries say when they happened. */}
            {node.isHead && !written ? (
              <time className="overlay__date" dateTime={node.updatedAt}>
                As of {formatDay(node.updatedAt.slice(0, 10))}
              </time>
            ) : (
              <time className="overlay__date" dateTime={node.occurredOn}>
                {formatPeriod(node.occurredOn, node.occurredUntil)}
              </time>
            )}
            <ul className="chips">
              {node.tags.map((tag) => (
                <li key={tag.slug}>
                  <Link href={tagHref(tag.slug, node.branch.realm)} className="chip">
                    #{tag.slug}
                  </Link>
                </li>
              ))}
            </ul>
            {!written && (
              <span className="overlay__votes">▲ {formatCount(node.upvotes)}</span>
            )}
            {/* How widely it is sourced, at a glance; the panel below says by whom. */}
            {node.points.length > 0 && (
              <button
                type="button"
                className="overlay__sources"
                onClick={() => {
                  const panel = document.getElementById(sourcesId);
                  panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                  panel?.focus({ preventScroll: true });
                }}
              >
                <SourceMeter count={outletCountOf(node.points)} />
                <span className="sr-only">: see the sources</span>
              </button>
            )}
            <div className="overlay__actions">
              {/* The header's own button is out of reach behind this entry. */}
              <ShareViewButton label="Share" className="add-info add-info--quiet" />
              {written?.onEdit && (
                <button
                  type="button"
                  className="add-info"
                  aria-haspopup="dialog"
                  onClick={written.onEdit}
                >
                  Edit entry
                </button>
              )}
              {!written && (
                <button
                  type="button"
                  className="add-info add-info--quiet"
                  aria-haspopup="dialog"
                  onClick={() => setProposing('edit')}
                >
                  Suggest edit
                </button>
              )}
              {/* New information only ever goes on the newest entry of a running storyline. */}
              {!written && node.isHead && (
                <button
                  type="button"
                  className="add-info"
                  aria-haspopup="dialog"
                  onClick={() => setProposing('new-info')}
                >
                  Add new info
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            className="overlay__close"
            aria-label="Close"
            onClick={() => open(branchHref)}
          >
            ×
          </button>
        </header>

        <div
          className="overlay__body"
          data-split={split || undefined}
          style={{ '--incoming-share': share } as CSSProperties}
        >
          <div className="overlay__own">
            <Chronology node={node} written={written} onOpen={open} />
            {/* An entry a person wrote has no questions or media, and no sources if it is only a headline. */}
            {(!written || node.points.length > 0) && (
              <div className="overlay__foot">
                <SourcesPanel node={node} id={sourcesId} sharedBy={written?.sharedBy} />
                {!written && (
                  <>
                    <Questions node={node} />
                    <MediaPanel media={node.media} />
                  </>
                )}
              </div>
            )}
          </div>
          {split && (
            <div className="overlay__incoming">
              {node.incoming.map((influence) => (
                <IncomingPanel
                  key={influence.id}
                  influence={influence}
                  home={node.branch.realm}
                  tree={written?.tree}
                  onOpen={open}
                />
              ))}
            </div>
          )}
        </div>
      </article>
      {proposing && (
        // Outside the article, whose click handler would otherwise swallow the backdrop click.
        <div onClick={(event) => event.stopPropagation()}>
          {proposing === 'new-info' ? (
            <NewInfoDialog node={node} onClose={() => setProposing(null)} />
          ) : (
            <SuggestEditDialog node={node} onClose={() => setProposing(null)} />
          )}
        </div>
      )}
    </div>
  );
}
