/** A limit as it is counted: this many in this time. */
export interface Allowance {
  most: number;
  periodMs: number;
}

/**
 * One number is enough to count by: the moment at which everything used so
 * far will have come back. Each use moves it on by one share of the period. A
 * use is refused when that would put it more than a whole period ahead.
 */
export function use(
  backAt: number | undefined,
  now: number,
  { most, periodMs }: Allowance,
): { backAt: number; waitMs: number } {
  const from = Math.max(backAt ?? 0, now);
  const next = from + periodMs / most;
  const waitMs = next - now - periodMs;
  // Shares such as a seventh do not add up exactly; a part of a millisecond is no reason to refuse.
  return waitMs >= 1 ? { backAt: from, waitMs } : { backAt: next, waitMs: 0 };
}

/** Where the use of the limits is counted. */
export abstract class LimitStore {
  /** Counts one use. Answers 0, or how many milliseconds to wait when it was refused. */
  abstract take(name: string, who: string, allowance: Allowance): Promise<number>;

  /** Forgets what an account used, for when the account is deleted. */
  abstract deleteAllOf(accountId: string): Promise<void>;
}

/** How often counts that no longer matter are cleared out. */
const SWEEP_MS = 60 * 1000;

/** Counts in this process. A restart starts afresh, and each server counts for itself. */
export class MemoryLimitStore extends LimitStore {
  private readonly backAt = new Map<string, number>();
  private sweptAt = Date.now();

  async take(name: string, who: string, allowance: Allowance): Promise<number> {
    const now = Date.now();
    this.sweep(now);
    const key = `${who} ${name}`;
    const { backAt, waitMs } = use(this.backAt.get(key), now, allowance);
    this.backAt.set(key, backAt);
    return waitMs;
  }

  async deleteAllOf(accountId: string): Promise<void> {
    for (const key of this.backAt.keys()) {
      if (key.startsWith(`${accountId} `)) this.backAt.delete(key);
    }
  }

  /** Without this, every address that ever called would be remembered. */
  private sweep(now: number): void {
    if (now - this.sweptAt < SWEEP_MS) return;
    this.sweptAt = now;
    for (const [key, backAt] of this.backAt) if (backAt <= now) this.backAt.delete(key);
  }
}
