import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Ip,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  seenFollowsSchema,
  slugSchema,
  stopDigestSchema,
  updateDigestSchema,
  type FollowList,
  type SeenFollows,
  type StopDigest,
  type UpdateDigest,
} from '@yggdrasil/shared';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import { loadEnv } from '../config.js';
import { trustedNetworks, visitorOf } from '../limits/addresses.js';
import { Limit, Limits } from '../limits/limits.js';
import { DigestService } from './digest.service.js';
import { FollowsService } from './follows.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/**
 * The public storylines the signed-in account follows. Every answer but one
 * is the whole list as it now stands, with what grew on each.
 */
@Controller('me/follows')
@UseGuards(AuthGuard)
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  list(@CurrentAccount() account: Account): Promise<FollowList> {
    return this.follows.list(account);
  }

  /** Remembers that the person has been told what grew on these, so that they are not told again. */
  @Post('seen')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  seen(
    @CurrentAccount() account: Account,
    @Body({ schema: seenFollowsSchema }) body: SeenFollows,
  ): Promise<void> {
    return this.follows.seen(account, body.slugs);
  }

  /** How often what grew is emailed. */
  @Patch('digest')
  @Header('Cache-Control', PRIVATE)
  setDigest(
    @CurrentAccount() account: Account,
    @Body({ schema: updateDigestSchema }) body: UpdateDigest,
  ): Promise<FollowList> {
    return this.follows.setDigest(account, body);
  }

  @Put(':slug')
  @Limit('follow')
  @Header('Cache-Control', PRIVATE)
  follow(
    @CurrentAccount() account: Account,
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<FollowList> {
    return this.follows.follow(account, slug);
  }

  @Delete(':slug')
  @Header('Cache-Control', PRIVATE)
  unfollow(
    @CurrentAccount() account: Account,
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<FollowList> {
    return this.follows.unfollow(account, slug);
  }
}

/**
 * Stopping the digests from the email itself. No sign-in: whoever has the
 * email has the key at its foot, and that is all it can do. A POST, because
 * mail scanners open every link they find and must not unsubscribe anybody
 * by looking; a mail program's own "unsubscribe" button sends exactly this.
 */
@Controller('digests')
export class DigestsController {
  private readonly ours = trustedNetworks(loadEnv().TRUSTED_PROXIES);

  constructor(
    private readonly digests: DigestService,
    private readonly limits: Limits,
  ) {}

  @Post('stop')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async stop(@Query({ schema: stopDigestSchema }) query: StopDigest, @Ip() ip: string): Promise<void> {
    // Each try costs a read of the database, and nobody has many digests to stop.
    if (!this.ours(ip)) await this.limits.take('stopDigest', visitorOf(ip));
    if (!(await this.digests.stop(query.key))) {
      throw new NotFoundException('This link no longer stops anything. Change your digest in your account');
    }
  }
}
