import { Module } from '@nestjs/common';
import { AccountsModule } from './accounts/accounts.module.js';
import { DbModule } from './db/db.module.js';
import { GraphModule } from './graph/graph.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [DbModule, GraphModule, AccountsModule],
  controllers: [HealthController],
})
export class AppModule {}
