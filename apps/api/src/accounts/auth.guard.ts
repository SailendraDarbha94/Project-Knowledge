import {
  createParamDecorator,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { AccountsService, type Account } from './accounts.service.js';
import { TokenVerifier, type Identity } from './token-verifier.js';

interface SignedInRequest {
  headers: { authorization?: string };
  identity?: Identity;
  account?: Account;
}

const expired = () => new UnauthorizedException('Your session has expired. Sign in again');

/**
 * Lets a request through only with a valid sign-in token, sent as
 * `Authorization: Bearer <token>`. The same header works for the website and
 * the native apps, so there is no cookie-only path to retrofit later.
 *
 * This one does not ask whether there is an account. Nearly every route wants
 * `AuthGuard`, which does.
 */
@Injectable()
export class SignInGuard implements CanActivate {
  constructor(private readonly verifier: TokenVerifier) {}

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
    return true;
  }
}

/** Lets a signed-in person through, with their account, which their first request creates. */
@Injectable()
export class AuthGuard extends SignInGuard {
  constructor(
    verifier: TokenVerifier,
    private readonly accounts: AccountsService,
  ) {
    super(verifier);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const account = await this.accounts.forIdentity(request.identity!);
    if (!account) throw expired();
    request.account = account;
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
