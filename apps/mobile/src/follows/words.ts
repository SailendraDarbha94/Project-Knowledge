/**
 * Words and times for what a reader follows. Dates are spelled out by hand,
 * like the rest of the app's: `Intl` is not complete in every phone's
 * JavaScript engine.
 */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A moment by the phone's own clock: `Monday 28 Dec, 8:00`. */
export function formatDue(moment: Date): string {
  const minutes = String(moment.getMinutes()).padStart(2, '0');
  return `${DAYS[moment.getDay()]} ${moment.getDate()} ${MONTHS[moment.getMonth()]}, ${moment.getHours()}:${minutes}`;
}

/**
 * A time zone for a phone that cannot name its own, from how far its clock is
 * from UTC (`Date.getTimezoneOffset`, so minutes *behind* UTC). The fixed
 * zones only come in whole hours and know no summer time, so this can be up
 * to an hour off: better than a digest by London's clock everywhere.
 */
export function zoneFromOffset(minutesBehindUtc: number): string {
  const hours = Math.round(minutesBehindUtc / 60);
  // The names read backwards: `Etc/GMT-5` is five hours *ahead* of UTC.
  return hours === 0 ? 'UTC' : `Etc/GMT${hours > 0 ? '+' : '-'}${Math.abs(hours)}`;
}

/** The time zone this phone keeps, such as `Asia/Kolkata`: a digest goes out by the reader's clock. */
export function deviceTimeZone(): string {
  try {
    const named = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (named) return named;
  } catch {
    // An engine without `Intl`: go by the clock.
  }
  return zoneFromOffset(new Date().getTimezoneOffset());
}

export const entriesWord = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;
export const pointsWord = (count: number) => `${count} new ${count === 1 ? 'point' : 'points'}`;
