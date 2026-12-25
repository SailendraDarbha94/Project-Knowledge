'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useState } from 'react';
import { NodeOverlay } from '@/components/overlay/NodeOverlay';
import { storylineHref } from '@/lib/links';
import { fetchEntry } from '@/lib/trees/api';
import { usePersonalTree, useWritten } from './PersonalTreeScope';
import { EditEntryDialog } from './StorylineDialogs';

/** An entry written on a personal tree, in the overlay a public one opens in. */
export function WrittenEntry({ storylineId, id }: { storylineId: string; id: string }) {
  const { tree, sharedBy } = usePersonalTree();
  const written = useWritten(fetchEntry, tree.id, id);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleted, setDeleted] = useState(false);

  // Next keeps recently visited routes mounted but hidden, state included.
  useLayoutEffect(
    () => () => {
      setEditing(false);
      setDeleted(false);
    },
    [],
  );

  const back = storylineHref({ slug: storylineId, written: true }, tree.id);
  if (deleted || written.status === 'loading') return null;
  if (written.status !== 'ready') {
    return (
      <div className="tree-bar" role="alert">
        <span>
          {written.status === 'missing'
            ? 'This entry is not on the tree. It may have been deleted.'
            : 'This entry could not be loaded. Reload the page to try again.'}
        </span>
        <Link href={back}>Back to the storyline</Link>
      </div>
    );
  }

  const node = written.value;
  const own =
    sharedBy === null
      ? tree.written.find((storyline) => storyline.id === node.branch.id)
      : undefined;

  return (
    <>
      <NodeOverlay
        node={node}
        written={{
          treeId: tree.id,
          sharedBy,
          onEdit: own ? () => setEditing(true) : undefined,
        }}
      />
      {editing && own && (
        <EditEntryDialog
          tree={tree}
          node={node}
          only={own.nodeCount === 1}
          onDeleted={() => {
            setDeleted(true);
            router.replace(back);
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
