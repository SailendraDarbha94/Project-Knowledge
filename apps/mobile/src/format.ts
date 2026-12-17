/**
 * Dates and counts as the website writes them. Spelled out by hand instead of
 * through `Intl`, which is not complete in every phone's JavaScript engine.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(date: string): { day: number; month: string; year: string } {
  const [year, month, day] = date.slice(0, 10).split('-');
  return { day: Number(day), month: MONTHS[Number(month) - 1] ?? '', year };
}

/** `2026-12-01` → `1 Dec 2026` */
export function formatDay(date: string): string {
  const { day, month, year } = parts(date);
  return `${day} ${month} ${year}`;
}

/** `2022-03-08`, `2022-12-05` → `8 Mar – 5 Dec 2022` */
export function formatPeriod(from: string, until: string | null): string {
  if (!until || until === from) return formatDay(from);
  const start = parts(from);
  const sameYear = start.year === parts(until).year;
  return `${sameYear ? `${start.day} ${start.month}` : formatDay(from)} – ${formatDay(until)}`;
}

/** `18420` → `18.4K` */
export function formatCount(value: number): string {
  for (const [size, suffix] of [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ] as const) {
    if (value >= size) {
      const scaled = Math.round((value / size) * 10) / 10;
      return `${scaled}${suffix}`;
    }
  }
  return String(value);
}

/** `https://www.reuters.com/world/…` → `reuters.com` */
export function hostOf(url: string): string {
  const match = /^[a-z]+:\/\/([^/:?#]+)/i.exec(url);
  return (match?.[1] ?? url).replace(/^www\./, '');
}
