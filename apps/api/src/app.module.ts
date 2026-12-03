import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module.js';
import { GraphModule } from './graph/graph.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [DbModule, GraphModule],
  controllers: [HealthController],
})
export class AppModule {}
