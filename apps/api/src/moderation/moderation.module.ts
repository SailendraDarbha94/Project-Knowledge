import { Global, Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ModerationController } from './moderation.controller.js';
import { ModerationService } from './moderation.service.js';
import { ReportsService } from './reports.service.js';
import { Subjects } from './subjects.js';

/**
 * Reports, takedowns and suspended accounts. Global, so that any feature can
 * hand in reports and answer for what is reported in it.
 */
@Global()
@Module({
  imports: [AccountsModule],
  controllers: [ModerationController],
  providers: [ModerationService, ReportsService, Subjects],
  exports: [ReportsService, Subjects],
})
export class ModerationModule {}
