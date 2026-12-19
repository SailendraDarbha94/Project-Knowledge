import { Module } from '@nestjs/common';
import { GraphController } from './graph.controller.js';
import { GraphService } from './graph.service.js';

@Module({
  controllers: [GraphController],
  providers: [GraphService],
  // Personal trees are drawn from the same content, by the same rules.
  exports: [GraphService],
})
export class GraphModule {}
