'use client';

import {
  describeView,
  focusFromPath,
  isTreeView,
  SHARE_PARAMS,
  shareQuery,
  type ViewWords,
} from '@yggdrasil/tree';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from '@/components/trees/Dialog';
import { useTree } from '@/components/universe/TreeProvider';
import { pictureName, takePicture } from '@/lib/share/picture';
import { scene } from './scene';

/** A view as it was when the reader asked to share it. */
interface Shared {
  link: string;
  words: ViewWords;
  /** Whether the link also says how the tree was turned and zoomed by hand. */
  byHand: boolean;
  /** Who can open the link, when that is not everybody. */
  limit: string | null;
  /** Resolves to null when no picture could be taken. */
  picture: Promise<Blob | null>;
}

const SITE_NAME = / · Yggdrasil$/;

/** Not everybody who is offered a way to share goes through with it. */
const gaveUp = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/**
 * Opens "Share this view": a link that opens the tree as it stands now, and a
 * picture of it. The link is the page's own address, with the tree on screen
 * and the way the reader has turned it added where the address does not say
 * (`share.ts` in `packages/tree`).
 *
 * `label` is said in full by the button; without one it is an icon, which
 * spells itself out where the header has the room.
 */
export function ShareViewButton({ label, className }: { label?: string; className?: string }) {
  const pathname = usePathname();
  const tree = useTree();
  const [shared, setShared] = useState<Shared | null>(null);

  // Next keeps recently visited routes mounted but hidden: a dialog left open
  // on one must not be there on the way back.
  useLayoutEffect(() => () => setShared(null), []);

  // A list of trees, or a form, is not a view of one.
  if (!tree || !isTreeView(pathname)) return null;

  const open = () => {
    const url = new URL(window.location.href);
    url.hash = '';
    for (const name of SHARE_PARAMS) url.searchParams.delete(name);
    const byHand = scene.byHand();
    for (const [name, value] of shareQuery(url.pathname, url.searchParams, tree, byHand)) {
      url.searchParams.set(name, value);
    }
    const words = describeView(
      tree,
      focusFromPath(url.pathname),
      document.title.replace(SITE_NAME, ''),
    );
    const personal = tree.personal && !tree.personal.published ? tree.personal : null;
    setShared({
      link: url.href,
      words,
      byHand: byHand !== null,
      limit: !personal
        ? null
        : url.pathname.startsWith('/y/')
          ? `This is ${personal.sharedBy ? `@${personal.sharedBy}’s` : 'your'} own tree: the link opens it only for the people it is shared with.`
          : `People who cannot see ${personal.title} get this on its realm’s own tree instead.`,
      // Taken now, before the dialog is over the page.
      picture: takePicture(scene.frame, { words, address: `${url.host}${url.pathname}` }).catch(
        () => null,
      ),
    });
  };

  return (
    <>
      <button
        type="button"
        className={className ?? 'share-button'}
        aria-haspopup="dialog"
        title={label ? undefined : 'Share this view'}
        onClick={open}
      >
        {label ?? (
          <>
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
              <path
                d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <circle cx="6" cy="12" r="2.7" fill="currentColor" />
              <circle cx="18" cy="5.5" r="2.7" fill="currentColor" />
              <circle cx="18" cy="18.5" r="2.7" fill="currentColor" />
            </svg>
            <span>Share view</span>
          </>
        )}
      </button>
      {shared && (
        <Dialog label="Share this view" onClose={() => setShared(null)}>
          {(close) => <SharePanel shared={shared} close={close} />}
        </Dialog>
      )}
    </>
  );
}

type Picture = { status: 'taking' | 'none' } | { status: 'taken'; file: File; url: string };

