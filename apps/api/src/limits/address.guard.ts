import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { loadEnv } from '../config.js';
import { trustedNetworks, visitorOf } from './addresses.js';
import { Limits } from './limits.js';

/**
 * Counts every request against the network address it came from, before
 * anything else looks at it.
 *
 * What our own machines ask is not counted. The website's server reads pages
 * on behalf of all its visitors, and would otherwise look like one very busy
 * visitor.
 */
@Injectable()
export class AddressGuard implements CanActivate {
  private readonly ours = trustedNetworks(loadEnv().TRUSTED_PROXIES);

  constructor(private readonly limits: Limits) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { ip } = context.switchToHttp().getRequest<{ ip: string }>();
    if (!this.ours(ip)) await this.limits.take('address', visitorOf(ip));
    return true;
  }
}
