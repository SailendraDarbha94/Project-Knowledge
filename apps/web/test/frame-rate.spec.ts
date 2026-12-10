import { describe, expect, it } from 'vitest';
import {
  AutoPower,
  RETRY_AFTER_MS,
  START_GRACE_MS,
  STEADY_MS,
} from '../src/components/universe/frameRate';

/** Feeds the watcher frames at a steady rate for a while, and returns the time it ended at. */
function run(power: AutoPower, from: number, fps: number, forMs: number): number {
  const step = 1000 / fps;
  let now = from;
  for (; now < from + forMs; now += step) power.frame(now);
  return now;
}

/** Runs slowly until low power comes on, and returns when that was. */
function runUntilLow(power: AutoPower, from: number): number {
  const step = 1000 / 15;
  let now = from;
  for (; !power.low; now += step) {
    if (now > from + 60_000) throw new Error('Low power never came on');
    power.frame(now);
  }
  return now;
}

describe('AutoPower', () => {
  it('stays at full quality while the scene keeps up', () => {
    const power = new AutoPower();
    run(power, 0, 60, 120_000);
    expect(power.low).toBe(false);
  });

  it('switches low power on after a few slow seconds', () => {
    const power = new AutoPower();
    const fine = run(power, 0, 60, 10_000);
    const lowAt = runUntilLow(power, fine);
    expect(lowAt - fine).toBeGreaterThan(2_500);
    expect(lowAt - fine).toBeLessThan(5_000);
  });

  it('does not judge the first seconds after the page opens', () => {
    const power = new AutoPower();
    run(power, 0, 5, START_GRACE_MS);
    expect(power.low).toBe(false);
    run(power, START_GRACE_MS, 60, 30_000);
    expect(power.low).toBe(false);
  });

  it('shrugs off a single slow second', () => {
    const power = new AutoPower();
    let now = run(power, 0, 60, 10_000);
    for (let i = 0; i < 20; i++) {
      now = run(power, now, 10, 1_500);
      now = run(power, now, 60, 3_000);
    }
    expect(power.low).toBe(false);
  });

  it('does not mistake a hidden tab for a slow one', () => {
    const power = new AutoPower();
    let now = run(power, 0, 60, 10_000);
    for (let i = 0; i < 10; i++) {
      // No frames at all while the tab is hidden, then back to normal.
      now = run(power, now + 20_000, 60, 2_000);
    }
    expect(power.low).toBe(false);

    // Hidden only briefly, which a gap alone cannot tell from a slow frame.
    for (let i = 0; i < 10; i++) {
      power.pause();
      now = run(power, now + 2_000, 60, 500);
    }
    expect(power.low).toBe(false);
  });

  it('tries full quality again after a wait, and keeps it if it holds', () => {
    const power = new AutoPower();
    const lowAt = runUntilLow(power, run(power, 0, 60, 5_000));

    const beforeRetry = run(power, lowAt, 30, RETRY_AFTER_MS[0] - 2_000);
    expect(power.low).toBe(true);
    const afterRetry = run(power, beforeRetry, 30, 4_000);
    expect(power.low).toBe(false);

    run(power, afterRetry, 60, 300_000);
    expect(power.low).toBe(false);
  });

  it('waits longer before each try, then settles in low power', () => {
    const power = new AutoPower();
    let now = run(power, 0, 60, 5_000);
    const waits: number[] = [];
    for (let i = 0; i < RETRY_AFTER_MS.length; i++) {
      const lowAt = runUntilLow(power, now);
      // In low power the scene is drawn at 30 frames a second, which is not "slow".
      for (now = lowAt; power.low; now += 1000 / 30) power.frame(now);
      waits.push(now - lowAt);
    }
    waits.forEach((wait, i) => {
      // Give or take a frame or two at either end.
      expect(Math.abs(wait - RETRY_AFTER_MS[i])).toBeLessThan(150);
    });

    // Full quality has now failed once more than there are waits. No more tries.
    now = runUntilLow(power, now);
    run(power, now, 30, 3_600_000);
    expect(power.low).toBe(true);
  });

  it('forgets earlier failures once full quality has held steady', () => {
    const power = new AutoPower();
    let now = runUntilLow(power, run(power, 0, 60, 5_000));
    for (; power.low; now += 1000 / 30) power.frame(now);

    // The trouble has passed for a good while, then comes back.
    now = run(power, now, 60, STEADY_MS + 5_000);
    const lowAt = runUntilLow(power, now);
    for (now = lowAt; power.low; now += 1000 / 30) power.frame(now);
    // The wait is the first one again, not the second.
    expect(now - lowAt).toBeLessThan(RETRY_AFTER_MS[0] + 150);
  });
});
