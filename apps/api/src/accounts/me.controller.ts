import { Body, Controller, Get, Header, Patch, UseGuards } from '@nestjs/common';
import { updateMeSchema, type Me, type UpdateMe } from '@yggdrasil/shared';
import { AccountsService, type Account } from './accounts.service.js';
import { AuthGuard, CurrentAccount } from './auth.guard.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  getMe(@CurrentAccount() account: Account): Me {
    return this.accounts.toMe(account);
  }

  @Patch()
  @Header('Cache-Control', PRIVATE)
  async updateMe(
    @CurrentAccount() account: Account,
    @Body({ schema: updateMeSchema }) body: UpdateMe,
  ): Promise<Me> {
    // The handle first: it is the change that can be refused.
    let changed = account;
    if (body.handle !== undefined) changed = await this.accounts.rename(changed, body.handle);
    if (body.nodeOrder !== undefined) {
      changed = await this.accounts.setNodeOrder(changed, body.nodeOrder);
    }
    if (body.sparkles !== undefined) {
      changed = await this.accounts.setSparkles(changed, body.sparkles);
    }
    return this.accounts.toMe(changed);
  }
}
