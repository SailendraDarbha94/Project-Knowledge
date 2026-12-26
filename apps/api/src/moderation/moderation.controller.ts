import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  accountDecisionSchema,
  decisionsQuerySchema,
  subjectDecisionSchema,
  subjectKindSchema,
  type AccountDecision,
  type DecisionList,
  type DecisionsQuery,
  type ModerationQueue,
  type ReportCopy,
  type SubjectDecision,
  type SubjectKind,
  type SubjectReview,
} from '@yggdrasil/shared';
import { z } from 'zod';
import type { Account } from '../accounts/account-store.js';
import { CurrentAccount, ModeratorGuard } from '../accounts/auth.guard.js';
import { ModerationService } from './moderation.service.js';

/** Personal data: no browser, proxy or CDN may keep a copy. */
const PRIVATE = 'private, no-store';

/** For moderators: what people reported, and deciding about it. */
@Controller('moderation')
@UseGuards(ModeratorGuard)
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('queue')
  @Header('Cache-Control', PRIVATE)
  queue(): Promise<ModerationQueue> {
    return this.moderation.queue();
  }

  @Get('decisions')
  @Header('Cache-Control', PRIVATE)
  decisions(@Query({ schema: decisionsQuerySchema }) query: DecisionsQuery): Promise<DecisionList> {
    return this.moderation.decisions(query.before);
  }

  @Get('subjects/:kind/:id')
  @Header('Cache-Control', PRIVATE)
  review(
    @Param('kind', { schema: subjectKindSchema }) kind: SubjectKind,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<SubjectReview> {
    return this.moderation.review({ kind, id });
  }

  /** What the thing said at the moment of one report of it. */
  @Get('reports/:id/copy')
  @Header('Cache-Control', PRIVATE)
  copy(@Param('id', { schema: z.uuid() }) id: string): Promise<ReportCopy> {
    return this.moderation.copy(id);
  }

  /** Dismisses the reports of something, takes it down, or puts it back. */
  @Post('subjects/:kind/:id/decisions')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  decide(
    @CurrentAccount() account: Account,
    @Param('kind', { schema: subjectKindSchema }) kind: SubjectKind,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: subjectDecisionSchema }) body: SubjectDecision,
  ): Promise<void> {
    return this.moderation.decide(account, { kind, id }, body);
  }

  /** Suspends an account, or lets it go on. */
  @Post('accounts/:id/decisions')
  @HttpCode(204)
  @Header('Cache-Control', PRIVATE)
  decideAccount(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: accountDecisionSchema }) body: AccountDecision,
  ): Promise<void> {
    return this.moderation.decideAccount(account, id, body);
  }
}
