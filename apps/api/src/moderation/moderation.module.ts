import { Global, Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { MailModule } from '../mail/mail.module.js';
import { ModerationController } from './moderation.controller.js';
import { ModerationService } from './moderation.service.js';
import { ReportNotices } from './report-notices.js';
import { ReportsService } from './reports.service.js';
import { Subjects } from './subjects.js';

/**
 * Reports, takedowns and suspended accounts. Global, so that any feature can
 * hand in reports and answer for what is reported in it.
 */
@Global()
@Module({
  imports: [AccountsModule, MailModule],
  controllers: [ModerationController],
  providers: [ModerationService, ReportsService, ReportNotices, Subjects],
  exports: [ReportsService, Subjects],
})
export class ModerationModule {}
