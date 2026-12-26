import { Module } from '@nestjs/common';
import { AccountsModule } from './accounts/accounts.module.js';
import { CommunityModule } from './community/community.module.js';
import { DbModule } from './db/db.module.js';
import { FollowsModule } from './follows/follows.module.js';
import { GraphModule } from './graph/graph.module.js';
import { HealthController } from './health.controller.js';
import { LimitsModule } from './limits/limits.module.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { ProposalsModule } from './proposals/proposals.module.js';
import { RecapsModule } from './recaps/recaps.module.js';
import { TreesModule } from './trees/trees.module.js';

@Module({
  imports: [
    DbModule,
    LimitsModule,
    GraphModule,
    RecapsModule,
    AccountsModule,
    ModerationModule,
    ProposalsModule,
    TreesModule,
    CommunityModule,
    FollowsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
