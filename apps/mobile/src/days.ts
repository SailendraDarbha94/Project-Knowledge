/**
 * Calendar days, which the API writes as `2026-12-25`, and the `Date`s that
 * the phone's own calendar deals in. A day here is always the reader's own,
 * whatever their time zone.
 */

const two = (value: number) => String(value).padStart(2, '0');

/** The reader's calendar day at that moment. */
export function toDay(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/**
 * A moment within that day. Noon, so that clocks changing for summer, or the
 * phone's calendar and its JavaScript disagreeing on a zone's offset a century
 * ago, cannot push it into the day before or after.
 */
export function fromDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
}

export const today = () => toDay(new Date());
