import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { treeReportSchema, type SharedTreeList, type TreeReport } from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import { Limit } from '../limits/limits.js';
import { SharingService } from './sharing.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/**
 * The trees others share with the signed-in account. One is read at
 * `/me/trees/:id`, like the account's own; this is where it is found, left
 * and reported.
 */
@Controller('me/shared-trees')
@UseGuards(AuthGuard)
export class SharedTreesController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  async list(@CurrentAccount() account: Account): Promise<SharedTreeList> {
    return { items: await this.sharing.sharedWith(account) };
  }

  /** Leaves a tree: it goes from this account's list and can no longer be read by it. */
  @Delete(':id')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  leave(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.sharing.leave(account, id);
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
