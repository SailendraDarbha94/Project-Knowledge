'use client';

import { storylineCount } from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useState } from 'react';
import { formatMoment } from '@/lib/format';
import { storylineHref } from '@/lib/links';
import { ObjectTo } from '@/components/account/ObjectTo';
import { PublishTree } from '@/components/community/PublishTree';
import { Dialog } from './Dialog';
import { EditTree } from './EditTree';
import { usePersonalTree } from './PersonalTreeScope';
import { ShareTree } from './ShareTree';
import { BlockPerson, LeaveTree, ReportTree } from './SharedTrees';
import { WriteStorylineDialog } from './StorylineDialogs';
import { storylinesWord } from './TreesDialog';

type Open = 'edit' | 'write' | 'share' | 'publish' | 'report' | 'block' | 'leave' | null;

/**
 * Along the foot of a personal tree: what it is, whose it is, and what the
 * reader may do with it.
 */
export function TreeBar() {
  const { at, tree, scene, sharedBy } = usePersonalTree();
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  // Next keeps recently visited routes mounted but hidden: a dialog that led
  // away from here must not be there on the way back.
  useLayoutEffect(() => () => setOpen(null), []);

  if (!tree) return null;
  const count = storylineCount(tree);

  return (
    <>
      <div className="tree-bar">
        {tree.takenDown && (
          <p className="tree-bar__notice">
            <span>
              Taken down on {formatMoment(tree.takenDown.since)}. The reason given: “
              {tree.takenDown.reason}” Only you can see this tree now.
              <ObjectTo />
            </span>
          </p>
        )}
        <span>
          <strong>{tree.title}</strong> ·{' '}
          {sharedBy ? `@${sharedBy}’s own tree, not reviewed` : 'your own tree'} ·{' '}
          {count === 0 ? 'nothing on it yet' : storylinesWord(count)}
          {tree.readerCount
            ? ` · shared with ${tree.readerCount} ${tree.readerCount === 1 ? 'person' : 'people'}`
            : ''}
        </span>
        <span className="tree-bar__actions">
          {sharedBy ? (
            <>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('report')}>
                Report
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('block')}>
                Block @{sharedBy}
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('leave')}>
                Remove from my list
              </button>
            </>
          ) : (
            <>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('write')}>
                Write a storyline
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('edit')}>
                {count === 0 ? 'Add public storylines' : 'Edit tree'}
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('share')}>
                Share
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen('publish')}>
                Publish
              </button>
            </>
          )}
        </span>
      </div>
      <nav className="sr-only" aria-label="Storylines on this tree">
        <h1>{tree.title}</h1>
        <ul>
          {scene.branches
            .filter((branch) => branch.attachToNodeId === null)
            .map((branch) => (
              <li key={branch.id}>
                <Link href={storylineHref(branch, at)}>{branch.title}</Link>
              </li>
            ))}
        </ul>
      </nav>

      {open === 'write' && <WriteStorylineDialog tree={tree} onClose={close} />}
      {open === 'edit' && (
        <Dialog label="Edit tree" wide onClose={close}>
          {(done) => <EditTree tree={tree} close={done} />}
        </Dialog>
      )}
      {open === 'share' && (
        <Dialog label="Share this tree" onClose={close}>
          {(done) => <ShareTree tree={tree} close={done} />}
        </Dialog>
      )}
      {open === 'publish' && (
        <Dialog label="Publish this tree" onClose={close}>
          {(done) => <PublishTree tree={tree} close={done} />}
        </Dialog>
      )}
      {open === 'report' && sharedBy && (
        <Dialog label="Report this tree" onClose={close}>
          {(done) => <ReportTree tree={tree} close={done} />}
        </Dialog>
      )}
      {open === 'block' && sharedBy && (
        <Dialog label={`Block @${sharedBy}`} onClose={close}>
          {(done) => <BlockPerson
              handle={sharedBy}
              onBlocked={() => {
                done();
                router.push('/');
              }}
              close={done}
            />}
        </Dialog>
      )}
      {open === 'leave' && sharedBy && (
        <Dialog label="Remove this tree from your list" onClose={close}>
          {(done) => <LeaveTree tree={tree} sharedBy={sharedBy} close={done} />}
        </Dialog>
      )}
    </>
  );
}
