import {
  Catch,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { loadEnv } from '../config.js';
import { LimitStore, MemoryLimitStore } from './limit-store.js';

const SECONDS = { minute: 60, hour: 60 * 60, day: 24 * 60 * 60 } as const;

/**
 * How often something may be done. All of `most` can be used at once; it then
 * comes back evenly over the period, so 60 an hour is one more each minute.
 */
export interface LimitRule {
  most: number;
  per: keyof typeof SECONDS;
  /**
   * Counted in the database, so that a restart does not forget it and every
   * server sees the same count. Costs a read and a write each time, so it is
   * for what is rare and must hold. Everything else is counted in this
   * process.
   */
  kept?: boolean;
}

/**
 * Every limit there is. The first five apply everywhere without being asked
 * for. The rest are for things that reach other people: a route names one
 * with `@Limit('share')`, and it counts for each account.
 */
export const LIMITS = {
  /** All requests from one network address, signed in or not. A school or an office can share one. */
  address: { most: 600, per: 'minute' },
  /** All requests of one account. Each costs at least one read of the database. */
  account: { most: 240, per: 'minute' },
  accountDaily: { most: 5000, per: 'day' },
  /** The ones that change something. */
  change: { most: 60, per: 'minute' },
  changeDaily: { most: 1000, per: 'day' },

  share: { most: 30, per: 'hour' },
  /** Each one can make this server write to an address its owner never gave it. */
  invite: { most: 20, per: 'day', kept: true },
  /** The same, to one address from one account: taken back and sent again, on any of its trees. */
  inviteAgain: { most: 3, per: 'day' },
  report: { most: 10, per: 'hour' },
  propose: { most: 10, per: 'hour' },
  publish: { most: 10, per: 'hour' },
  comment: { most: 20, per: 'hour' },
  like: { most: 120, per: 'hour' },
  follow: { most: 120, per: 'hour' },
  /** Stopping the digests from an email, for each network address: nobody is signed in there. */
  stopDigest: { most: 30, per: 'hour' },
  /**
   * Recaps written, for everybody together and not for each account: each
   * one is paid for, by whoever runs the site. Reading one that is already
   * written is not counted.
   */
  recap: { most: 100, per: 'day' },
} as const satisfies Record<string, LimitRule>;
export type LimitName = keyof typeof LIMITS;

export const LIMIT_KEY = Symbol('LIMIT');

/** Counts a route against one of the limits, for each account. For routes behind `AuthGuard`. */
export const Limit = (name: LimitName) => SetMetadata(LIMIT_KEY, name);

export function inWords(seconds: number): string {
  if (seconds < 90) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 90 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
}

/** Refuses something that was done too often, and says when it can be done again. */
export class TooManyRequests extends HttpException {
  constructor(readonly retryAfter: number) {
    super(
      `That is a lot in a short time. Try again in ${inWords(retryAfter)}`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

interface Reply {
  header(name: string, value: string): Reply;
  status(code: number): Reply;
  send(body: unknown): unknown;
}

/** Adds the header that tells a program when to come back. No cache may keep the refusal. */
@Catch(TooManyRequests)
export class TooManyRequestsFilter implements ExceptionFilter<TooManyRequests> {
  catch(error: TooManyRequests, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Reply>()
      .header('Retry-After', String(error.retryAfter))
      .header('Cache-Control', 'no-store')
      .status(error.getStatus())
      .send({ statusCode: error.getStatus(), message: error.message, error: 'Too Many Requests' });
  }
}

@Injectable()
export class Limits {
  private readonly here = new MemoryLimitStore();
  private readonly on = loadEnv().RATE_LIMITS === 'on';

  constructor(private readonly kept: LimitStore) {}

  /**
   * Counts one use of a limit, or throws `TooManyRequests` when there is none
   * left. `who` is an account id for every limit that is `kept`: that is how
   * its counts are found when the account is deleted.
   */
  async take(name: LimitName, who: string): Promise<void> {
    if (!this.on) return;
    const { most, per, kept = false }: LimitRule = LIMITS[name];
    const wait = await (kept ? this.kept : this.here).take(name, who, {
      most,
      periodMs: SECONDS[per] * 1000,
    });
    if (wait > 0) throw new TooManyRequests(Math.ceil(wait / 1000));
  }
}
