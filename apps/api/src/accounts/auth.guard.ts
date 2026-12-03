import {
  createParamDecorator,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { AccountsService, type Account } from './accounts.service.js';
import { TokenVerifier } from './token-verifier.js';

interface SignedInRequest {
  headers: { authorization?: string };
  account?: Account;
}

/**
 * Lets a request through only with a valid sign-in token, sent as
 * `Authorization: Bearer <token>`. The same header works for the website and
 * the native apps, so there is no cookie-only path to retrofit later.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly verifier: TokenVerifier,
    private readonly accounts: AccountsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue');
    if (!this.verifier.configured) {
      throw new ServiceUnavailableException('Sign-in is not set up on this server');
    }

    const identity = await this.verifier.verify(token);
    if (!identity) {
      throw new UnauthorizedException('Your session has expired. Sign in again');
    }
    request.account = await this.accounts.forIdentity(identity);
    return true;
  }
}

/** The signed-in account, on routes behind `AuthGuard`. */
export const CurrentAccount = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Account => {
    const { account } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!account) throw new Error('@CurrentAccount() used on a route without AuthGuard');
    return account;
  },
);
