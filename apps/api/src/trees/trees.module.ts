import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { GraphModule } from '../graph/graph.module.js';
import { TreesController } from './trees.controller.js';
import { TreesService } from './trees.service.js';

/** Trees a signed-in person puts together for themselves, from public storylines they pin. */
@Module({
  imports: [AccountsModule, GraphModule],
  controllers: [TreesController],
  providers: [TreesService],
})
export class TreesModule {}
