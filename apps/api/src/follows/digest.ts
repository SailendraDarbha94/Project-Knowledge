import { DIGEST_HOUR, growthWords, type DigestFrequency, type NodeSummary } from '@yggdrasil/shared';
import type { Mail } from '../mail/mailer.js';

/*
 * The digest: when the next one is due, and what it says. Nothing here reads
 * a clock or a database, so all of it can be tested with dates of one's own.
 */

const MONDAY = 1;

/** Whether this is a time zone the server knows, such as `Asia/Kolkata`. */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** What the clocks in a time zone show at an instant, as if that were a time in UTC. */
function wallClock(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)!.value);
  return Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second'));
}

/**
 * The instant at which the clocks in a time zone show the given hour on the
 * given day. `day` may run past the end of the month, as with `Date.UTC`.
 */
function instantOf(year: number, month: number, day: number, hour: number, timeZone: string): number {
  const wanted = Date.UTC(year, month, day, hour);
  // How far the zone is from UTC depends on the instant, which is what is being looked for.
  // Twice is enough: the second try already uses the offset that holds near the answer.
  let at = wanted;
  for (let attempt = 0; attempt < 2; attempt++) at = wanted - (wallClock(at, timeZone) - at);
  return at;
}

/**
 * When the next digest is due after `after`: the next morning at eight by the
 * reader's own clock, and for a weekly one the next Monday morning. An
 * unknown time zone counts as UTC.
 */
export function nextDigestAt(
  after: Date,
  frequency: Exclude<DigestFrequency, 'off'>,
  timeZone: string,
): Date {
  const zone = isTimeZone(timeZone) ? timeZone : 'UTC';
  const today = new Date(wallClock(after.getTime(), zone));
  // Today, tomorrow, and on through a week and a day: one of them is a Monday still ahead.
  for (let ahead = 0; ahead <= 8; ahead++) {
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth();
    const day = today.getUTCDate() + ahead;
    if (frequency === 'weekly' && new Date(Date.UTC(year, month, day)).getUTCDay() !== MONDAY) {
      continue;
    }
    const at = instantOf(year, month, day, DIGEST_HOUR, zone);
    if (at > after.getTime()) return new Date(at);
  }
  throw new Error(`No morning found after ${after.toISOString()} in "${zone}"`);
}

/** What one storyline contributes to a digest. */
export interface DigestItem {
  title: string;
  newEntries: NodeSummary[];
  grownEntries: { node: NodeSummary; newPoints: number }[];
  /** True when any of it was drafted by AI and reviewed by nobody. */
  unreviewed: boolean;
}

/** How many storylines, and entries of each, one email spells out. The rest is a count and a link. */
const MAIL_STORYLINES = 12;
const MAIL_ENTRIES = 5;

const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const dayOf = (date: string) => dayFormat.format(new Date(`${date}T00:00:00.000Z`));
const entryHref = (site: string, id: string) => `${site}/n/${id}`;

function storylineText(item: DigestItem, site: string): string {
  const lines = [
    ...item.newEntries.map((node) => ({
      text: `New entry, ${dayOf(node.occurredOn)}: ${node.headline}`,
      id: node.id,
    })),
    ...item.grownEntries.map(({ node, newPoints }) => ({
      text: `${newPoints} new ${newPoints === 1 ? 'point' : 'points'} on: ${node.headline}`,
      id: node.id,
    })),
  ];
  const shown = lines.slice(0, MAIL_ENTRIES);
  const left = lines.length - shown.length;
  return [
    `${item.title}: ${growthWords(item)}`,
    ...shown.map((line) => `  ${line.text}\n  ${entryHref(site, line.id)}`),
    ...(left > 0 ? [`  and ${left} more`] : []),
  ].join('\n');
}

/**
 * The email that says what grew. Everything in it comes from the public
 * storylines; nothing a reader typed is repeated in it except their own
 * handle. Its foot says why it came and how to stop it, with a link that
 * needs no sign-in.
 */
export function digestMail({
  to,
  handle,
  frequency,
  items,
  site,
  stopKey,
}: {
  to: string;
  handle: string;
  frequency: Exclude<DigestFrequency, 'off'>;
  items: readonly DigestItem[];
  /** Where the website is, with no slash at the end. */
  site: string;
  stopKey: string;
}): Mail {
  const [first] = items;
  const others = items.length - 1;
  const shown = items.slice(0, MAIL_STORYLINES);
  const left = items.length - shown.length;
  const key = encodeURIComponent(stopKey);
  return {
    to,
    subject:
      others === 0
        ? `${first.title} has grown on Yggdrasil`
        : `What grew on Yggdrasil: ${first.title} and ${others} more`,
    text: [
      `@${handle}, this was added to the storylines you follow on Yggdrasil.`,
      ...shown.map((item) => storylineText(item, site)),
      ...(left > 0
        ? [`${left} more of your storylines grew too. All of them: ${site}/following`]
        : []),
      ...(items.some((item) => item.unreviewed)
        ? [
            'Some of this was drafted by AI and has not been reviewed by a person. Each point ' +
              'on the site links to its source.',
          ]
        : []),
      `You get this ${frequency === 'daily' ? 'every morning' : 'on Monday mornings'} when ` +
        'something you follow has grown, because you chose it on the Following page.\n' +
        `Change how often, or what you follow: ${site}/following\n` +
        `Stop these emails: ${site}/digest/stop?key=${key}`,
    ].join('\n\n'),
    // For the "unsubscribe" button that mail programs show: it is called without the person's sign-in.
    unsubscribe: `${site}/api/v1/digests/stop?key=${key}`,
  };
}
