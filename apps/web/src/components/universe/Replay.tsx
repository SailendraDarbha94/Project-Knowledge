'use client';

import Link from 'next/link';
import { useEffect, type CSSProperties } from 'react';
import type { Replay, ReplayAction, ReplayDay, TreeRef } from '@yggdrasil/tree';
import { formatDay } from '@/lib/format';
import { entryHref } from '@/lib/links';

/** How many of a day's entries are spelled out. A day seldom has more than one. */
const ENTRIES_SHOWN = 2;

const ICONS = {
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z',
  again:
    'M12 5V1.5L7 6l5 4.5V7a5.5 5.5 0 1 1-5.5 5.5H4.5A7.5 7.5 0 1 0 12 5z',
  close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z',
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d={ICONS[name]} fill="currentColor" />
    </svg>
  );
}

/**
 * The time slider. Closed, it is one button at the foot of the tree. Open, it
 * is a bar with the day in view, what happened on it, and a slider with one
 * stop for every day on which something on the tree happened.
 *
 * It only says which day to show; the scene does the rest (`Scene.tsx`).
 */
export function ReplayBar({
  days,
  replay,
  personal,
  dispatch,
}: {
  days: readonly ReplayDay[];
  /** Null while the tree is shown as it stands. */
  replay: Replay | null;
  /** The reader's own tree, or a published one, when that is what is on screen: its entries are read through it. */
  personal: TreeRef | null;
  dispatch: (action: ReplayAction) => void;
}) {
  // The rest of the page makes room for whichever of the two is showing; see "Replay" in globals.css.
  const state = replay ? 'open' : 'ready';
  useEffect(() => {
    document.documentElement.dataset.replay = state;
    return () => {
      delete document.documentElement.dataset.replay;
    };
  }, [state]);

  if (!replay) {
    return (
      <button
        type="button"
        className="replay-open"
        title="Watch this tree grow, day by day"
        onClick={() =>
          dispatch({
            type: 'open',
            // Someone who asked for less motion is handed the slider and nothing moves by itself.
            play: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          })
        }
      >
        <Icon name="play" />
        Replay
      </button>
    );
  }

  const last = days.length - 1;
  const { day, entries } = days[replay.index];
  const atEnd = replay.index === last;
  const more = entries.length - ENTRIES_SHOWN;

  return (
    <section
      className="replay"
      aria-label="Replay of this tree"
      style={{ '--played': `${(replay.index / last) * 100}%` } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key === 'Escape') dispatch({ type: 'close' });
      }}
    >
      <button
        type="button"
        className="replay__play"
        // The button that opened the replay is gone; the keyboard carries on from here.
        autoFocus
        aria-label={replay.playing ? 'Pause' : atEnd ? 'Play again from the start' : 'Play'}
        onClick={() => dispatch({ type: replay.playing ? 'pause' : 'play' })}
      >
        <Icon name={replay.playing ? 'pause' : atEnd ? 'again' : 'play'} />
      </button>

      {/* Read out when the reader moves the slider, not on every step of a replay that plays by itself. */}
      <div className="replay__day" aria-live={replay.playing ? 'off' : 'polite'}>
        <time dateTime={day}>{formatDay(day)}</time>
        <ul>
          {entries.slice(0, ENTRIES_SHOWN).map(({ node, branch }) => (
            <li key={node.id} style={{ '--branch': branch.color } as CSSProperties}>
              <Link href={entryHref(node.id, branch, personal)}>
                <b>{branch.title}</b>
                {node.headline}
              </Link>
            </li>
          ))}
        </ul>
        {more > 0 && (
          <p>
            and {more} more {more === 1 ? 'entry' : 'entries'} that day
          </p>
        )}
      </div>

      <button
        type="button"
        className="replay__close"
        aria-label="Close the replay"
        title="Back to the tree as it stands"
        onClick={() => dispatch({ type: 'close' })}
      >
        <Icon name="close" />
      </button>

      <input
        type="range"
        className="replay__slider"
        min={0}
        max={last}
        step={1}
        value={replay.index}
        aria-label="Day"
        aria-valuetext={formatDay(day)}
        onChange={(event) => dispatch({ type: 'seek', index: Number(event.target.value) })}
      />
      <p className="replay__ends">
        <span>{formatDay(days[0].day)}</span>
        <span>
          Day {replay.index + 1} of {days.length}
        </span>
        <span>{formatDay(days[last].day)}</span>
      </p>
    </section>
  );
}
