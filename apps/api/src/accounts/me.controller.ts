import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { updateMeSchema, type Me, type UpdateMe } from '@yggdrasil/shared';
import { AccountDeletionService } from './account-deletion.service.js';
import { AccountsService, type Account } from './accounts.service.js';
import { AuthGuard, CurrentAccount, CurrentIdentity, SignInGuard } from './auth.guard.js';
import type { Identity } from './token-verifier.js';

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

/**
 * Deleting the account. Behind `SignInGuard` only: asked a second time, to
 * finish a deletion that stopped halfway, there may be no account any more.
 */
@Controller('me')
@UseGuards(SignInGuard)
export class DeleteMeController {
  constructor(private readonly deletion: AccountDeletionService) {}

  @Delete()
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  deleteMe(@CurrentIdentity() identity: Identity): Promise<void> {
    return this.deletion.delete(identity);
  }
}
