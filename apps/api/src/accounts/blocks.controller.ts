import { Controller, Delete, Get, Header, Param, Put, UseGuards } from '@nestjs/common';
import { handleSchema, type BlockedList } from '@yggdrasil/shared';
import type { Account } from './accounts.service.js';
import { AuthGuard, CurrentAccount } from './auth.guard.js';
import { BlocksService } from './blocks.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/** The people the signed-in account wants nothing to do with. */
@Controller('me/blocks')
@UseGuards(AuthGuard)
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  list(@CurrentAccount() account: Account): Promise<BlockedList> {
    return this.blocks.list(account);
  }

  @Put(':handle')
  @Header('Cache-Control', PRIVATE)
  block(
    @CurrentAccount() account: Account,
    @Param('handle', { schema: handleSchema }) handle: string,
  ): Promise<BlockedList> {
    return this.blocks.block(account, handle);
  }

  @Delete(':handle')
  @Header('Cache-Control', PRIVATE)
  unblock(
    @CurrentAccount() account: Account,
    @Param('handle', { schema: handleSchema }) handle: string,
  ): Promise<BlockedList> {
    return this.blocks.unblock(account, handle);
  }
}
