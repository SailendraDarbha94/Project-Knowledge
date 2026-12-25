import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { GraphModule } from '../graph/graph.module.js';
import { TreesModule } from '../trees/trees.module.js';
import { CommunityController } from './community.controller.js';
import { CommunityService } from './community.service.js';
import { MyCommunityController, PublicationController } from './my-community.controller.js';

/** The community tab: copies of personal trees their owners made public, with likes and comments. */
@Module({
  imports: [AccountsModule, GraphModule, TreesModule],
  controllers: [CommunityController, PublicationController, MyCommunityController],
  providers: [CommunityService],
})
export class CommunityModule {}
