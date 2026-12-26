'use client';

import {
  sourceNames,
  type BranchRecap,
  type BranchStatus,
  type RecapStatement,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { formatDay } from '@/lib/format';
import { RecapError, catchUp } from '@/lib/recaps/api';

/**
 * The recaps a reader has open, by storyline. Opening an entry from a recap
 * leaves the storyline's page; coming back, the recap is still there.
 */
const open = new Map<string, BranchRecap>();

type State =
  | { status: 'closed' }
  | { status: 'writing' }
  | { status: 'ready'; recap: BranchRecap }
  | { status: 'failed'; message: string };

/** One or two sentences, and under them the entries they rest on and where those say it comes from. */
function Statement({ statement }: { statement: RecapStatement }) {
  const names = sourceNames(statement.sources);
  return (
    <>
      <p>{statement.text}</p>
      <ul className="recap__backing">
        {statement.entries.map((entry) => (
          <li key={entry.id}>
            <Link href={`/n/${entry.id}`} title={entry.headline}>
              {formatDay(entry.occurredOn)}
              <span className="sr-only">: {entry.headline} (entry)</span>
            </Link>
          </li>
        ))}
        {statement.sources.map((url, index) => (
          <li key={url}>
            <a className="source" href={url} target="_blank" rel="noopener noreferrer">
              {names[index]}
              <span className="sr-only"> (source, opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

function Recap({ recap, status }: { recap: BranchRecap; status: BranchStatus }) {
  const entries =
    recap.entriesRead < recap.entriesTotal
      ? `the newest ${recap.entriesRead} of this storyline’s ${recap.entriesTotal} entries`
      : `this storyline’s ${recap.entriesRead} entries`;
  return (
    <>
      <h3>{status === 'active' ? 'Where things stand' : 'How it ended'}</h3>
      <Statement statement={recap.now} />
      <h3>How it got here</h3>
      <ol>
        {recap.story.map((statement, index) => (
          <li key={index}>
            <Statement statement={statement} />
          </li>
        ))}
      </ol>
      <p className="recap__about">
        Written by AI from {entries}, up to {formatDay(recap.through)}. It can get things wrong:
        each date opens the entry a statement rests on, and each name the source behind it.
      </p>
    </>
  );
}

/**
 * "Catch me up" on a storyline's panel: one press for a short recap of the
 * whole storyline, each statement with its entries and sources.
 */
export function CatchMeUp({
  slug,
  status,
  entries,
}: {
  slug: string;
  status: BranchStatus;
  /** How many entries the storyline has, for saying what is being read. */
  entries: number;
}) {
  const kept = open.get(slug);
  const [state, setState] = useState<State>(
    kept ? { status: 'ready', recap: kept } : { status: 'closed' },
  );
  const id = useId();
  /** Set when the reader closes the recap or leaves, so that an answer still on its way is dropped. */
  const asking = useRef<{ stopped: boolean } | null>(null);

  useEffect(
    () => () => {
      if (asking.current) asking.current.stopped = true;
    },
    [],
  );

  const ask = async () => {
    const request = { stopped: false };
    asking.current = request;
    setState({ status: 'writing' });
    try {
      const recap = await catchUp(slug, () => request.stopped);
      if (recap === null) return;
      open.set(slug, recap);
      setState({ status: 'ready', recap });
    } catch (error) {
      if (request.stopped) return;
      setState({
        status: 'failed',
        message: error instanceof RecapError ? error.message : 'Something went wrong. Try again.',
      });
    }
  };

  const close = () => {
    if (asking.current) asking.current.stopped = true;
    open.delete(slug);
    setState({ status: 'closed' });
  };

  return (
    <>
      <button
        type="button"
        className="recap-button"
        aria-expanded={state.status !== 'closed'}
        aria-controls={id}
        data-open={state.status !== 'closed' || undefined}
        onClick={() => (state.status === 'closed' ? void ask() : close())}
      >
        {state.status === 'closed' ? 'Catch me up' : 'Hide the recap'}
      </button>
      {/* Named and always there, so that a screen reader hears the recap arrive. */}
      <section
        id={id}
        className="recap"
        aria-label="Catch me up"
        aria-live="polite"
        aria-busy={state.status === 'writing'}
        hidden={state.status === 'closed'}
      >
        {state.status === 'writing' && (
          <p className="recap__writing">
            Reading {entries} entries and writing a recap. The first time, this takes a little
            while.
          </p>
        )}
        {state.status === 'failed' && (
          <>
            <p className="recap__failed">{state.message}</p>
            <button type="button" className="recap__again" onClick={() => void ask()}>
              Try again
            </button>
          </>
        )}
        {state.status === 'ready' && <Recap recap={state.recap} status={status} />}
      </section>
    </>
  );
}
