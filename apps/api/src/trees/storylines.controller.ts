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
  newStorylineSchema,
  updateStorylineSchema,
  writtenNodeSchema,
  type BranchDetail,
  type NewStoryline,
  type NodeDetail,
  type PersonalTreeSummary,
  type UpdateStoryline,
  type WrittenEntrySaved,
  type WrittenNode,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import { StorylinesService } from './storylines.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';
const id = { schema: z.uuid() };

/**
 * The storylines written on one personal tree. Reading answers for the
 * tree's owner and the accounts it is shared with; writing, for the owner.
 */
@Controller('me/trees/:treeId')
@UseGuards(AuthGuard)
export class StorylinesController {
  constructor(private readonly storylines: StorylinesService) {}

  @Post('storylines')
  @HttpCode(201)
  @Header('Cache-Control', PRIVATE)
  create(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Body({ schema: newStorylineSchema }) body: NewStoryline,
  ): Promise<WrittenEntrySaved> {
    return this.storylines.create(account, treeId, body);
  }

  @Get('storylines/:storylineId')
  @Header('Cache-Control', PRIVATE)
  get(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('storylineId', id) storylineId: string,
  ): Promise<BranchDetail> {
    return this.storylines.get(account, treeId, storylineId);
  }

  @Patch('storylines/:storylineId')
  @Header('Cache-Control', PRIVATE)
  update(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('storylineId', id) storylineId: string,
    @Body({ schema: updateStorylineSchema }) body: UpdateStoryline,
  ): Promise<PersonalTreeSummary> {
    return this.storylines.update(account, treeId, storylineId, body);
  }

  @Delete('storylines/:storylineId')
  @Header('Cache-Control', PRIVATE)
  delete(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('storylineId', id) storylineId: string,
  ): Promise<PersonalTreeSummary> {
    return this.storylines.delete(account, treeId, storylineId);
  }

  @Post('storylines/:storylineId/nodes')
  @HttpCode(201)
  @Header('Cache-Control', PRIVATE)
  addNode(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('storylineId', id) storylineId: string,
    @Body({ schema: writtenNodeSchema }) body: WrittenNode,
  ): Promise<WrittenEntrySaved> {
    return this.storylines.addNode(account, treeId, storylineId, body);
  }

  @Get('nodes/:nodeId')
  @Header('Cache-Control', PRIVATE)
  getNode(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('nodeId', id) nodeId: string,
  ): Promise<NodeDetail> {
    return this.storylines.getNode(account, treeId, nodeId);
  }

  @Put('nodes/:nodeId')
  @Header('Cache-Control', PRIVATE)
  updateNode(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('nodeId', id) nodeId: string,
    @Body({ schema: writtenNodeSchema }) body: WrittenNode,
  ): Promise<WrittenEntrySaved> {
    return this.storylines.updateNode(account, treeId, nodeId, body);
  }

  @Delete('nodes/:nodeId')
  @Header('Cache-Control', PRIVATE)
  deleteNode(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Param('nodeId', id) nodeId: string,
  ): Promise<PersonalTreeSummary> {
    return this.storylines.deleteNode(account, treeId, nodeId);
  }
}
