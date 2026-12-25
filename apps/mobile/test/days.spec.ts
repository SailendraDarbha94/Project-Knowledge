import { describe, expect, it } from 'vitest';
import { fromDay, toDay, today } from '../src/days';

describe('calendar days', () => {
  it('writes a day the way the API does', () => {
    expect(toDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(toDay(new Date(2026, 11, 25, 0, 0))).toBe('2026-12-25');
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('comes back as the same day, however long ago', () => {
    for (const day of ['1914-06-28', '2000-02-29', '2026-03-29', '2026-10-25', '2026-12-31']) {
      expect(toDay(fromDay(day))).toBe(day);
    }
  });

  it('survives an hour either way, as when clocks change', () => {
    const hour = 60 * 60 * 1000;
    const noon = fromDay('2026-03-29').getTime();
    expect(toDay(new Date(noon - hour))).toBe('2026-03-29');
    expect(toDay(new Date(noon + hour))).toBe('2026-03-29');
  });
});