function SharePanel({ shared, close }: { shared: Shared; close: () => void }) {
  const { link, words } = shared;
  const [picture, setPicture] = useState<Picture>({ status: 'taking' });
  const [said, setSaid] = useState<{ text: string; failed?: boolean } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    void shared.picture.then((blob) => {
      if (cancelled) return;
      if (!blob) return setPicture({ status: 'none' });
      const file = new File([blob], pictureName(words.title), { type: 'image/png' });
      url = URL.createObjectURL(file);
      setPicture({ status: 'taken', file, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [shared.picture, words.title]);

  // What this browser can do with a link and with a picture. A phone can
  // hand either to another app; a computer mostly copies and saves.
  const can = useMemo(() => {
    const file = picture.status === 'taken' ? picture.file : null;
    return {
      share: typeof navigator.share === 'function',
      sharePicture:
        file !== null &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }),
      copyPicture:
        typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function',
    };
  }, [picture]);

  const attempt = async (work: () => Promise<string | void>, failure: string) => {
    try {
      const text = await work();
      setSaid(text ? { text } : null);
    } catch (error) {
      if (!gaveUp(error)) setSaid({ text: failure, failed: true });
    }
  };

  const copyLink = () =>
    attempt(async () => {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
      } else {
        // A page that was not loaded over https has no clipboard to write to.
        field.current?.select();
        if (!document.execCommand('copy')) throw new Error('not copied');
      }
      return 'Link copied.';
    }, 'The link could not be copied. Select it above and copy it yourself.');

  const shareLink = () =>
    attempt(
      () => navigator.share({ title: `${words.title} · Yggdrasil`, url: link }),
      'The link could not be shared from here. Copy it instead.',
    );

  const taken = picture.status === 'taken' ? picture : null;
  const copyPicture = (file: File) =>
    attempt(async () => {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
      return 'Picture copied.';
    }, 'The picture could not be copied. Save it instead.');
  const sharePicture = (file: File) =>
    attempt(
      () => navigator.share({ files: [file], title: `${words.title} · Yggdrasil` }),
      'The picture could not be shared from here. Save it instead.',
    );

  return (
    <>
      <h2>Share this view</h2>
      <p className="account__lead">
        <strong>{words.title}</strong> · {words.detail}. Whoever opens the link sees the tree as you
        have it now{shared.byHand ? ', turned and zoomed the same way' : ''}.
        {shared.limit ? ` ${shared.limit}` : ''}
      </p>

      <div className="share-view__link">
        <label>
          Link
          <input
            ref={field}
            readOnly
            value={link}
            spellCheck={false}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
        <button
          type="button"
          // Where the keyboard starts, so that Enter copies. A dialog looks for
          // this attribute as it opens, and React leaves it out of the page.
          ref={(button) => button?.setAttribute('autofocus', '')}
          onClick={() => void copyLink()}
        >
          Copy link
        </button>
        {can.share && (
          <button type="button" onClick={() => void shareLink()}>
            Send link…
          </button>
        )}
      </div>

      <figure className="share-view__picture" data-status={picture.status}>
        {taken ? (
          // The picture is made in the browser, so there is no address for an image loader to fetch.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={taken.url} alt={`A picture of this view: ${words.title}`} />
        ) : (
          <figcaption role="status">
            {picture.status === 'taking'
              ? 'Taking a picture…'
              : 'No picture could be taken of this view. The link works all the same.'}
          </figcaption>
        )}
      </figure>
      {taken && (
        <div className="share-view__actions">
          <a href={taken.url} download={taken.file.name}>
            Save picture
          </a>
          {can.copyPicture && (
            <button type="button" onClick={() => void copyPicture(taken.file)}>
              Copy picture
            </button>
          )}
          {can.sharePicture && (
            <button type="button" onClick={() => void sharePicture(taken.file)}>
              Send picture…
            </button>
          )}
        </div>
      )}

      {said && (
        <p
          className="account__note"
          data-kind={said.failed ? 'error' : 'info'}
          role={said.failed ? 'alert' : 'status'}
        >
          {said.text}
        </p>
      )}
      <button type="button" className="account__primary" onClick={close}>
        Done
      </button>
    </>
  );
}
