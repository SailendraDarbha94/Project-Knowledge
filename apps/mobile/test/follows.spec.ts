import { describe, expect, it } from 'vitest';
import { entriesWord, formatDue, pointsWord, zoneFromOffset } from '../src/follows/words';

describe('when the next digest is due', () => {
  it('is written by the phone’s own clock', () => {
    expect(formatDue(new Date(2026, 11, 28, 8, 0))).toBe('Monday 28 Dec, 8:00');
    expect(formatDue(new Date(2027, 0, 3, 17, 5))).toBe('Sunday 3 Jan, 17:05');
  });
});

describe('a time zone from the clock alone', () => {
  it('names the fixed zone that many hours from UTC, whose names read backwards', () => {
    expect(zoneFromOffset(0)).toBe('UTC');
    // New York in winter is five hours behind.
    expect(zoneFromOffset(300)).toBe('Etc/GMT+5');
    // Tokyo is nine hours ahead.
    expect(zoneFromOffset(-540)).toBe('Etc/GMT-9');
  });

  it('settles for the nearest whole hour', () => {
    // India is five and a half hours ahead; there is no fixed zone for that.
    expect(['Etc/GMT-5', 'Etc/GMT-6']).toContain(zoneFromOffset(-330));
  });

  it('is a zone the server knows', () => {
    for (const minutes of [-840, -330, -60, 60, 300, 720]) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: zoneFromOffset(minutes) })).not.toThrow();
    }
  });
});

describe('counts in words', () => {
  it('says one or several', () => {
    expect(entriesWord(1)).toBe('1 entry');
    expect(entriesWord(4)).toBe('4 entries');
    expect(pointsWord(1)).toBe('1 new point');
    expect(pointsWord(3)).toBe('3 new points');
  });
});
