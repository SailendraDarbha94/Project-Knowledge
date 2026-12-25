import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  seenTreesSchema,
  treeReportSchema,
  type SeenTrees,
  type SharedTree,
  type SharedTreeList,
  type TreeReport,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount, CurrentIdentity } from '../accounts/auth.guard.js';
import type { Identity } from '../accounts/token-verifier.js';
import { Limit } from '../limits/limits.js';
import { SharingService } from './sharing.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/**
 * The trees others share with the signed-in account, or invite it to. One is
 * read at `/me/trees/:id`, like the account's own; this is where it is found,
 * accepted, left and reported.
 */
@Controller('me/shared-trees')
@UseGuards(AuthGuard)
export class SharedTreesController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  list(
    @CurrentAccount() account: Account,
    @CurrentIdentity() identity: Identity,
  ): Promise<SharedTreeList> {
    return this.sharing.sharedWith(account, identity);
  }

  /** Remembers that the person has been told about these, so that they are not told again. */
  @Post('seen')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  seen(
    @CurrentAccount() account: Account,
    @CurrentIdentity() identity: Identity,
    @Body({ schema: seenTreesSchema }) body: SeenTrees,
  ): Promise<void> {
    return this.sharing.seen(account, identity, body.ids);
  }

  /** Accepts the invitation to a tree. */
  @Put(':id')
  @Header('Cache-Control', PRIVATE)
  accept(
    @CurrentAccount() account: Account,
    @CurrentIdentity() identity: Identity,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<SharedTree> {
    return this.sharing.accept(account, identity, id);
  }

  /**
   * Leaves a tree, which can then no longer be read by this account, or turns
   * down the invitation to it.
   */
  @Delete(':id')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  leave(
    @CurrentAccount() account: Account,
    @CurrentIdentity() identity: Identity,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.sharing.leave(account, identity, id);
  }

  @Post(':id/report')
  @Limit('report')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  report(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: treeReportSchema }) body: TreeReport,
  ): Promise<void> {
    return this.sharing.report(account, id, body.reason);
  }
}
