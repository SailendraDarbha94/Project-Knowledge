'use client';

import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AutoPower } from '@yggdrasil/tree';
import { setAutoLow, type LowPowerSetting } from './power';

/** How often the scene is drawn in low power. A shared screen is sent at about this rate anyway. */
const LOW_POWER_FPS = 30;

/**
 * Draws the scene's frames. The canvas does not run a loop of its own
 * (`frameloop="never"`); this does, on every tick of the display at full
 * quality and about thirty times a second in low power.
 *
 * Leaving the loop to the canvas and asking it for fewer frames does not hold
 * the rate down: the camera controls ask for every tick while the camera is
 * still settling, which goes on for ten seconds or more after each move. And
 * switching the canvas between its own modes restarts its clock, so
 * everything that sways or pulses would jump.
 *
 * It also times the frames it draws and, when the reader has left the choice
 * to the site, switches low power on and off (see `frameRate.ts` in `packages/tree`).
 */
export function FramePacer({ low, setting }: { low: boolean; setting: LowPowerSetting }) {
  const advance = useThree((state) => state.advance);
  const watching = setting === 'auto';
  // A new watcher each time the reader hands the choice back, with nothing held against the machine.
  const watcher = useMemo(() => (watching ? new AutoPower() : null), [watching]);
  /** When the scene's clock started, on the clock the display's ticks are timed by. */
  const began = useRef<number | null>(null);

  useEffect(() => {
    const interval = 1000 / LOW_POWER_FPS;
    let last = -Infinity;
    let request = requestAnimationFrame(function tick(now) {
      request = requestAnimationFrame(tick);
      // Ticks never land exactly on time. Without some slack, a frame due now
      // would as often as not wait for the tick after.
      if (low && now - last < interval - 4) return;
      last = now;
      began.current ??= now;
      // The scene's clock is in seconds.
      advance((now - began.current) / 1000);
      if (watcher) setAutoLow(watcher.frame(now));
    });
    return () => cancelAnimationFrame(request);
  }, [low, advance, watcher]);

  useEffect(() => {
    if (!watcher) return;
    const onVisibility = () => watcher.pause();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [watcher]);

  return null;
}
