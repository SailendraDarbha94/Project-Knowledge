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
  newCommentSchema,
  publishTreeSchema,
  treeReportSchema,
  type Comment,
  type CommunityLike,
  type NewComment,
  type Publication,
  type PublishTree,
  type TakenDownComments,
  type TreeReport,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import { Limit } from '../limits/limits.js';
import { CommunityService } from './community.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';
const id = { schema: z.uuid() };

/** The public copy of one of the account's own trees. */
@Controller('me/trees/:treeId/publication')
@UseGuards(AuthGuard)
export class PublicationController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  @Header('Cache-Control', PRIVATE)
  get(@CurrentAccount() account: Account, @Param('treeId', id) treeId: string): Promise<Publication> {
    return this.community.publication(account, treeId);
  }

  /** Publishes the tree as it is now. Doing it again replaces the copy. */
  @Put()
  @Limit('publish')
  @Header('Cache-Control', PRIVATE)
  publish(
    @CurrentAccount() account: Account,
    @Param('treeId', id) treeId: string,
    @Body({ schema: publishTreeSchema }) body: PublishTree,
  ): Promise<Publication> {
    return this.community.publish(account, treeId, body);
  }

  @Delete()
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  withdraw(@CurrentAccount() account: Account, @Param('treeId', id) treeId: string): Promise<void> {
    return this.community.withdraw(account, treeId);
  }
}

/** What the account does with a published tree. Its id is the copy's, as in `/community/:id`. */
@Controller('me/community/:id')
@UseGuards(AuthGuard)
export class MyCommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('like')
  @Header('Cache-Control', PRIVATE)
  getLike(@CurrentAccount() account: Account, @Param('id', id) treeId: string): Promise<CommunityLike> {
    return this.community.like(account, treeId);
  }

  @Put('like')
  @Limit('like')
  @Header('Cache-Control', PRIVATE)
  like(@CurrentAccount() account: Account, @Param('id', id) treeId: string): Promise<CommunityLike> {
    return this.community.setLike(account, treeId, true);
  }

  @Delete('like')
  @Header('Cache-Control', PRIVATE)
  unlike(@CurrentAccount() account: Account, @Param('id', id) treeId: string): Promise<CommunityLike> {
    return this.community.setLike(account, treeId, false);
  }

  /** The account's own comments here that a moderator took down, with the reason. */
  @Get('taken-down-comments')
  @Header('Cache-Control', PRIVATE)
  takenDownComments(
    @CurrentAccount() account: Account,
    @Param('id', id) treeId: string,
  ): Promise<TakenDownComments> {
    return this.community.takenDownComments(account, treeId);
  }

  @Post('comments')
  @Limit('comment')
  @HttpCode(201)
  @Header('Cache-Control', PRIVATE)
  comment(
    @CurrentAccount() account: Account,
    @Param('id', id) treeId: string,
    @Body({ schema: newCommentSchema }) body: NewComment,
  ): Promise<Comment> {
    return this.community.addComment(account, treeId, body.text);
  }

  @Delete('comments/:commentId')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  deleteComment(
    @CurrentAccount() account: Account,
    @Param('id', id) treeId: string,
    @Param('commentId', id) commentId: string,
  ): Promise<void> {
    return this.community.deleteComment(account, treeId, commentId);
  }

  @Post('report')
  @Limit('report')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  report(
    @CurrentAccount() account: Account,
    @Param('id', id) treeId: string,
    @Body({ schema: treeReportSchema }) body: TreeReport,
  ): Promise<void> {
    return this.community.reportTree(account, treeId, body.reason);
  }

  @Post('comments/:commentId/report')
  @Limit('report')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  reportComment(
    @CurrentAccount() account: Account,
    @Param('id', id) treeId: string,
    @Param('commentId', id) commentId: string,
    @Body({ schema: treeReportSchema }) body: TreeReport,
  ): Promise<void> {
    return this.community.reportComment(account, treeId, commentId, body.reason);
  }
}
