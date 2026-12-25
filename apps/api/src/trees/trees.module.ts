import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { GraphModule } from '../graph/graph.module.js';
import { MailModule } from '../mail/mail.module.js';
import { SharedTreeSubject } from './shared-tree.subject.js';
import { SharedTreesController } from './shared-trees.controller.js';
import { SharingService } from './sharing.service.js';
import { StorylinesController } from './storylines.controller.js';
import { StorylinesService } from './storylines.service.js';
import { TreesController } from './trees.controller.js';
import { TreesService } from './trees.service.js';

/**
 * Trees a signed-in person puts together themselves, from public storylines
 * they pin and storylines they write, and may share with others.
 */
@Module({
  imports: [AccountsModule, GraphModule, MailModule],
  controllers: [TreesController, StorylinesController, SharedTreesController],
  providers: [TreesService, StorylinesService, SharingService, SharedTreeSubject],
  exports: [TreesService],
})
export class TreesModule {}
