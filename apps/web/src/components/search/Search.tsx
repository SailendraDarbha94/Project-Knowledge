'use client';

import {
  REALMS,
  SEARCH_LIMITS,
  markTerms,
  searchTerms,
  type SearchResults,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useNoteEntries, useTree } from '@/components/universe/TreeProvider';
import { formatDay } from '@/lib/format';
import { tagHref } from '@/lib/links';
import { remembered, search } from '@/lib/search/api';

/** How long typing has to pause before the server is asked. */
const PAUSE_MS = 140;

/** One thing that was found: a line to choose, and where choosing it leads. */
interface Option {
  key: string;
  href: string;
  /** For an entry: its id and its storyline, so the camera knows the thread before the page has loaded. */
  entry?: { id: string; slug: string };
  line: ReactNode;
}

/** A text with the words that were looked for set apart. */
function Marked({ text, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {markTerms(text, terms).map((part, i) =>
        part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>,
      )}
    </>
  );
}

const STATUS_WORDS = { active: null, concluded: 'concluded', merged: 'merged thread' } as const;

/**
 * Everything that was found as one list, in the order it is shown, so the
 * arrow keys can walk it from the first storyline to the last entry.
 */
function optionsOf(
  results: SearchResults,
  /** The realm whose tree is on screen, when a tag found is one of its roots. */
  realmOf: (tagSlug: string) => keyof typeof REALMS | null,
): { heading: string; options: Option[] }[] {
  const { terms } = results;
  return [
    {
      heading: 'Storylines',
      options: results.branches.map((branch) => ({
        key: `b:${branch.id}`,
        href: `/b/${branch.slug}`,
        line: (
          <>
            <i className="search__dot" style={{ '--branch': branch.color } as CSSProperties} />
            <span className="search__text">
              <strong>
                <Marked text={branch.title} terms={terms} />
              </strong>
              <small>
                {[
                  branch.realm ? REALMS[branch.realm].name : null,
                  `${branch.nodeCount} ${branch.nodeCount === 1 ? 'entry' : 'entries'}`,
                  STATUS_WORDS[branch.status],
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </>
        ),
      })),
    },
    {
      heading: 'Roots',
      options: results.tags.map((tag) => ({
        key: `t:${tag.slug}`,
        href: tagHref(tag.slug, realmOf(tag.slug)),
        line: (
          <>
            <i className="search__hash">#</i>
            <span className="search__text">
              <strong>
                <Marked text={tag.name} terms={terms} />
              </strong>
              <small>
                A tag on {tag.branchCount} {tag.branchCount === 1 ? 'storyline' : 'storylines'}
              </small>
            </span>
          </>
        ),
      })),
    },
    {
      heading: 'Entries',
      options: results.nodes.map((node) => ({
        key: `n:${node.id}`,
        href: `/n/${node.id}`,
        entry: { id: node.id, slug: node.branch.slug },
        line: (
          <>
            <i className="search__dot" style={{ '--branch': node.branch.color } as CSSProperties} />
            <span className="search__text">
              <strong>
                <Marked text={node.headline} terms={terms} />
              </strong>
              {node.excerpt && (
                <span className="search__quote">
                  <Marked text={node.excerpt} terms={terms} />
                </span>
              )}
              <small>
                {node.branch.title} · {formatDay(node.occurredOn)}
              </small>
            </span>
          </>
        ),
      })),
    },
  ].filter((group) => group.options.length > 0);
}

/**
 * The search itself: a field, and under it what was found. Choosing a result
 * closes it and opens the result's own page, which is what sends the camera
 * there: every page of the site is a place the camera stands.
 */
function SearchDialog({
  query,
  onQuery,
  onClose,
}: {
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const tree = useTree();
  const noteEntries = useNoteEntries();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    // What was typed last time is still there, selected: typing replaces it.
    input.current?.focus();
    input.current?.select();
  }, []);

  /** What to ask the server for. Null while there is too little to go on. */
  const asking =
    query.trim().length >= SEARCH_LIMITS.queryMin && searchTerms(query).length > 0
      ? query.trim()
      : null;
  const [answer, setAnswer] = useState<{ to: string; results: SearchResults } | null>(() => {
    const before = asking ? remembered(asking) : undefined;
    return asking && before ? { to: asking, results: before } : null;
  });
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!asking) return;
    const before = remembered(asking);
    if (before) {
      setAnswer({ to: asking, results: before });
      return;
    }
    const controller = new AbortController();
    setFailed(null);
    const timer = setTimeout(() => {
      search(asking, controller.signal).then(
        (results) => setAnswer({ to: asking, results }),
        () => {
          if (!controller.signal.aborted) setFailed(asking);
        },
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asking]);

  // The last answer stays while the next one is on its way, so the list does not blink at every letter.
  const results = asking ? (answer?.results ?? null) : null;
  const waiting = asking !== null && answer?.to !== asking && failed !== asking;
  const roots = tree?.tags;
  const realm = tree?.realm ?? null;
  const groups = useMemo(
    () =>
      results
        ? optionsOf(results, (slug) => (roots?.some((tag) => tag.slug === slug) ? realm : null))
        : [],
    [results, roots, realm],
  );
  const options = useMemo(() => groups.flatMap((group) => group.options), [groups]);

  // Which result is marked, and in which answer: a new answer starts again from its first.
  const [marked, setMarked] = useState<{ among: SearchResults | null; at: number }>({
    among: null,
    at: 0,
  });
  const active = marked.among === results ? marked.at : 0;
  const setActive = (at: number) => setMarked({ among: results, at });
  const activeId = options[active] ? `${listId}-${active}` : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const close = () => dialog.current?.close();
  /** What every way of choosing a result does before its page opens. */
  const leaveFor = (option: Option) => {
    if (option.entry) noteEntries([option.entry.id], option.entry.slug);
    close();
    // Closing hands the keyboard back to the button that opened search. The
    // reader has left for somewhere else, so it is not left ringed behind them.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    // The node overlay listens for Escape and the arrow keys on the window.
    event.stopPropagation();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + options.length) % options.length);
    } else if (event.key === 'Enter') {
      // Enter in the field goes to the marked result, wherever the pointer is.
      const option = options[active];
      if (!option || event.target !== input.current) return;
      event.preventDefault();
      leaveFor(option);
      router.push(option.href);
    }
  };

  let position = 0;
  return (
    <dialog
      ref={dialog}
      className="search"
      aria-label="Search"
      onClose={onClose}
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onKeyDown={onKeyDown}
    >
      <div className="search__panel">
        <div className="search__field">
          <Glass />
          <input
            ref={input}
            type="text"
            inputMode="search"
            enterKeyHint="go"
            role="combobox"
            aria-label="Search storylines, tags and entries"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={SEARCH_LIMITS.queryChars}
            placeholder="A person, a place, a topic…"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          {/* Says the key that closes it where there are keys, and the word where there are none. */}
          <button type="button" className="search__close" aria-label="Close search" onClick={close}>
            <kbd aria-hidden>esc</kbd>
            <span aria-hidden>Close</span>
          </button>
        </div>

        <div
          id={listId}
          role="listbox"
          aria-label="What was found"
          className="search__found"
          data-waiting={waiting || undefined}
        >
          {groups.map((group) => (
            <div key={group.heading} role="group" aria-label={group.heading}>
              <h3 aria-hidden>{group.heading}</h3>
              {group.options.map((option) => {
                const at = position++;
                return (
                  <Link
                    key={option.key}
                    id={`${listId}-${at}`}
                    href={option.href}
                    // A list that changes with every letter would fetch a page for each line of it.
                    prefetch={false}
                    role="option"
                    aria-selected={at === active}
                    // The field keeps the keyboard; the arrow keys choose.
                    tabIndex={-1}
                    className="search__option"
                    onPointerMove={() => setActive(at)}
                    onClick={(event) => {
                      // Held with a key, a click opens the result in another tab and search stays.
                      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                      leaveFor(option);
                    }}
                  >
                    {option.line}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        <p
          className="search__status"
          role="status"
          // Which keys do what is of no use on a touch screen: see search.css.
          data-keys={(results !== null && options.length > 0 && results.nodeCount <= results.nodes.length) || undefined}
        >
          {!asking ? (
            'Looks through every public storyline, its tags and its entries. Choose a result and the tree turns to it.'
          ) : failed === asking ? (
            'Search could not be reached. Check the connection and type again.'
          ) : !results ? (
            'Searching…'
          ) : options.length === 0 ? (
            waiting ? (
              'Searching…'
            ) : (
              <>Nothing found for “{asking}”. Try fewer words, or another spelling.</>
            )
          ) : results.nodeCount > results.nodes.length ? (
            `Showing the best ${results.nodes.length} of ${results.nodeCount} entries. Add a word to narrow it down.`
          ) : (
            <>
              <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>↵</kbd> to go there
            </>
          )}
        </p>
      </div>
    </dialog>
  );
}

function Glass() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden className="search__glass">
      <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m10.6 10.6 3.6 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Whether a key press is somebody typing into a field, which "/" must not interrupt. */
function typingInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * The way into search, in the header. Also opened with "/" from anywhere on
 * the site, and with Ctrl or ⌘ and K.
 */
export function SearchButton() {
  const [open, setOpen] = useState(false);
  // Kept while the site is open, so opening search again shows what was looked for last.
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const combo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      const slash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (!combo && !slash) return;
      // Not while a form or another dialog has the reader's attention.
      if (document.querySelector('dialog[open]')) return;
      if (slash && typingInto(event.target)) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        className="search-button"
        // Named here, not by the word inside: a narrow screen hides the word.
        aria-label="Search"
        aria-haspopup="dialog"
        aria-keyshortcuts="/"
        onClick={() => setOpen(true)}
      >
        <Glass />
        <span>Search</span>
        <kbd aria-hidden>/</kbd>
      </button>
      {open && <SearchDialog query={query} onQuery={setQuery} onClose={() => setOpen(false)} />}
    </>
  );
}
