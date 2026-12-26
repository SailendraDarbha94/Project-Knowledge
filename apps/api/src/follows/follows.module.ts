import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { GraphModule } from '../graph/graph.module.js';
import { MailModule } from '../mail/mail.module.js';
import { DigestService } from './digest.service.js';
import { DigestsController, FollowsController } from './follows.controller.js';
import { FollowsService } from './follows.service.js';

/**
 * Following public storylines: being told when one has grown, and having
 * what grew emailed once a day or once a week.
 */
@Module({
  imports: [AccountsModule, GraphModule, MailModule],
  controllers: [FollowsController, DigestsController],
  providers: [FollowsService, DigestService],
})
export class FollowsModule {}
