import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LIMIT_KEY, Limits, type LimitName } from '../limits/limits.js';
import { AccountsService, type Account } from './accounts.service.js';
import { TokenVerifier, type Identity } from './token-verifier.js';

interface SignedInRequest {
  method: string;
  headers: { authorization?: string };
  identity?: Identity;
  account?: Account;
}

const reads = (request: SignedInRequest) => ['GET', 'HEAD'].includes(request.method);

const expired = () => new UnauthorizedException('Your session has expired. Sign in again');

/**
 * Lets a request through only with a valid sign-in token, sent as
 * `Authorization: Bearer <token>`. The same header works for the website and
 * the native apps, so there is no cookie-only path to retrofit later.
 *
 * Counts the request against the limits that apply to everything a person
 * does, before the database is asked for anything.
 *
 * This one does not ask whether there is an account. Nearly every route wants
 * `AuthGuard`, which does.
 */
@Injectable()
export class SignInGuard implements CanActivate {
  constructor(
    private readonly verifier: TokenVerifier,
    protected readonly limits: Limits,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue');
    if (!this.verifier.configured) {
      throw new ServiceUnavailableException('Sign-in is not set up on this server');
    }

    const identity = await this.verifier.verify(token);
    if (!identity) throw expired();
    request.identity = identity;

    await this.limits.take('account', identity.uid);
    await this.limits.take('accountDaily', identity.uid);
    if (!reads(request)) {
      await this.limits.take('change', identity.uid);
      await this.limits.take('changeDaily', identity.uid);
    }
    return true;
  }
}

/**
 * Lets a signed-in person through, with their account, which their first
 * request creates. A suspended account can read, and delete what is its own,
 * and nothing else. Counts the request against the route's `@Limit`, if any.
 */
@Injectable()
export class AuthGuard extends SignInGuard {
  constructor(
    verifier: TokenVerifier,
    limits: Limits,
    protected readonly accounts: AccountsService,
    private readonly reflector: Reflector,
  ) {
    super(verifier, limits);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const account = await this.accounts.forIdentity(request.identity!);
    if (!account) throw expired();
    request.account = account;

    if (account.suspension && !reads(request) && request.method !== 'DELETE') {
      throw new ForbiddenException(
        'Your account is suspended. You can read and delete, but not add or change anything',
      );
    }
    const limit = this.reflector.get<LimitName | undefined>(LIMIT_KEY, context.getHandler());
    if (limit) await this.limits.take(limit, account.id);
    return true;
  }
}

/** Lets only moderators through. */
@Injectable()
export class ModeratorGuard extends AuthGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const { account } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!this.accounts.isModerator(account!)) {
      throw new ForbiddenException('Only moderators can see this');
    }
    return true;
  }
}

/** Who the sign-in token names, on routes behind `SignInGuard` or `AuthGuard`. */
export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Identity => {
    const { identity } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!identity) throw new Error('@CurrentIdentity() used on a route without SignInGuard');
    return identity;
  },
);

/** The signed-in account, on routes behind `AuthGuard`. */
export const CurrentAccount = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Account => {
    const { account } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!account) throw new Error('@CurrentAccount() used on a route without AuthGuard');
    return account;
  },
);
