/** Formatting pinned to one locale and UTC, so server and browser always agree. */

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const dayMonthFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const compactFormat = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** `2026-12-01` → `1 Dec 2026` */
export function formatDay(date: string): string {
  return dayFormat.format(utc(date));
}

/** `2026-12-01T17:20:00Z` → `1 Dec 2026` */
export function formatMoment(moment: string): string {
  return formatDay(moment.slice(0, 10));
}

/** `2022-03-08`, `2022-12-05` → `8 Mar – 5 Dec 2022` */
export function formatPeriod(from: string, until: string | null): string {
  if (!until || until === from) return formatDay(from);
  const sameYear = from.slice(0, 4) === until.slice(0, 4);
  const start = sameYear ? dayMonthFormat.format(utc(from)) : formatDay(from);
  return `${start} – ${formatDay(until)}`;
}

/** `18420` → `18.4K` */
export function formatCount(value: number): string {
  return compactFormat.format(value);
}
