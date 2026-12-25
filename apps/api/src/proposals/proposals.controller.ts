import { Body, Controller, Header, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import {
  newInfoSchema,
  nodeEditSchema,
  type NewInfo,
  type NodeEdit,
  type Proposal,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { AuthGuard, CurrentAccount } from '../accounts/auth.guard.js';
import type { Account } from '../accounts/account-store.js';
import { Limit } from '../limits/limits.js';
import { ProposalsService } from './proposals.service.js';

@Controller()
@UseGuards(AuthGuard)
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  /** "Add new info" on the newest entry of a storyline. */
  @Post('nodes/:id/new-info')
  @Limit('propose')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  submitNewInfo(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) nodeId: string,
    @Body({ schema: newInfoSchema }) body: NewInfo,
  ): Promise<Proposal> {
    return this.proposals.submitNewInfo(account, nodeId, body);
  }

  /** "Suggest edit" on any entry. */
  @Post('nodes/:id/edits')
  @Limit('propose')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  submitEdit(
    @CurrentAccount() account: Account,
    @Param('id', { schema: z.uuid() }) nodeId: string,
    @Body({ schema: nodeEditSchema }) body: NodeEdit,
  ): Promise<Proposal> {
    return this.proposals.submitEdit(account, nodeId, body);
  }
}
