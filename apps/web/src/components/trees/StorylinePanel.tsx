'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { formatDay } from '@/lib/format';
import { entryHref, personalTreeHref } from '@/lib/links';
import { fetchStoryline } from '@/lib/trees/api';
import { usePersonalTree, useWritten } from './PersonalTreeScope';
import { AddEntryDialog, EditStorylineDialog } from './StorylineDialogs';

/** A storyline written on a personal tree: the panel beside the scene, as a public one has. */
export function StorylinePanel({ id }: { id: string }) {
  const { tree, scene, sharedBy } = usePersonalTree();
  const written = useWritten(fetchStoryline, tree.id, id);
  const router = useRouter();
  const [open, setOpen] = useState<'add' | 'edit' | null>(null);
  const [deleted, setDeleted] = useState(false);

  // Next keeps recently visited routes mounted but hidden, state included.
  useLayoutEffect(
    () => () => {
      setOpen(null);
      setDeleted(false);
    },
    [],
  );

  if (deleted) return null;
  if (written.status === 'missing') {
    return (
      <div className="tree-bar" role="alert">
        <span>This storyline is not on the tree. It may have been deleted.</span>
        <Link href={personalTreeHref(tree.id)}>Back to {tree.title}</Link>
      </div>
    );
  }

  // The scene already knows the newest entries; they stand in until all of them are here.
  const branch =
    written.status === 'ready'
      ? written.value
      : scene.branches.find((candidate) => candidate.id === id);
  if (!branch) return null;
  const own = sharedBy === null ? tree.written.find((storyline) => storyline.id === id) : undefined;

  return (
    <>
      <aside
        className="branch-panel"
        style={{ '--branch': branch.color } as CSSProperties}
        aria-busy={written.status === 'loading' || undefined}
      >
        <Link href={personalTreeHref(tree.id)} className="back">
          ← {tree.title}
        </Link>
        <div>
          <p className="eyebrow">
            {sharedBy ? `By @${sharedBy} · not reviewed` : 'Written by you'}
            {branch.status === 'concluded' ? ' · concluded' : ''}
          </p>
          <h1>{branch.title}</h1>
        </div>
        {own && (
          <div className="branch-panel__actions">
            <button
              type="button"
              className="pin-button"
              aria-haspopup="dialog"
              onClick={() => setOpen('add')}
            >
              Add an entry
            </button>
            <button
              type="button"
              className="pin-button"
              aria-haspopup="dialog"
              onClick={() => setOpen('edit')}
            >
              Edit storyline
            </button>
          </div>
        )}
        <ol className="timeline">
          {branch.nodes.map((node) => (
            <li key={node.id}>
              <time dateTime={node.occurredOn}>
                {branch.status === 'active' && node.id === branch.headNodeId ? 'Now · ' : ''}
                {formatDay(node.occurredOn)}
              </time>
              <Link href={entryHref(node.id, branch, tree.id)}>{node.headline}</Link>
            </li>
          ))}
        </ol>
        {written.status === 'failed' && (
          <p className="panel__empty" role="alert">
            Its older entries could not be loaded. Reload the page to try again.
          </p>
        )}
      </aside>

      {open === 'add' && own && (
        <AddEntryDialog tree={tree} storyline={own} onClose={() => setOpen(null)} />
      )}
      {open === 'edit' && own && (
        <EditStorylineDialog
          tree={tree}
          storyline={own}
          onDeleted={() => {
            setDeleted(true);
            router.replace(personalTreeHref(tree.id));
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
