import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  handleSchema,
  newInviteSchema,
  personalTreeTitleSchema,
  slugSchema,
  type NewInvite,
  type PersonalTree,
  type PersonalTreeList,
  type PersonalTreeSummary,
  type PersonalTreeTitle,
  type TreeInvited,
  type TreeReaders,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount, CurrentIdentity } from '../accounts/auth.guard.js';
import type { Identity } from '../accounts/token-verifier.js';
import { Limit } from '../limits/limits.js';
import { SharingService } from './sharing.service.js';
import { TreesService } from './trees.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/**
 * The signed-in account's own trees. Of anybody else's, only one shared with
 * the account can be read here, and none can be changed.
 */
@Controller('me/trees')
@UseGuards(AuthGuard)
export class TreesController {
  constructor(
    private readonly trees: TreesService,
    private readonly sharing: SharingService,
  ) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  async list(@CurrentAccount() account: Account): Promise<PersonalTreeList> {
    return { items: await this.trees.list(account) };
  }

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', PRIVATE)
  create(
    @CurrentAccount() account: Account,
    @Body({ schema: personalTreeTitleSchema }) body: PersonalTreeTitle,
  ): Promise<PersonalTreeSummary> {
    return this.trees.create(account, body.title);
  }

  @Get(':id')
  @Header('Cache-Control', PRIVATE)
  get(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<PersonalTree> {
    return this.trees.get(account, id);
  }

  @Patch(':id')
  @Header('Cache-Control', PRIVATE)
  rename(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: personalTreeTitleSchema }) body: PersonalTreeTitle,
  ): Promise<PersonalTreeSummary> {
    return this.trees.rename(account, id, body.title);
  }

  @Delete(':id')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  delete(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.trees.delete(account, id);
  }

  /** Pins a public storyline to the tree. */
  @Put(':id/branches/:slug')
  @Header('Cache-Control', PRIVATE)
  pin(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<PersonalTreeSummary> {
    return this.trees.pin(account, id, slug);
  }

  /** Takes a storyline off the tree. */
  @Delete(':id/branches/:slug')
  @Header('Cache-Control', PRIVATE)
  unpin(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<PersonalTreeSummary> {
    return this.trees.unpin(account, id, slug);
  }

  /** Who the tree is shared with. */
  @Get(':id/readers')
  @Header('Cache-Control', PRIVATE)
  readers(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<TreeReaders> {
    return this.sharing.readers(account, id);
  }

  /** Shares the tree, for reading only, with whoever goes by the handle. */
  @Put(':id/readers/:handle')
  @Limit('share')
  @Header('Cache-Control', PRIVATE)
  share(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Param('handle', { schema: handleSchema }) handle: string,
  ): Promise<TreeReaders> {
    return this.sharing.share(account, id, handle);
  }

  @Delete(':id/readers/:handle')
  @Header('Cache-Control', PRIVATE)
  unshare(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Param('handle', { schema: handleSchema }) handle: string,
  ): Promise<TreeReaders> {
    return this.sharing.unshare(account, id, handle);
  }

  /** Invites whoever an email address belongs to, to read the tree. */
  @Post(':id/invites')
  @Limit('invite')
  @HttpCode(200)
  @Header('Cache-Control', PRIVATE)
  invite(
    @CurrentAccount() account: Account,
    @CurrentIdentity() identity: Identity,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: newInviteSchema }) body: NewInvite,
  ): Promise<TreeInvited> {
    return this.sharing.invite(account, identity, id, body.email);
  }

  /** Takes an invitation back. By its id: an email address in an address would end up in logs. */
  @Delete(':id/invites/:inviteId')
  @Header('Cache-Control', PRIVATE)
  uninvite(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Param('inviteId', { schema: z.uuid() }) inviteId: string,
  ): Promise<TreeReaders> {
    return this.sharing.uninvite(account, id, inviteId);
  }
}
