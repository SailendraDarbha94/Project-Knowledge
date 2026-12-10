/**
 * Decides, from nothing but the times frames were drawn at, whether the scene
 * should run in low power mode. It holds no timers and touches no browser API,
 * so it can be tested by feeding it timestamps.
 *
 * Going down: the scene is drawn at full quality until the frame rate has
 * stayed under `SLOW_FPS` for `SLOW_WINDOWS` seconds in a row.
 *
 * Coming back: the frame rate in low power says nothing about whether full
 * quality would cope now, so the only way to find out is to try it. It tries
 * after each wait in `RETRY_AFTER_MS`, and stops trying once those run out, so
 * a machine that cannot keep up settles into low power instead of stuttering
 * every few minutes for ever.
 */

/** Below this many frames a second the scene counts as struggling. */
export const SLOW_FPS = 40;
/** How long each measurement runs. */
export const WINDOW_MS = 1000;
/** This many slow measurements in a row switch low power on. */
export const SLOW_WINDOWS = 3;
/** Nothing is judged this soon after the page opens: shaders compile, chunks load. */
export const START_GRACE_MS = 3000;
/** Nor this soon after full quality comes back: the frame buffers are rebuilt. */
export const RETRY_GRACE_MS = 1500;
/** A gap this long between frames is the tab having been hidden, not a slow frame. */
export const PAUSE_MS = 3000;
/** How long to stay in low power before each try at full quality. */
export const RETRY_AFTER_MS = [60_000, 180_000, 600_000];
/** Full quality holding this long means the trouble has passed, and the tries start over. */
export const STEADY_MS = 60_000;

export class AutoPower {
  /** Whether low power should be on now. */
  low = false;

  /** How many times full quality has failed since it last held steady. */
  private drops = 0;
  /** When to try full quality again; null once the tries have run out. */
  private retryAt: number | null = null;
  /** Frames before this time are not judged. */
  private judgeFrom = -1;
  /** When full quality last began. */
  private fullSince = -1;
  private windowStart = -1;
  private frames = 0;
  private slowWindows = 0;
  private lastFrame = -1;

  /** Call once for every frame drawn, with the time in milliseconds. Returns `low`. */
  frame(now: number): boolean {
    const paused = this.lastFrame >= 0 && now - this.lastFrame > PAUSE_MS;
    const first = this.lastFrame < 0;
    this.lastFrame = now;

    if (this.low) {
      if (this.retryAt !== null && now >= this.retryAt) {
        this.low = false;
        this.retryAt = null;
        this.beginFull(now, RETRY_GRACE_MS);
      }
      return this.low;
    }

    if (first) this.beginFull(now, START_GRACE_MS);
    if (now < this.judgeFrom) return false;
    if (paused || this.windowStart < 0) {
      // A measurement interrupted by a pause would read as slow. Start it again.
      this.windowStart = now;
      this.frames = 0;
      return false;
    }

    this.frames += 1;
    const elapsed = now - this.windowStart;
    if (elapsed < WINDOW_MS) return false;

    const fps = (this.frames * 1000) / elapsed;
    this.windowStart = now;
    this.frames = 0;
    this.slowWindows = fps < SLOW_FPS ? this.slowWindows + 1 : 0;

    if (this.slowWindows >= SLOW_WINDOWS) {
      this.low = true;
      const wait = RETRY_AFTER_MS[this.drops];
      this.retryAt = wait === undefined ? null : now + wait;
      this.drops += 1;
    } else if (this.drops > 0 && now - this.fullSince >= STEADY_MS) {
      this.drops = 0;
    }
    return this.low;
  }

  /** The tab was hidden and shown again: whatever was being measured is void. */
  pause(): void {
    this.windowStart = -1;
    this.slowWindows = 0;
  }

  private beginFull(now: number, grace: number): void {
    this.fullSince = now;
    this.judgeFrom = now + grace;
    this.windowStart = -1;
    this.frames = 0;
    this.slowWindows = 0;
  }
}
