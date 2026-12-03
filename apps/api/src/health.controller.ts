import { Controller, Get, Inject, VERSION_NEUTRAL } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Database } from './db/database.js';
import { DB } from './db/db.module.js';

/** Unversioned so load balancers have one stable URL to probe. */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  async check(): Promise<{ status: 'ok' }> {
    await this.db.execute(sql`select 1`);
    return { status: 'ok' };
  }
}
