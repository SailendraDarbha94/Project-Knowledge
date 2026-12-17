import { describe, expect, it } from 'vitest';
import { formatCount, formatDay, formatPeriod, hostOf } from '../src/format';

describe('dates and counts, written as the website writes them', () => {
  it('writes a day', () => {
    expect(formatDay('2026-12-01')).toBe('1 Dec 2026');
    // A timestamp is read by its date.
    expect(formatDay('2026-07-29T10:15:00.000Z')).toBe('29 Jul 2026');
  });

  it('writes a period, naming the year once when both ends share it', () => {
    expect(formatPeriod('2022-03-08', '2022-12-05')).toBe('8 Mar – 5 Dec 2022');
    expect(formatPeriod('1985-11-20', '1995-08-31')).toBe('20 Nov 1985 – 31 Aug 1995');
    expect(formatPeriod('2022-03-08', null)).toBe('8 Mar 2022');
    expect(formatPeriod('2022-03-08', '2022-03-08')).toBe('8 Mar 2022');
  });

  it('shortens large counts', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(18420)).toBe('18.4K');
    expect(formatCount(2_000_000)).toBe('2M');
  });

  it('names the site a source is on', () => {
    expect(hostOf('https://www.reuters.com/world/some-story?x=1')).toBe('reuters.com');
    expect(hostOf('https://en.wikipedia.org/wiki/Windows_1.0')).toBe('en.wikipedia.org');
  });
});
