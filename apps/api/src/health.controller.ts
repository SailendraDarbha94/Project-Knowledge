import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ContentService } from './db/content.service.js';

/** Unversioned so load balancers have one stable URL to probe. */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly content: ContentService) {}

  /**
   * Healthy means the content is loaded and can be served. It does not ask
   * the database: a probe every few seconds would use up its daily reads.
   */
  @Get()
  check(): { status: 'ok' } {
    this.content.current();
    return { status: 'ok' };
  }
}
