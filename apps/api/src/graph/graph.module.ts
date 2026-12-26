import { Module } from '@nestjs/common';
import { RecapsModule } from '../recaps/recaps.module.js';
import { GraphController } from './graph.controller.js';
import { GraphService } from './graph.service.js';

@Module({
  // A storyline says whether a "Catch me up" recap of it can be asked for.
  imports: [RecapsModule],
  controllers: [GraphController],
  providers: [GraphService],
  // Personal trees are drawn from the same content, by the same rules.
  exports: [GraphService],
})
export class GraphModule {}
