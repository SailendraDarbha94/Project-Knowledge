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
  personalTreeTitleSchema,
  slugSchema,
  type PersonalTree,
  type PersonalTreeList,
  type PersonalTreeSummary,
  type PersonalTreeTitle,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import { TreesService } from './trees.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/** The signed-in account's own trees. Nobody else's are reachable from here. */
@Controller('me/trees')
@UseGuards(AuthGuard)
export class TreesController {
  constructor(private readonly trees: TreesService) {}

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
}
